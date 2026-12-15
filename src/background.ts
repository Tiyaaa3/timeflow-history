import { cleanLegacy } from "./database.js";
import { listHistory, marksByUrl, newScan, updateObservations, type Observation } from "./history.js";
import { tabKey, webPage, type Request } from "./model.js";

const updates = new BroadcastChannel("timeflow-updates");
// One disposable continuation, never shared between panels. After a worker
// restart or invalidation the caller can always request its full visible range.
let continuation: {
  id: string; panel: string; query: string; limit: number; scan: ReturnType<typeof newScan>;
} | undefined;
let revision = 0;
function invalidate() {
  revision++;
  continuation = undefined;
}
function changed() {
  invalidate();
  updates.postMessage("changed");
}
let generation = 0;
let observations: Observation[] = [];
let queue = chrome.storage.session.get("observations").then(data => {
  observations = (data.observations as Observation[] | undefined) ?? [];
});

function enqueue(task: () => Promise<void>) {
  queue = queue.then(task).catch(() => console.warn("TimeFlow could not update tab state"));
}

async function restorePreference() {
  const { pinned } = await chrome.storage.local.get("pinned");
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: pinned === true });
}

async function returnToPopup(windowId: number) {
  // close() resolves when the animation starts. Opening a popup at that
  // point can dismiss it again when Chrome returns focus to the page.
  const event = chrome.sidePanel.onClosed;
  let finish!: () => void;
  const hidden = new Promise<void>(resolve => { finish = resolve; });
  const onClosed = (info: chrome.sidePanel.PanelClosedInfo) => {
    if (info.windowId === windowId) finish();
  };
  event?.addListener(onClosed);
  // Chrome 141 lacks onClosed. Also cover an already closed panel.
  const timeout = setTimeout(finish, event ? 1200 : 600);
  try {
    await chrome.sidePanel.close({ windowId });
    await hidden;
  } finally {
    clearTimeout(timeout);
    event?.removeListener(onClosed);
  }
  // Keep popup mode and the pending handoff if the user switched windows.
  const win = await chrome.windows.get(windowId);
  if (win.focused) await chrome.action.openPopup({ windowId });
}

type TimedUrl = { url: string; at: number };
type Navigation = TimedUrl & { tabId: number; visible: boolean };
const MATCH_WINDOW = 2000;
let pending: Navigation[] = [];
let recent: TimedUrl[] = [];

// Several tabs can navigate to the same URL before Chrome reports any visits.
// Consume each event once, preferring the closest time and FIFO on a tie.
function pair<T extends TimedUrl, U extends TimedUrl>(event: T, own: T[], other: U[]) {
  const cutoff = event.at - MATCH_WINDOW;
  while (own.length && own[0]!.at < cutoff) own.shift();
  while (other.length && other[0]!.at < cutoff) other.shift();
  let best = -1;
  let distance = Infinity;
  for (let i = 0; i < other.length; i++) {
    const candidate = other[i]!;
    if (candidate.url !== event.url) continue;
    const delta = Math.abs(event.at - candidate.at);
    if (delta <= MATCH_WINDOW && delta < distance) {
      best = i;
      distance = delta;
    }
  }
  if (best >= 0) return other.splice(best, 1)[0];
  if (own.length >= 256) own.shift();
  own.push(event);
}

// A background navigation and onVisited can arrive in either order.
function observe(tab: chrome.tabs.Tab, navigation = false) {
  if (!webPage(tab.url) || tab.incognito || tab.id === undefined) return;
  const { url, windowId, id } = tab;
  const at = Date.now();
  const epoch = generation;
  const win = chrome.windows.get(windowId).catch(() => undefined);
  enqueue(async () => {
    const window = await win;
    if (!window || window.type !== "normal" || window.incognito || epoch !== generation) return;
    const visible = tab.active && window.focused;
    if (!visible && !navigation) return;
    if (navigation) {
      const visit = pair({ url, tabId: id, at, visible }, pending, recent);
      if (visit && !visible) await record(url, null, epoch, id, visit.at);
    } else {
      // The user may activate this tab before its visit notification arrives.
      for (let i = pending.length - 1; i >= 0; i--) {
        const nav = pending[i]!;
        if (nav.tabId !== id || nav.url !== url) continue;
        nav.visible = true;
        break;
      }
      await record(url, at, epoch, id);
    }
  });
}

async function record(url: string, viewed: number | null, epoch: number, tabId: number, visitTime?: number) {
  const key = "navigation:" + tabId;
  const [visits, state] = await Promise.all([chrome.history.getVisits({ url }), chrome.storage.session.get(key)]);
  const navigated = Number(state[key]) || 0;
  const local = visits.filter(v => v.visitTime && v.isLocal !== false && !v.transition.endsWith("subframe") &&
    (visitTime === undefined || v.visitTime === visitTime));
  // Two tabs may have loaded the same URL. Prefer this tab's actual load.
  // If it was deleted, don't attach the switch to an older day's visit.
  const last = local.sort((a, b) => navigated
    ? Math.abs(a.visitTime! - navigated) - Math.abs(b.visitTime! - navigated)
    : b.visitTime! - a.visitTime!)[0];
  if (epoch !== generation || !last?.visitTime) return;
  if (visitTime === undefined && navigated && last.visitTime < navigated - MATCH_WINDOW) return;
  observations = updateObservations(observations, {
    url, viewed, visitId: last.visitId, visitTime: last.visitTime,
  });
  await chrome.storage.session.set({ observations });
  changed();
}

async function captureActive(windowId: number) {
  if (windowId < 0) return;
  const epoch = generation;
  const [tab] = await chrome.tabs.query({ active: true, windowId }).catch(() => []);
  if (epoch === generation && tab) observe(tab);
}

