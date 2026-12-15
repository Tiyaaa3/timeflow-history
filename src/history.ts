import { contentKey, dateKey, webPage, type Entry } from "./model.js";

// Only tab switches and background loads need extra state. An observation
// cannot supply a page, a title, or a visit missing from Chrome's results.
export interface Observation {
  url: string;
  visitId: string;
  visitTime: number;
  viewed: number | null;
}

export function updateObservations(old: Observation[], next: Observation) {
  const keep = old.filter(mark => {
    if (mark.url !== next.url || mark.visitId !== next.visitId) return true;
    return mark.viewed !== null && next.viewed !== null && dateKey(mark.viewed) !== dateKey(next.viewed);
  });
  return [...keep.slice(-255), next];
}

export function marksByUrl(marks: Observation[]) {
  const byUrl = new Map<string, Observation[]>();
  for (const mark of marks) {
    if (!byUrl.has(mark.url)) byUrl.set(mark.url, []);
    byUrl.get(mark.url)!.push(mark);
  }
  return byUrl;
}

function addVisits(rows: Map<string, Entry>, url: string, title: string,
    visits: chrome.history.VisitItem[], marks: Observation[]) {
  const days = new Map<number, Entry>();
  function add(at: number, synced: boolean) {
    const day = dateKey(at);
    if ((days.get(day)?.at ?? 0) < at) days.set(day, { url, title: title || url, at, synced });
  }
  for (const visit of visits) {
    if (!visit.visitTime || visit.transition.endsWith("subframe")) continue;
    const views = marks.filter(m => m.visitId === visit.visitId && m.visitTime === visit.visitTime);
    if (views.some(m => m.viewed === null)) continue;
    add(visit.visitTime, visit.isLocal === false);
    for (const view of views) if (view.viewed !== null) add(view.viewed, false);
  }
  for (const [day, row] of days) {
    const key = day + "\n" + contentKey(row);
    const old = rows.get(key);
    // Equal-time duplicates must resolve identically across different batch sizes.
    if (!old || row.at > old.at || (row.at === old.at && row.url < old.url)) rows.set(key, row);
  }
}

// Retain matches for this scroll, not a copy of the entire search space.
export function newScan() {
  return {
    rows: new Map<string, Entry>(), processed: new Set<string>(),
    seenMarks: new Set<string>(), endTime: Infinity,
  };
}

export async function listHistory(query: string, limit: number, marks: Observation[],
    cancelled = () => false, scan = newScan()) {
  const term = query.trim().toLowerCase();
  const { rows, processed } = scan;
  const byUrl = marksByUrl(marks);
  const sorted = () => [...rows.values()].sort((a, b) => b.at - a.at || a.url.localeCompare(b.url));
  // Chrome text search matches word prefixes. Filter titles and URL fragments
  // locally so a query in the middle of a Chinese title also works.
  let size = 96;
  let endTime = scan.endTime;
  let deferred = 0;
  let threshold = 0;
  function possible(item: chrome.history.HistoryItem) {
    const at = item.lastVisitTime ?? Infinity;
    if (at >= threshold || byUrl.get(item.url!)?.some(m => (m.viewed ?? 0) >= threshold)) return true;
    // Keep skipped matches eligible when the user asks for the next page.
    deferred = Math.max(deferred, Math.floor(at) + 1);
    return false;
  }
  if (!endTime) return sorted().slice(0, limit);
  while (!cancelled()) {
    const items = await chrome.history.search({
      text: "", startTime: 0, maxResults: size, ...(Number.isFinite(endTime) && { endTime }),
    });
    if (cancelled()) return [];
    let oldest = Infinity;
    const batch = items.filter(item => {
      // A URL revisited later can appear here with its *global* lastVisitTime.
      // The minimum is a safe upper bound for the unseen portion.
      oldest = Math.min(oldest, item.lastVisitTime ?? Infinity);
      if (!webPage(item.url) || processed.has(item.url)) return false;
      if (byUrl.has(item.url)) scan.seenMarks.add(item.url);
      return !term || item.title?.toLowerCase().includes(term) || item.url.toLowerCase().includes(term);
    });
    // Get visits only for matching URLs. A single URL can occur on several
    // dates, and the most recent visit may still be in a background tab.
    for (let i = 0; i < batch.length; i += 16) {
      if (cancelled()) return [];
      const block = batch.slice(i, i + 16).filter(possible);
      if (!block.length) continue;
      const visits = await Promise.all(block.map(item => chrome.history.getVisits({ url: item.url! })));
      for (const [j, item] of block.entries()) {
        addVisits(rows, item.url!, item.title ?? "", visits[j]!, byUrl.get(item.url!) ?? []);
        processed.add(item.url!);
      }
      if (rows.size >= limit) threshold = sorted()[limit - 1]!.at;
    }
    const result = sorted();
    // Overlap the boundary millisecond to cover ties and fractional times.
    // getVisits already covers every date for a processed URL.
    const next = items.length < size ? 0 : Math.floor(oldest) + 1;
    const last = result[limit - 1];
    if (!next || (last && last.at > oldest &&
        !marks.some(m => (m.viewed ?? 0) >= last.at && !scan.seenMarks.has(m.url)))) {
      scan.endTime = Math.max(deferred, Math.min(endTime, next));
      return result.slice(0, limit);
    }
    if (next < endTime) {
      endTime = next;
      size = term ? 4096 : 512;
    } else {
      // A full batch of ties or revisits cannot advance the time boundary.
      size *= 2;
    }
  }
  return [];
}
