import { clock, dateHeading, dateKey, webPage, type Entry, type Request, type Result } from "./model.js";
import { closedRows, type Closed, type ClosedWindow } from "./closed.js";

const main = document.querySelector("main")!;
const waiting = document.querySelector<HTMLElement>("#waiting")!;
const input = document.querySelector("input")!;
const clearButton = document.querySelector<HTMLButtonElement>("#clear")!;
const menu = document.querySelector<HTMLElement>("#menu")!;
const hint = document.querySelector<HTMLElement>("#hint")!;
const toast = document.querySelector<HTMLElement>("#toast")!;

const PAGE = 80;
type Page = "all" | "closed";
function initialState(page: Page) {
  return {
    page, query: "", collapsed: [] as number[], beforeCollapsed: [] as number[],
    toggled: [] as string[], beforeToggled: [] as string[],
    limit: PAGE, beforeLimit: PAGE, scroll: 0, beforeSearch: 0,
  };
}
const views = { all: initialState("all"), closed: initialState("closed") };
let state = views.all;
export type ViewState = { current: Page; views: typeof views };

function currentScroll() {
  return main.inert ? state.scroll : main.scrollTop;
}

export function snapshot(): ViewState {
  state.scroll = currentScroll();
  return { current: state.page, views };
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
}

function icon(name: string) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", "#i-" + name);
  svg.setAttribute("aria-hidden", "true");
  svg.append(use);
  return svg;
}

function button(title: string, run: (event: MouseEvent) => void, glyph = "", label = "") {
  const el = node("button");
  el.type = "button";
  el.setAttribute("aria-label", title);
  if (glyph) el.append(icon(glyph));
  if (label) el.append(label);
  else el.title = title;
  el.onclick = run;
  return el;
}

let toastTimer = 0;
export function notify(message: string) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = window.setTimeout(() => { toast.hidden = true; }, 2500);
}

let hintTimer = 0;
function hideHint() {
  clearTimeout(hintTimer);
  hint.hidden = true;
  hint.replaceChildren();
}

function tooltip(el: HTMLElement, title: string, url?: string) {
  const show = () => {
    hideHint();
    hintTimer = window.setTimeout(() => {
      if (!el.isConnected || menu.matches(":popover-open")) return;
      const rect = el.getBoundingClientRect();
      hint.replaceChildren(node("strong", "", title));
      if (url && title !== url) hint.append(node("span", "", url));
      hint.hidden = false;
      hint.style.top = (rect.bottom + hint.offsetHeight + 8 < innerHeight
        ? rect.bottom + 3 : Math.max(4, rect.top - hint.offsetHeight - 3)) + "px";
    }, 600);
  };
  el.addEventListener("mouseenter", show);
  el.addEventListener("focus", () => { if (el.matches(":focus-visible")) show(); });
  el.addEventListener("mouseleave", hideHint);
  el.addEventListener("blur", hideHint);
}

function showMenu(anchor: HTMLElement, items: HTMLElement[], point?: MouseEvent) {
  hideHint();
  if (menu.matches(":popover-open")) menu.hidePopover();
  menu.replaceChildren(...items);
  menu.showPopover();
  const rect = anchor.getBoundingClientRect();
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  const left = point?.clientX ?? rect.right - width;
  const below = point?.clientY ?? rect.bottom + 3;
  const above = (point?.clientY ?? rect.top - 3) - height;
  menu.style.left = Math.max(8, Math.min(left, innerWidth - width - 8)) + "px";
  menu.style.top = Math.max(6, below + height + 6 <= innerHeight ? below : above) + "px";
  anchor.setAttribute("aria-expanded", "true");
  const row = anchor.closest(".row");
  row?.classList.add("active");
  menu.onbeforetoggle = e => {
    if (e.newState === "closed") {
      anchor.setAttribute("aria-expanded", "false");
      row?.classList.remove("active");
      menu.onbeforetoggle = null;
      menu.replaceChildren();
    }
  };
  items[0]?.focus({ preventScroll: true });
}

let searchTimer = 0;
let updateTimer = 0;
let waitTimer = 0;
let composing = false;