// Chrome lists fully removed URLs, but a date-range deletion can also
// invalidate individual visits at URLs that still have history.
async function pruneObservations(removed: Set<string>, epoch: number) {
  observations = observations.filter(mark => !removed.has(mark.url));
  const groups = [...marksByUrl(observations)];
  const valid = new Set<Observation>();
  for (let i = 0; i < groups.length; i += 16) {
    if (epoch !== generation) return; // A newer deletion will recheck the remaining marks.
    await Promise.all(groups.slice(i, i + 16).map(async ([url, marks]) => {
      // Discard unverified marks if Chrome cannot return the visits.
      const visits = await chrome.history.getVisits({ url }).catch(() => []);
      for (const mark of marks) {
        if (visits.some(v => v.visitId === mark.visitId && v.visitTime === mark.visitTime)) valid.add(mark);
      }
    }));
  }
  if (epoch !== generation) return;
  observations = observations.filter(mark => valid.has(mark));
  await chrome.storage.session.set({ observations });
}

async function handle(request: Request, windowId: number, panel: string, cancelled: () => boolean) {
  switch (request.type) {
    case "unpin":
      await returnToPopup(windowId);
      return {};
    case "list": {
      await queue;
      const limit = Math.max(1, Math.floor(request.limit));
      const prior = continuation;
      const resume = prior && prior.panel === panel && prior.id === request.cursor &&
        prior.query === request.query && prior.limit < limit;
      const scan = resume ? prior.scan : newScan();
      const start = revision;
      continuation = undefined;
      const entries = await listHistory(request.query, limit + 1, observations, cancelled, scan);
      const more = entries.length > limit;
      let cursor: string | undefined;
      if (more && start === revision && !cancelled()) {
        cursor = crypto.randomUUID();
        continuation = { id: cursor, panel, query: request.query, limit, scan };
      }
      return { source: "chrome", entries: entries.slice(resume ? prior.limit : 0, limit), more, cursor, append: !!resume };
    }
    case "history": {
      const query = request.url ? "?q=" + encodeURIComponent(request.url) : "";
      await chrome.tabs.create({ windowId, url: "chrome://history/" + query });
      return {};
    }
    case "open": {
      if (!webPage(request.url)) throw new Error();
      if (request.mode === "reuse") {
        const tabs = await chrome.tabs.query({ windowId });
        const key = tabKey(request.url);
        const existing = tabs.filter(tab => tab.url && tabKey(tab.url) === key)
          .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];
        if (existing?.id !== undefined) {
          const tab = await chrome.tabs.update(existing.id, { active: true });
          if (existing.active && tab) observe(tab);
          return {};
        }
      }
      await chrome.tabs.create({ url: request.url, windowId, active: request.mode !== "background" });
      return {};
    }
    default: throw new Error("Unknown request");
  }
}

void cleanLegacy().catch(() => console.warn("TimeFlow legacy cleanup failed"));
chrome.runtime.onStartup.addListener(restorePreference);
chrome.runtime.onInstalled.addListener(restorePreference);
chrome.tabs.onActivated.addListener(info => { void captureActive(info.windowId); });
chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (tab.incognito) return;
  if (change.url) {
    const key = "navigation:" + id;
    if (webPage(change.url)) {
      void chrome.storage.session.set({ [key]: Date.now() });
      observe(tab, true);
    } else void chrome.storage.session.remove(key);
  }
  if (webPage(tab.url) && (change.title || change.status === "complete")) changed();
});
chrome.tabs.onRemoved.addListener(id => {
  // A just-closed background tab can still have an incoming visit event.
  void chrome.storage.session.remove("navigation:" + id);
});
chrome.windows.onFocusChanged.addListener(id => { void captureActive(id); });
chrome.windows.onRemoved.addListener(id => {
  void chrome.storage.session.remove("handoff:" + id);
});
chrome.history.onVisited.addListener(item => {
  const { url, lastVisitTime } = item;
  const epoch = generation;
  if (webPage(url) && lastVisitTime) enqueue(async () => {
    if (epoch !== generation) return;
    const nav = pair({ url, at: lastVisitTime }, recent, pending);
    if (nav && !nav.visible) await record(url, null, epoch, nav.tabId, lastVisitTime);
    changed();
  });
});
chrome.history.onVisitRemoved.addListener(change => {
  invalidate();
  const epoch = ++generation;
  const removed = new Set(change.urls);
  recent = change.allHistory ? [] : recent.filter(event => !removed.has(event.url));
  pending = change.allHistory ? [] : pending.filter(event => !removed.has(event.url));
  updates.postMessage(change.allHistory ? "clear" : "removed");
  enqueue(async () => {
    if (change.allHistory) {
      observations = [];
      const keys = await chrome.storage.session.getKeys();
      await chrome.storage.session.remove(keys.filter(k => k === "observations" ||
        k.startsWith("handoff:") || k.startsWith("navigation:")));
    } else {
      await pruneObservations(removed, epoch);
    }
  });
  void cleanLegacy(change).catch(() => console.warn("TimeFlow legacy cleanup failed"));
});

const latest = new Map<string, object>();
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(""))) return;
  const { request, windowId } = message as { request: Request; windowId: number };
  if (request.type === "unpin" && sender.url !== chrome.runtime.getURL("sidepanel.html")) return;
  const key = sender.documentId ?? String(windowId);
  const epoch = generation;
  if (request.type === "list") latest.set(key, request);
  const cancelled = () => generation !== epoch || (request.type === "list" && latest.get(key) !== request);
  void handle(request, windowId, key, cancelled).then(
    result => reply(cancelled() ? { failed: true } : result), () => reply({ failed: true }),
  ).finally(() => { if (latest.get(key) === request) latest.delete(key); });
  return true;
});
