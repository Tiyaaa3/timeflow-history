import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";

test("worker uses live Chrome data across windows and clears session state without writing history", async t => {
  const events = {};
  const event = key => ({ addListener(fn) { events[key] = fn; } });
  const session = { "handoff:10": { query: "private" } };
  const local = { pinned: true };
  const api = data => ({
    get: async () => ({ ...data }),
    getKeys: async () => Object.keys(data),
    set: async values => { Object.assign(data, values); },
    remove: async keys => { for (const key of [keys].flat()) delete data[key]; },
  });
  const root = "chrome-extension://demo/";
  const a = "https://example.org/a", b = "https://example.org/b";
  const time = Date.now() - 60000;
  const items = [{ url: b, title: "B", lastVisitTime: time + 1000 }, { url: a, title: "A", lastVisitTime: time }];
  const created = [], activated = [], settings = [];
  const active = { url: a, active: true, id: 5, windowId: 10 };
  globalThis.chrome = {
    runtime: {
      id: "demo", getURL: path => root + path, onMessage: event("message"),
      onStartup: event("startup"), onInstalled: event("installed"),
    },
    storage: { local: api(local), session: api(session) },
    windows: {
      get: async () => ({ type: "normal", focused: true }),
      onRemoved: event("close"), onFocusChanged: event("focus"),
    },
    tabs: {
      onActivated: event("activate"), onUpdated: event("update"), onRemoved: event("remove"),
      query: async ({ windowId }) => windowId === 10 ? [active] : [],
      update: async id => { activated.push(id); return active; },
      create: async args => created.push(args),
    },
    sidePanel: { setPanelBehavior: async opt => settings.push(opt.openPanelOnActionClick) },
    history: {
      onVisitRemoved: event("clear"), onVisited: event("visited"),
      search: async () => [...items],
      getVisits: async ({ url }) => items.filter(i => i.url === url).map(i => ({
        visitTime: i.lastVisitTime, visitId: i.title, transition: "link", isLocal: true,
      })),
    },
  };
  const Channel = globalThis.BroadcastChannel;
  globalThis.BroadcastChannel = class { postMessage() {} };
  t.after(() => { delete globalThis.chrome; globalThis.BroadcastChannel = Channel; });
  await import("../dist/background.js");
  const request = (req, windowId = 10) => new Promise(resolve => events.message({ request: req, windowId },
    { id: "demo", url: root + "popup.html" }, resolve));
  const unpin = (windowId = 10) => new Promise(resolve => {
    const accepted = events.message({ request: { type: "unpin" }, windowId },
      { id: "demo", url: root + "sidepanel.html" }, resolve);
    assert.equal(accepted, true);
  });
  await t.test("unpin waits for the originating window's close event and opens its popup only once", async () => {
    const listeners = new Set();
    const calls = [];
    chrome.sidePanel.onClosed = {
      addListener: listener => listeners.add(listener),
      removeListener: listener => listeners.delete(listener),
    };
    const closed = windowId => listeners.forEach(listener => listener({ windowId }));
    chrome.sidePanel.close = async ({ windowId }) => calls.push(["close", windowId]);
    chrome.action = { openPopup: async ({ windowId }) => calls.push(["popup", windowId]) };
    const pending = unpin();
    await setImmediate();
    closed(11);
    await setImmediate();
    assert.deepEqual(calls, [["close", 10]]);
    closed(10);
    assert.deepEqual(await pending, {});
    assert.equal(listeners.size, 0);
    closed(10);
    assert.deepEqual(calls, [["close", 10], ["popup", 10]]);

    chrome.sidePanel.close = async () => { throw new Error("close rejected"); };
    assert.deepEqual(await unpin(), { failed: true });
    assert.equal(listeners.size, 0);
    assert.equal(calls.length, 2);
  });
  await t.test("unpin on Chrome 141 works without onClosed and does not steal focus", async () => {
    delete chrome.sidePanel.onClosed;
    const opened = [];
    chrome.sidePanel.close = async () => {};
    chrome.action.openPopup = async ({ windowId }) => opened.push(windowId);
    const get = chrome.windows.get;
    chrome.windows.get = async id => ({ focused: id === 10 });
    await Promise.all([unpin(10), unpin(11)]);
    chrome.windows.get = get;
    assert.deepEqual(opened, [10]);
  });
  const list = (id, limit = 80) => request({ type: "list", query: "", limit }, id);
  await events.startup();
  assert.deepEqual(settings, [true]);
  const first = await list(10, 1);
  assert.equal(first.source, "chrome");
  assert.equal(first.more, true);
  assert.ok(first.cursor);
  const extend = cursor => request({ type: "list", query: "", limit: 2, cursor });
  const second = await extend(first.cursor);
  assert.equal(second.source, "chrome");
  assert.equal(second.append, true);
  assert.deepEqual(second.entries.map(i => i.url), [a]);
  assert.equal(second.more, false);
  assert.equal((await extend(first.cursor)).append, false);
  const stale = await list(10, 1);
  events.update(5, { title: "new" }, active);
  assert.equal((await extend(stale.cursor)).append, false);
  assert.deepEqual((await list()).entries.map(i => i.url), [b, a]);
  events.activate({ windowId: 10 });
  await setImmediate();
  const switched = await list();
  assert.deepEqual(switched.entries.map(i => i.url), [a, b]);
  assert.ok(switched.entries[0].at > time + 1000);
  assert.deepEqual(switched, await list(11));
  await request({ type: "open", mode: "reuse", url: a });
  await request({ type: "open", mode: "reuse", url: a }, 11);
  await request({ type: "history", url: b });
  assert.deepEqual(activated, [5]);
  assert.deepEqual(created[0], { url: a, windowId: 11, active: true });
  assert.equal(new URL(created[1].url).searchParams.get("q"), b);
  assert.deepEqual(await request({ type: "delete", url: a }), { failed: true });
  items.pop();
  events.clear({ allHistory: false, urls: [a] });
  assert.deepEqual((await list()).entries.map(i => i.url), [b]);
  assert.deepEqual(session.observations, []);
  // Chrome may still return a visit from yesterday after today's removal.
  items.push({ url: a, title: "A", lastVisitTime: Date.now() - 86400000 });
  session["navigation:5"] = Date.now() - 60000;
  events.activate({ windowId: 10 });
  await setImmediate();
  assert.deepEqual((await list()).entries.map(i => i.url), [b, a]);
  delete session["navigation:5"];
  items.pop();
  for (const first of ["navigation", "visit"]) {
    const url = "https://example.org/" + first;
    const item = { url, title: first, lastVisitTime: Date.now() };
    items.unshift(item);
    const navigate = () => events.update(7, { url }, { url, id: 7, windowId: 10, active: false });
    if (first === "navigation") navigate();
    events.visited(item);
    if (first === "visit") navigate();
    assert.deepEqual((await list()).entries.map(i => i.url), [b]);
    items.shift();
    events.remove(7);
  }
  for (const order of ["navigations first", "visits first"]) {
    await t.test("parallel background tabs share a URL but keep distinct visits: " + order, async t => {
      const url = "https://example.org/burst";
      const base = Date.now();
      const visits = Array.from({ length: 5 }, (_, i) => ({
        visitId: String(100 + i), visitTime: base + i + 0.25, isLocal: true, transition: "link",
      }));
      const getVisits = chrome.history.getVisits;
      chrome.history.getVisits = async arg => arg.url === url ? visits : getVisits(arg);
      const item = { url, title: "burst", lastVisitTime: visits.at(-1).visitTime };
      items.unshift(item);
      t.after(() => {
        chrome.history.getVisits = getVisits;
        items.shift();
        events.clear({ allHistory: false, urls: [url] });
      });
      const navigate = () => {
        for (let i = 0; i < visits.length; i++) {
          events.update(20 + i, { url }, { url, id: 20 + i, windowId: 10, active: false });
        }
      };
      const notify = () => {
        for (const v of visits) events.visited({ ...item, lastVisitTime: v.visitTime });
      };
      if (order === "visits first") notify();
      navigate();
      await setImmediate();
      events.remove(20);
      if (order === "navigations first") notify();
      assert.deepEqual((await list()).entries.map(i => i.url), [b]);
      assert.equal(session.observations.filter(m => m.url === url && m.viewed === null).length, 5);
      const previous = chrome.tabs.query;
      chrome.tabs.query = async () => [{ ...active, id: 21, url }];
      events.activate({ windowId: 10 });
      await setImmediate();
      chrome.tabs.query = previous;
      assert.deepEqual((await list()).entries.map(i => i.url), [url, b]);
      assert.equal(session.observations.filter(m => m.url === url && m.viewed === null).length, 4);
      // A removal may include other URLs and omit the one that still has visits.
      const deleted = session.observations.find(m => m.url === url && m.viewed !== null);
      const index = visits.findIndex(v => v.visitId === deleted.visitId);
      assert.ok(index >= 0);
      const tabCount = visits.length;
      visits.splice(index, 1);
      events.clear({ allHistory: false, urls: order === "visits first" ? [] : [a] });
      assert.deepEqual((await list()).entries.map(i => i.url), [b]);
      const remaining = session.observations.filter(m => m.url === url);
      assert.equal(remaining.length, 4);
      assert.ok(remaining.every(m => m.visitId !== deleted.visitId && m.viewed === null));
      for (let i = 1; i < tabCount; i++) events.remove(20 + i);
    });
  }
  await t.test("a newer clear invalidates a pending visit check without restoring old marks", async () => {
    await list();
    active.url = b;
    events.activate({ windowId: 10 });
    await setImmediate();
    await list();
    assert.equal(session.observations.length, 1);
    const original = chrome.history.getVisits;
    let finish;
    chrome.history.getVisits = () => new Promise(resolve => { finish = resolve; });
    events.clear({ allHistory: false, urls: [] });
    await setImmediate();
    events.clear({ allHistory: true, urls: [] });
    finish(await original({ url: b }));
    chrome.history.getVisits = original;
    await list();
    assert.deepEqual(session, {});
  });
  let release;
  chrome.history.getVisits = async () => new Promise(resolve => { release = resolve; });
  const pending = list();
  await setImmediate();
  items.length = 0;
  events.clear({ allHistory: true, urls: [] });
  release([{ visitId: "B", visitTime: time + 1000, transition: "link" }]);
  assert.deepEqual(await pending, { failed: true });
  assert.deepEqual((await list()).entries, []);
  assert.deepEqual(session, {});
  assert.deepEqual(local, { pinned: true });
});