// Keep fast searches flicker-free, but never let a click target the old query.
function beginChange(scroll: number) {
  clearTimeout(updateTimer);
  stopPaging();
  hideHint();
  if (menu.matches(":popover-open")) menu.hidePopover();
  status.textContent = "";
  retry.hidden = true;
  state.scroll = scroll;
  requestId++;
  pendingMove = undefined;
  if (!main.inert) {
    main.inert = true;
    waitTimer = window.setTimeout(() => { waiting.hidden = false; }, 180);
  }
  waiting.textContent = state.query.trim() ? "正在搜索…" : "正在加载…";
}

function finishChange() {
  clearTimeout(waitTimer);
  waiting.hidden = true;
  main.inert = false;
}

function navigate(page: Page) {
  if (state.page === page) return;
  clearTimeout(searchTimer);
  toast.hidden = true;
  state.scroll = currentScroll();
  state = views[page];
  beginChange(state.scroll);
  void render();
}

let windowId: number;
let requestId = 0;
let displayedId = -1;
const status = document.querySelector<HTMLElement>("#status")!;
const retry = document.querySelector<HTMLButtonElement>("#retry")!;
class OutdatedWorker extends Error {}

async function send(request: Request): Promise<Result> {
  const result = await chrome.runtime.sendMessage({ request, windowId });
  if (!result || result.failed) throw new Error("Request failed");
  // Replacing an unpacked extension's files can leave Chrome running the
  // previous worker. Its local database may contain visits deleted in Chrome.
  if (request.type === "list" && result.source !== "chrome") throw new OutdatedWorker();
  return result;
}

function readError(error: unknown, message: string) {
  const outdated = error instanceof OutdatedWorker;
  status.textContent = outdated ? "请在扩展管理页重新加载 TimeFlow" : message;
  retry.textContent = outdated ? "管理扩展" : "重试";
  retry.hidden = false;
  retry.onclick = () => {
    if (outdated) {
      void chrome.tabs.create({ windowId, url: "chrome://extensions/" });
    } else if (end.isConnected) void loadMore();
    else void render(main.scrollTop);
  };
}

async function perform(request: Request, done?: (result: Result) => void) {
  try {
    const result = await send(request);
    done?.(result);
  } catch {
    notify("操作未完成，请刷新后重试。");
  }
}

function openHistory(url?: string) {
  void perform({ type: "history", url }, () => {
    if (document.body.classList.contains("popup")) window.close();
  });
}

function openPage(row: Entry, mode: "reuse" | "new" | "background") {
  hideHint();
  void perform({ type: "open", url: row.url, mode }, () => {
    if (mode !== "background" && document.body.classList.contains("popup")) window.close();
  });
}

function rowMenu(anchor: HTMLElement, row: Entry, point?: MouseEvent) {
  const open = button("在新标签页打开", () => openPage(row, "new"), "open", "在新标签页打开");
  const copy = button("复制链接", async () => {
    try {
      await navigator.clipboard.writeText(row.url);
      notify("已复制链接");
    } catch {
      notify("当前环境不允许复制链接");
    }
  }, "copy", "复制链接");
  const history = button("在 Chrome 历史记录中查看", () => openHistory(row.url), "history", "在 Chrome 历史记录中查看");
  showMenu(anchor, [open, copy, node("hr"), history], point);
}

function highlighted(cls: string, text: string, term: string) {
  const span = node("span", cls);
  const start = text.toLowerCase().indexOf(term.toLowerCase());
  if (term && start >= 0) {
    const end = start + term.length;
    // The prefix can ellipsize on the left. Isolate the original text so
    // punctuation and mixed scripts keep their natural reading order.
    const prefix = node("span", "match-start");
    prefix.append(node("bdi", "", text.slice(0, start)));
    span.append(prefix, node("mark", "", text.slice(start, end)), node("span", "match-end", text.slice(end)));
  } else span.textContent = text;
  return span;
}

function label(title: string, detail: string) {
  const box = node("span", "label");
  const term = state.query.trim();
  box.append(highlighted("name", title, term));
  if (detail) box.append(highlighted("sub", detail, term));
  return box;
}

type Row = Entry | Closed;
const rowData = new WeakMap<Element, Row>();

async function restore(session: Closed, item: HTMLButtonElement) {
  item.disabled = true;
  try {
    await chrome.sessions.restore(session.id);
    if (document.body.classList.contains("popup")) window.close();
  } catch {
    notify("该会话已失效，请重新选择。");
  } finally {
    void render(main.scrollTop);
  }
}

