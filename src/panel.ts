import { mount, notify, snapshot, type ViewState } from "./view.js";

const popup = location.pathname === "/popup.html";
const toggle = document.querySelector<HTMLButtonElement>("#switch")!;
const close = document.querySelector<HTMLButtonElement>("#close")!;
close.hidden = !popup;
close.onclick = () => window.close();
toggle.title = popup ? "固定到侧栏" : "取消固定";
toggle.setAttribute("aria-label", toggle.title);
toggle.querySelector("use")!.setAttribute("href", popup ? "#i-pin" : "#i-unpin");

function reportError(reason: unknown) {
  console.error(reason);
  notify("无法切换面板，请从工具栏重新打开。");
}

// Resolve the window before the click so sidePanel.open receives a user gesture.
async function initialize() {
  const { id: windowId } = await chrome.windows.getCurrent();
  if (windowId === undefined) throw new Error("No current window");
  const key = "handoff:" + windowId;
  const pending = (await chrome.storage.session.get(key))[key] as
    { expires: number; toPopup: boolean; state: ViewState } | undefined;
  if (pending) await chrome.storage.session.remove(key);
  const saved = pending?.toPopup === popup && pending.expires > Date.now() ? pending.state : undefined;
  mount(windowId, saved);
  toggle.disabled = false;
  toggle.addEventListener("click", async () => {
    toggle.disabled = true;
    try {
      // Queue this before opening the new surface, without awaiting away the user gesture.
      const save = chrome.storage.session.set({
        [key]: { expires: Date.now() + 10_000, toPopup: !popup, state: snapshot() },
      });
      if (popup) {
        // Opening the side panel can destroy the popup immediately.
        await Promise.all([
          save,
          chrome.sidePanel.open({ windowId }),
          chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }),
          chrome.storage.local.set({ pinned: true }),
        ]);
        window.close();
      } else {
        await save;
        await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
        await chrome.storage.local.set({ pinned: false });
        // The panel document goes away during close. The worker finishes the switch.
        const result = await chrome.runtime.sendMessage({ request: { type: "unpin" }, windowId });
        if (result?.failed) throw new Error("Could not close side panel");
      }
    } catch (reason) {
      // Keep the toolbar usable if Chrome rejected the transition.
      await Promise.allSettled([
        chrome.storage.session.remove(key),
        chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: !popup }),
        chrome.storage.local.set({ pinned: !popup }),
      ]);
      reportError(reason);
      toggle.disabled = false;
    }
  });
}

initialize().catch(reportError);
