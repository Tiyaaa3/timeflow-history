export interface ClosedTab {
  id: string;
  title: string;
  address?: string;
  at: number;
}

export interface ClosedWindow extends ClosedTab {
  tabs: ClosedTab[];
  total: number;
}

export type Closed = ClosedTab | ClosedWindow;

function tabRow(tab: chrome.tabs.Tab, at: number): ClosedTab | undefined {
  if (!tab.sessionId || tab.incognito) return;
  return { id: tab.sessionId, title: tab.title || tab.url || "标签页", at, address: tab.url };
}

function matches(tab: ClosedTab, term: string) {
  return tab.title.toLowerCase().includes(term) || !!tab.address?.toLowerCase().includes(term);
}

// Each child has its own restore ID. Never substitute the window ID if a
// child is unavailable, even when a search matched only one tab.
export function closedRows(sessions: chrome.sessions.Session[], query: string): Closed[] {
  const term = query.trim().toLowerCase();
  const rows: Closed[] = [];
  for (const session of sessions) {
    const at = session.lastModified * 1000;
    if (session.tab) {
      const tab = tabRow(session.tab, at);
      if (tab && matches(tab, term)) rows.push(tab);
      continue;
    }
    const win = session.window;
    if (!win?.sessionId || win.incognito) continue;
    const total = win.tabs?.length ?? 0;
    const title = total ? "窗口 · " + total + " 个标签页" : "窗口";
    const matchWindow = title.includes(term);
    const tabs: ClosedTab[] = [];
    for (const item of win.tabs ?? []) {
      const tab = tabRow(item, at);
      if (tab && (matchWindow || matches(tab, term))) tabs.push(tab);
    }
    if (matchWindow || tabs.length) rows.push({ id: win.sessionId, title, at, total, tabs });
  }
  return rows;
}