function favicon(url?: string) {
  if (!webPage(url)) return icon("window");
  const image = node("img", "favicon");
  image.alt = "";
  image.loading = "lazy";
  image.onerror = () => image.replaceWith(icon("globe"));
  const local = new URL(chrome.runtime.getURL("/_favicon/"));
  local.searchParams.set("pageUrl", url);
  local.searchParams.set("size", "32");
  image.src = local.href;
  return image;
}

function windowRow(row: ClosedWindow) {
  const group = node("div", "window-group");
  const header = node("div", "row window-row");
  const item = node("button", "item");
  rowData.set(item, row);
  const detail = row.tabs.length < row.total && state.query.trim()
    ? "匹配 " + row.tabs.length + " 个 · 点击标题恢复整窗" : "";
  item.append(icon("window"), label(row.title, detail), node("time", "", clock(row.at)));
  item.title = "恢复整个窗口";
  item.setAttribute("aria-label", "恢复整个" + row.title);
  item.onclick = () => void restore(row, item);
  group.append(header);
  if (row.tabs.length) {
    const children = node("div", "window-tabs");
    children.id = "tabs-" + row.id;
    children.setAttribute("role", "group");
    children.setAttribute("aria-label", row.title);
    const expand = button("展开标签页", () => {
      const index = state.toggled.indexOf(row.id);
      if (index < 0) state.toggled.push(row.id);
      else state.toggled.splice(index, 1);
      show(children.hidden);
    }, "down");
    expand.className = "expand";
    expand.setAttribute("aria-controls", children.id);
    function show(open: boolean) {
      if (open && !children.childElementCount) {
        for (const tab of row.tabs) children.append(listRow(tab, true));
      }
      children.hidden = !open;
      expand.title = open ? "收起标签页" : "展开标签页";
      expand.setAttribute("aria-label", expand.title);
      expand.setAttribute("aria-expanded", String(open));
    }
    show(Boolean(state.query.trim()) !== state.toggled.includes(row.id));
    header.append(expand);
    group.append(children);
  }
  header.append(item);
  return group;
}

