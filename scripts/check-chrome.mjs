// Optional end-to-end regression check. Puppeteer creates a fresh temporary
// profile for this browser. No profile path or existing browser is accepted.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const executablePath = process.env.CHROME_FOR_TESTING;
assert.ok(executablePath, "Set CHROME_FOR_TESTING to the Chrome for Testing executable");
const tools = process.env.TIMEFLOW_TEST_TOOLS || ".browser-profile/qa";
const puppeteer = createRequire(resolve(tools, "package.json"))("puppeteer-core");
const browser = await puppeteer.launch({
  executablePath, headless: true, pipe: true, enableExtensions: [resolve("dist")],
  args: ["--disable-background-networking", "--disable-sync", "--no-proxy-server",
    "--host-resolver-rules=MAP * ~NOTFOUND"],
});

async function eventually(check, message) {
  const deadline = Date.now() + 5000;
  do {
    if (await check()) return;
    await delay(50);
  } while (Date.now() < deadline);
  assert.fail(message);
}

try {
  const worker = await browser.waitForTarget(t =>
    t.type() === "service_worker" && t.url().endsWith("/background.js"));
  const panel = await browser.newPage();
  await panel.goto(new URL("sidepanel.html", worker.url()).href);
  await panel.waitForSelector(".empty");
  const titles = () => panel.$$eval(".row .name", rows => rows.map(row => row.textContent));
  const expectRows = text => eventually(async () => (await titles()).join(",") === text,
    "Expected history rows " + text);

  async function newTab(active) {
    const url = "about:blank#" + crypto.randomUUID();
    const id = await panel.evaluate(async (url, active) =>
      (await chrome.tabs.create({ url, active })).id, url, active);
    const target = await browser.waitForTarget(t => t.url() === url);
    const page = await target.page();
    await page.setRequestInterception(true);
    page.on("request", request => {
      const name = new URL(request.url()).pathname === "/A" ? "A" : "B";
      void request.respond({ contentType: "text/html", body: "<title>" + name + "</title>" });
    });
    return { id, page };
  }
  const activate = tab => panel.evaluate(id => chrome.tabs.update(id, { active: true }), tab.id);
  const a = await newTab(true);
  await a.page.goto("https://example.test/A");
  await expectRows("A");

  const url = "https://example.test/B";
  const tabs = await Promise.all(Array.from({ length: 5 }, () => newTab(false)));
  await Promise.all(tabs.map(tab => tab.page.goto(url)));
  await eventually(() => panel.evaluate(async url => {
    const visits = await chrome.history.getVisits({ url });
    const { observations = [] } = await chrome.storage.session.get("observations");
    return visits.length === 5 && visits.every(v => observations.some(m =>
      m.url === url && m.visitId === v.visitId && m.viewed === null));
  }, url), "Each background visit should have its own unviewed marker");
  await tabs[0].page.close();
  await expectRows("A");
  await activate(tabs[1]);
  await expectRows("B,A");
  await activate(a);
  await expectRows("A,B");
  await activate(tabs[2]);
  await expectRows("B,A");
  assert.equal(await panel.evaluate(async url => (await chrome.history.getVisits({ url })).length, url), 5);
  console.log("PASS: background tabs, close before viewing, deduplication and tab switching");

  // Delete just one of several visits in this temporary profile. Chrome can
  // send an empty URL list when there are still visits for the same page.
  const extra = await newTab(false);
  await extra.page.goto(url);
  const markers = () => panel.evaluate(async url => {
    const { observations = [] } = await chrome.storage.session.get("observations");
    return observations.filter(m => m.url === url).map(m => m.visitId).sort();
  }, url);
  await eventually(async () => (await markers()).length === 6, "Expected six marked visits");
  const kept = await panel.evaluate(async url => {
    const visits = (await chrome.history.getVisits({ url })).sort((a, b) => b.visitTime - a.visitTime);
    const startTime = Math.floor(visits[0].visitTime);
    if (visits.length !== 6 || visits[1].visitTime >= startTime) throw new Error("Ambiguous test range");
    await chrome.history.deleteRange({ startTime, endTime: startTime + 1 });
    const remaining = await chrome.history.getVisits({ url });
    return remaining.map(v => v.visitId).sort();
  }, url);
  assert.equal(kept.length, 5);
  await eventually(async () => (await markers()).length === 5, "Deleted visit still in session storage");
  assert.deepEqual(await markers(), kept);
  await expectRows("B,A");
  console.log("PASS: partial deletion removes only the deleted visit's marker");

  await panel.bringToFront();
  await panel.hover(".row .item");
  await panel.waitForSelector("#hint:not([hidden])");
  await panel.click(".row-actions button");
  await panel.waitForSelector("#menu:popover-open");
  assert.equal(await panel.$eval("#hint", el => el.textContent), "");
  await panel.keyboard.press("Escape");
  assert.equal(await panel.$eval("#menu", el => el.childElementCount), 0);
  assert.equal(await panel.evaluate(() => document.activeElement.matches(".row .item")), true);
  console.log("PASS: closing the menu releases temporary content and restores focus");
  await panel.focus("input");
  await panel.keyboard.press("ArrowDown");
  await panel.keyboard.press("ArrowDown");
  const selected = () => panel.evaluate(() => document.activeElement.querySelector(".name")?.textContent);
  assert.equal(await selected(), "A");
  await panel.evaluate(() => {
    window.changes = new BroadcastChannel("timeflow-updates");
    window.rows = Array.from({ length: 50 }, (_, i) => ({
      url: "https://example.test/" + i, title: "Page " + i, at: Date.now() - i,
    }));
    rows.push({ url: "https://example.test/A", title: "A", at: Date.now() - 60 });
    window.opened = [];
    window.queries = 0;
    chrome.runtime.sendMessage = async ({ request }) => {
      if (request.type === "open") {
        opened.push(request.url);
        return {};
      }
      if (request.query) {
        queries++;
        await new Promise(resolve => { window.resumeSearch = resolve; });
      }
      return { source: "chrome", more: false, entries: rows.filter(r => r.title.includes(request.query)) };
    };
    changes.postMessage("changed");
  });
  await eventually(async () => (await titles()).length === 51, "Expected updated history");
  assert.equal(await selected(), "A");
  await panel.evaluate(() => {
    document.querySelector("main").scrollTop = 300;
    rows.pop();
    changes.postMessage("removed");
  });
  await eventually(async () => (await titles()).length === 50, "Expected partial removal");
  assert.equal(await panel.$eval("main", el => el.scrollTop), 300);
  await panel.focus("input");
  await panel.keyboard.type("Page 42");
  assert.equal(await panel.$eval("main", el => el.inert), true);
  await panel.waitForSelector("#waiting:not([hidden])", { timeout: 3000 });
  await panel.keyboard.press("Enter");
  await panel.keyboard.press("Enter");
  assert.deepEqual(await panel.evaluate(() => [queries, opened]), [1, []]);
  await panel.evaluate(() => resumeSearch());
  await expectRows("Page 42");
  assert.deepEqual(await panel.evaluate(() => opened), ["https://example.test/42"]);
  await panel.click("#clear");
  await eventually(async () => (await titles()).length === 50, "Expected original list");
  assert.equal(await panel.$eval("main", el => el.scrollTop), 300);
  console.log("PASS: keyboard selection, scroll position and pending search");

  // The on-disk panel may be newer than Chrome's registered service worker.
  await panel.evaluate(() => {
    chrome.runtime.sendMessage = async () => ({
      entries: [{ title: "Deleted", url: "https://example.test/deleted", at: Date.now() }],
      days: 30, importing: false, more: false,
    });
    const input = document.querySelector("input");
    input.value = "Deleted";
    input.dispatchEvent(new Event("input"));
  });
  await eventually(() => panel.$eval("#status", el => el.textContent.includes("重新加载")),
    "Expected a reload prompt for an outdated worker");
  assert.deepEqual(await titles(), []);
  assert.equal(await panel.$eval("#retry", el => el.textContent), "管理扩展");
  console.log("PASS: legacy history is not displayed before reloading the extension");
} finally {
  await browser.close();
}