function listRow(row: Row, nested = false): HTMLElement {
  if ("tabs" in row) return windowRow(row);
  const wrap = node("div", "row");
  const item = node("button", "item");
  rowData.set(item, row);
  const term = state.query.trim().toLowerCase();
  const url = "url" in row ? row.url : row.address;
  let detail = "url" in row && row.synced ? "其他设备同步" : "";
  if (url && term && !row.title.toLowerCase().includes(term)) {
    const short = url.replace(/^https?:\/\//, "");
    detail += (detail ? " · " : "") + (short.toLowerCase().includes(term) ? short : url);
  }
  item.append(favicon(url), label(row.title, detail));
  if (!nested) item.append(node("time", "", clock(row.at)));
  wrap.append(item);
  if ("url" in row) {
    item.onclick = e => openPage(row, e.ctrlKey || e.metaKey ? "background" : "reuse");
    item.onmousedown = e => { if (e.button === 1) e.preventDefault(); };
    item.onauxclick = e => { if (e.button === 1) openPage(row, "background"); };
    const actions = node("div", "row-actions");
    const dots = button("更多操作", e => {
      e.preventDefault();
      if (dots.getAttribute("aria-expanded") === "true") menu.hidePopover();
      else rowMenu(dots, row);
    }, "more");
    // Keep light dismissal from closing the menu before its own toggle runs.
    dots.popoverTargetElement = menu;
    dots.setAttribute("aria-controls", "menu");
    dots.setAttribute("aria-expanded", "false");
    actions.append(dots);
    wrap.append(actions);
    wrap.oncontextmenu = e => {
      e.preventDefault();
      rowMenu(dots, row, e.clientX || e.clientY ? e : undefined);
    };
    tooltip(item, row.title, row.url);
  } else {
    item.onclick = () => void restore(row, item);
    item.setAttribute("aria-label", "恢复 " + row.title);
    tooltip(item, row.title, url);
  }
  return wrap;
}

function labelDate(heading: HTMLButtonElement, at: number) {
  const { title, detail } = dateHeading(at);
  heading.replaceChildren(icon("down"), node("span", "", title), node("span", "date-detail", detail));
}

function dateGroup(at: number) {
  const key = dateKey(at);
  const section = node("section", "day");
  const heading = node("button", "heading");
  const body = node("div", "day-rows");
  heading.dataset.at = String(at);
  labelDate(heading, at);
  body.id = "day-" + key;
  heading.setAttribute("aria-controls", body.id);
  const rows: Row[] = [];
  function draw() {
    if (body.hidden) return;
    const fragment = document.createDocumentFragment();
    for (let i = body.childElementCount; i < rows.length; i++) fragment.append(listRow(rows[i]!));
    body.append(fragment);
  }
  function expand(open: boolean) {
    heading.setAttribute("aria-expanded", String(open));
    body.hidden = !open;
    draw();
  }
  expand(!state.collapsed.includes(key));
  heading.onclick = () => {
    const top = section.offsetTop;
    if (body.hidden) state.collapsed = state.collapsed.filter(day => day !== key);
    else state.collapsed.push(key);
    expand(body.hidden);
    if (main.scrollTop > top) main.scrollTop = top;
  };
  section.append(heading, body);
  main.append(section);
  return { key, rows, draw };
}

let tail: ReturnType<typeof dateGroup> | undefined;
function grouped(rows: Row[]) {
  for (const row of rows) {
    if (tail?.key !== dateKey(row.at)) {
      tail?.draw();
      tail = dateGroup(row.at);
    }
    tail.rows.push(row);
  }
  tail?.draw();
  if (!tail) {
    const empty = node("div", "empty");
    empty.setAttribute("role", "status");
    const searching = state.query.trim();
    const closed = state.page === "closed";
    empty.append(
      icon(searching ? "find" : closed ? "window" : "history"),
      node("strong", "", searching ? "没有匹配的记录" : closed ? "最近没有关闭的标签页或窗口" : "暂无历史记录"),
      node("p", "", searching ? "试试更短的标题或网址片段" : closed ? "关闭后可以在这里恢复" : "浏览过的网页会显示在这里"),
    );
    main.append(empty);
  }
}

const end = node("div", "page-end");
end.setAttribute("aria-hidden", "true");
let cursor: string | undefined;
let shown: Entry[] = [];
let loading = false;
const observer = new IntersectionObserver(entries => {
  if (entries.at(-1)?.isIntersecting) void loadMore();
}, { root: main, rootMargin: "0px 0px 420px" });

function stopPaging() {
  observer.disconnect();
  end.remove();
  loading = false;
  cursor = undefined;
}

function clearRows() {
  if (menu.matches(":popover-open")) menu.hidePopover();
  main.replaceChildren();
  tail = undefined;
  shown = [];
}

function watchNext(result: Result) {
  cursor = result.cursor;
  if (!result.more) return;
  main.append(end);
  observer.observe(end);
}

function samePrefix(entries: Entry[]) {
  return shown.every((row, i) => {
    const next = entries[i];
    return next?.url === row.url && next.at === row.at && next.title === row.title && next.synced === row.synced;
  });
}

async function loadMore() {
  if (!end.isConnected || loading || state.page !== "all" || displayedId !== requestId) return;
  const version = requestId;
  const limit = state.limit + PAGE;
  loading = true;
  observer.disconnect();
  try {
    const result = await send({ type: "list", query: state.query, limit, cursor });
    if (version !== requestId) return;
    end.remove();
    // Normal paging only appends. Writing scrollTop while the user is still
    // scrolling can interrupt trackpad momentum.
    const rebuild = !result.append && !samePrefix(result.entries);
    const scroll = rebuild ? main.scrollTop : 0;
    if (rebuild) clearRows();
    const added = result.append ? result.entries : result.entries.slice(shown.length);
    grouped(added);
    shown.push(...added);
    state.limit = limit;
    if (rebuild) main.scrollTop = scroll;
    loading = false;
    status.textContent = "";
    retry.hidden = true;
    watchNext(result);
  } catch (error) {
    if (version !== requestId) return;
    loading = false;
    readError(error, "更早的历史记录加载失败");
  }
}

type Move = "open" | "first" | "last";
let renderingId = -1;
let pendingMove: Move | undefined;

function moveFromSearch(move: Move) {
  if (document.activeElement !== input) return;
  const items = visibleItems();
  const selected = move === "last" ? items.at(-1) : items[0];
  if (move === "open" && state.page === "all") {
    selected?.click();
    return;
  }
  // A matching tab can be inside a large closed window. Focus it without
  // accidentally restoring every other tab on the first Enter.
  const child = move === "open" && selected?.closest(".window-group")
    ?.querySelector<HTMLButtonElement>(".window-tabs:not([hidden]) .item");
  (child || selected)?.focus();
}

function restoreFocus(row: Row) {
  const match = visibleItems().find(item => {
    const next = rowData.get(item);
    if (!next) return false;
    if ("id" in row) return "id" in next && row.id === next.id;
    return "url" in next && row.url === next.url && dateKey(row.at) === dateKey(next.at);
  });
  (match ?? input).focus({ preventScroll: true });
}

async function render(scroll = state.scroll, move?: Move, refresh = false) {
  stopPaging();
  const version = ++requestId;
  renderingId = version;
  pendingMove = move;
  const { page, query, limit } = state;
  document.querySelector("#all")!.setAttribute("aria-pressed", String(page === "all"));
  document.querySelector("#closed")!.setAttribute("aria-pressed", String(page === "closed"));
  if (!composing && input.value !== query) input.value = query;
  clearButton.hidden = !input.value;
  input.placeholder = page === "closed" ? "搜索最近关闭" : "搜索历史记录";
  input.setAttribute("aria-label", input.placeholder);
  try {
    const result = page === "closed" ? closedRows(await chrome.sessions.getRecentlyClosed(), query)
      : await send({ type: "list", query, limit });
    if (version !== requestId) return;
    const focused = refresh && document.activeElement?.matches(".item:focus-visible")
      ? rowData.get(document.activeElement) : undefined;
    if (refresh) scroll = currentScroll();
    finishChange();
    hideHint();
    retry.hidden = true;
    status.textContent = "";
    if (refresh && !Array.isArray(result) && result.entries.length === shown.length &&
        main.childElementCount && samePrefix(result.entries)) {
      watchNext(result);
    } else {
      clearRows();
      if (Array.isArray(result)) {
        grouped(result);
      } else {
        shown = result.entries;
        grouped(shown);
        watchNext(result);
      }
      main.scrollTop = scroll;
      if (focused) restoreFocus(focused);
    }
    displayedId = version;
    if (pendingMove) moveFromSearch(pendingMove);
  } catch (error) {
    if (version !== requestId) return;
    finishChange();
    clearRows();
    readError(error, "读取失败");
  } finally {
    if (renderingId === version) {
      renderingId = -1;
      pendingMove = undefined;
    }
  }
}

function visibleItems() {
  return [...main.querySelectorAll<HTMLButtonElement>(".item:not(:disabled)")]
    .filter(el => !el.closest("[hidden]"));
}

export function mount(id: number, saved?: ViewState) {
  windowId = id;
  if (saved?.views && (saved.current === "all" || saved.current === "closed")) {
    Object.assign(views, saved.views);
    state = views[saved.current];
  }
  void render();
  // A pinned panel can stay open overnight. Update labels only, without
  // querying history or losing the scroll position and collapsed dates.
  function nextMidnight() {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    window.setTimeout(() => {
      main.querySelectorAll<HTMLButtonElement>(".heading").forEach(el => labelDate(el, Number(el.dataset.at)));
      nextMidnight();
    }, Math.max(1, midnight.getTime() - Date.now()));
  }
  nextMidnight();
  if (document.body.classList.contains("popup")) input.focus();
  function schedule() {
    clearTimeout(updateTimer);
    updateTimer = window.setTimeout(() => void render(currentScroll(),
      renderingId === requestId ? pendingMove : undefined, !main.inert), 100);
  }
  const updates = new BroadcastChannel("timeflow-updates");
  updates.onmessage = event => {
    if (event.data === "clear") {
      composing = false;
      input.value = "";
      views.all = initialState("all");
      views.closed = initialState("closed");
      state = views.all;
      menu.hidePopover();
      clearTimeout(searchTimer);
      clearTimeout(updateTimer);
      finishChange();
      hideHint();
      clearRows();
      toast.hidden = true;
      void render(0);
    } else if (state.page === "all") {
      if (event.data === "removed") {
        clearTimeout(searchTimer);
        beginChange(currentScroll());
        clearRows();
        void render();
        return;
      }
      schedule();
    }
  };
  chrome.sessions.onChanged.addListener(() => { if (state.page === "closed") schedule(); });
  function dismissOverlays() {
    hideHint();
    if (menu.matches(":popover-open")) menu.hidePopover();
  }
  main.onscroll = dismissOverlays;
  window.addEventListener("resize", dismissOverlays);
  function search() {
    clearButton.hidden = !input.value;
    if (composing || input.value === state.query) return;
    if (!state.query.trim()) {
      state.beforeSearch = currentScroll();
      state.beforeLimit = state.limit;
      state.beforeCollapsed = state.collapsed;
      state.beforeToggled = state.toggled;
    }
    state.query = input.value;
    state.collapsed = state.query.trim() ? [] : state.beforeCollapsed;
    state.toggled = state.query.trim() ? [] : state.beforeToggled;
    state.limit = state.query.trim() ? PAGE : state.beforeLimit;
    beginChange(state.query.trim() ? 0 : state.beforeSearch);
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => void render(), 100);
  }
  input.oninput = search;
  input.onblur = () => { pendingMove = undefined; };
  clearButton.onclick = () => {
    input.value = "";
    search();
    input.focus();
  };
  document.querySelector(".search")!.addEventListener("click", e => {
    if (!(e.target as Element).closest("button")) input.focus();
  });
  input.addEventListener("compositionstart", () => {
    composing = true;
    clearTimeout(searchTimer);
    requestId++;
  });
  input.addEventListener("compositionend", () => {
    composing = false;
    if (input.value === state.query) schedule();
    else search();
  });
  document.querySelector<HTMLButtonElement>("#all")!.onclick = () => navigate("all");
  document.querySelector<HTMLButtonElement>("#closed")!.onclick = () => navigate("closed");
  document.querySelector<HTMLButtonElement>("#history")!.onclick = () => openHistory();
  menu.addEventListener("click", e => {
    if ((e.target as Element).closest("button")) menu.hidePopover();
  }, true);
  document.addEventListener("keydown", e => {
    if (e.isComposing || composing) return;
    const inMenu = menu.matches(":popover-open");
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
      e.preventDefault();
      if (inMenu) menu.hidePopover();
      input.focus();
      input.select();
      return;
    }
    if (e.target === input && (e.key === "ArrowDown" || e.key === "ArrowUp" ||
        (e.key === "Enter" && state.query.trim()))) {
      e.preventDefault();
      const move = e.key === "Enter" ? "open" : e.key === "ArrowUp" ? "last" : "first";
      if (displayedId === requestId) {
        moveFromSearch(move);
        return;
      }
      if (renderingId === requestId) {
        pendingMove = move;
        return;
      }
      clearTimeout(searchTimer);
      clearTimeout(updateTimer);
      // Resolve the current search before opening anything, even if the
      // user pressed Enter before the debounce timer fired.
      void render(0, move);
      return;
    }
    const group = (e.target as HTMLElement).closest(".window-group");
    if (group && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      const expand = group.querySelector<HTMLButtonElement>(".expand");
      if (!expand) return;
      e.preventDefault();
      const open = e.key === "ArrowRight";
      if (expand.getAttribute("aria-expanded") !== String(open)) expand.click();
      group.querySelector<HTMLButtonElement>(open ? ".window-tabs .item" : ".window-row .item")?.focus();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      if (inMenu) {
        const origin = main.querySelector<HTMLButtonElement>(".row.active .item");
        menu.hidePopover();
        origin?.focus({ preventScroll: true });
        hideHint();
      } else if (state.query) clearButton.click();
      else if (document.body.classList.contains("popup")) document.querySelector<HTMLButtonElement>("#close")!.click();
    }
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    const items = inMenu ? Array.from(menu.querySelectorAll("button")) : visibleItems();
    if (!items.length) return;
    e.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (!inMenu && index === 0 && e.key === "ArrowUp") {
      input.focus();
      return;
    }
    if (!inMenu && e.key === "ArrowDown" && index === items.length - 1 && end.isConnected) {
      void loadMore();
      return;
    }
    const next = e.key === "ArrowDown" ? index + 1 : (index === -1 ? items.length : index) - 1;
    items[(next + items.length) % items.length]?.focus();
  });
}
