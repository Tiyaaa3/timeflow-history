import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { dateHeading, dayLabel, cutoff, dayNumber, tabKey, webPage } from "../dist/model.js";
import { listHistory, newScan, updateObservations } from "../dist/history.js";

const at = new Date(2026, 0, 2, 12).getTime();
const day = 86400000;
const url = "https://example.org/page";
const video = "https://www.bilibili.com/video/BV1Test12345";

test("only HTTP(S) pages are eligible", () => {
  assert.ok(webPage(url));
  for (const value of ["chrome://settings", "file:///private", "javascript:void(0)", "data:,", undefined]) {
    assert.equal(webPage(value), false);
  }
});

test("local date boundaries include today and cross New Year", () => {
  assert.equal(cutoff(7, new Date(at)), new Date(2025, 11, 27).getTime());
  assert.equal(dayNumber(at - 2 * day, at), 2);
  assert.equal(dayLabel(2, new Date(at)), "2025年12月31日");
  assert.equal(dayLabel(1, new Date(at)), "昨天");
});

test("date headings show relative days, weekdays, and years across January 1", () => {
  const now = new Date(2026, 0, 2, 0, 1);
  assert.deepEqual(dateHeading(at, now), { title: "今天", detail: "1月2日 星期五" });
  assert.deepEqual(dateHeading(at - day, now), { title: "昨天", detail: "1月1日 星期四" });
  assert.deepEqual(dateHeading(at - 2 * day, now), { title: "2025年12月31日", detail: "星期三" });
  assert.deepEqual(dateHeading(at, new Date(2026, 0, 7)), { title: "1月2日", detail: "星期五" });
});

test("existing tabs can still be reused across supported tracking variants", () => {
  const tagged = video + "/?trackid=test&spm_id_from=home&vd_source=sample";
  assert.equal(tabKey(tagged), tabKey(video));
  assert.equal(tabKey(video + "?trackid=test&p=2&vd_source=sample"), tabKey(video + "/?p=2"));
  for (const suffix of ["?p=2", "?t=120", "?other=1", "#comments", "A", "/extra"]) {
    assert.notEqual(tabKey(video + suffix), tabKey(video));
  }
  for (const path of [url, "https://www.bilibili.com/search", "https://notbilibili.com/video/BV1Test12345"]) {
    assert.equal(tabKey(path + "?trackid=test"), path + "?trackid=test");
  }
});

const pages = new Map();
const calls = [];
const searches = [];
function visit(address, time, title = "论文", isLocal = true, transition = "link") {
  const visits = pages.get(address)?.visits ?? [];
  const event = { visitTime: time, visitId: String(time), transition, isLocal };
  visits.push(event);
  pages.set(address, { url: address, title, visits, lastVisitTime: Math.max(...visits.map(v => v.visitTime)) });
  return { url: address, visitTime: time, visitId: event.visitId, viewed: null };
}
beforeEach(() => {
  pages.clear();
  calls.length = 0;
  searches.length = 0;
  globalThis.chrome = { history: {
    search: async ({ text, startTime, maxResults, endTime = Infinity }) => {
      assert.equal(text, "");
      assert.equal(startTime, 0);
      // Order by visits in the requested range, but report the URL's global
      // lastVisitTime, including any visits later than endTime.
      const matches = [];
      for (const item of pages.values()) {
        const latest = Math.max(...item.visits.filter(v => v.visitTime < endTime).map(v => v.visitTime));
        if (Number.isFinite(latest)) matches.push({ item, latest });
      }
      const result = matches.sort((a, b) => b.latest - a.latest).slice(0, maxResults);
      searches.push({ endTime, count: result.length });
      return result.map(row => row.item);
    },
    getVisits: async ({ url }) => { calls.push(url); return pages.get(url).visits; },
  } };
});

test("Chrome supplies each date, latest visit and sync origin, without a 30-day cutoff", async () => {
  visit(url, at - 40 * day);
  visit(url, at - 50);
  visit(url, at, "论文", false);
  visit(url, at + 1, "论文", true, "auto_subframe");
  assert.deepEqual((await listHistory("", 10, [])).map(r => [r.at, r.synced]), [[at, true], [at - 40 * day, false]]);
});

test("back-to-front A moves above B and yesterday's A survives", async () => {
  const a = visit(url, at - day, "A");
  visit(url + "b", at, "B");
  const rows = await listHistory("", 10, [{ ...a, viewed: at + 100 }]);
  assert.deepEqual(rows.map(r => [r.title, r.at]), [["A", at + 100], ["B", at], ["A", at - day]]);
});

test("a hidden background load does not suppress an earlier visit to that URL", async () => {
  visit(url, at - 1);
  const mark = visit(url, at);
  assert.deepEqual((await listHistory("", 10, [mark])).map(r => r.at), [at - 1]);
  const marks = updateObservations([mark], { ...mark, viewed: at + 100 });
  assert.deepEqual((await listHistory("", 10, marks)).map(r => r.at), [at + 100]);
});

test("no resurrection after Chrome removes the source visit or reuses its ID", async () => {
  const old = visit(url, at - day);
  const mark = { ...visit(url, at), viewed: at + 30 };
  pages.get(url).visits.pop();
  assert.deepEqual((await listHistory("", 10, [mark, { ...old, visitTime: at, viewed: at }])).map(r => r.at), [at - day]);
  pages.clear();
  assert.deepEqual(await listHistory("", 10, [mark]), []);
});

test("same title on one hostname collapses before pagination, search can match URL fragments", async () => {
  for (const [i, path] of ["?q=one", "?q=two", "#post", "/other"].entries()) visit(url + path, at - i, "论文标题");
  visit("https://example.org:8080/path", at - 5, "论文标题");
  visit("https://other.example/", at - 6, "论文标题");
  visit(url + "/earlier", at - day, "论文标题");
  assert.deepEqual((await listHistory(" 文标 ", 10, [])).map(r => r.at), [at, at - 6, at - day]);
  assert.equal((await listHistory("q=TWO", 10, []))[0].url, url + "?q=two");
});

test("untitled pages share a key, tab reuse rules do not merge different titles", async () => {
  visit(url, at, "");
  visit(url + "2", at - 1, "");
  const a = video + "?trackid=a", b = video + "?trackid=b";
  assert.equal(tabKey(a), tabKey(b));
  visit(a, at - 2, "甲");
  visit(b, at - 3, "乙");
  assert.deepEqual((await listHistory("", 10, [])).map(r => r.url), [url, a, b]);
});

test("tied duplicates, late search hits, and switched tabs outside the first batch are reachable", async () => {
  for (let i = 0; i < 530; i++) visit(url + i, at, "same");
  visit(url + "foo", at - 1, "next");
  const mark = visit(url + "last", at - 2, "last");
  assert.deepEqual((await listHistory("", 2, [])).map(r => r.title), ["same", "next"]);
  assert.deepEqual((await listHistory("", 2, [{ ...mark, viewed: at + 1 }])).map(r => r.title), ["last", "same"]);
  calls.length = 0;
  assert.equal((await listHistory("last", 2, []))[0].title, "last");
  assert.deepEqual(calls, [url + "last"]);
});

test("first page is bounded and cancelled requests stop before the next visit batch", async () => {
  for (let i = 0; i < 600; i++) visit(url + i, at - i, "title " + i);
  assert.equal((await listHistory("", 81, [])).length, 81);
  assert.ok(calls.length <= 96);
  calls.length = 0;
  assert.deepEqual(await listHistory("", 81, [], () => calls.length > 0), []);
  assert.equal(calls.length, 16);
});

test("scrolling continues across page boundaries without rereading visits or losing tied rows", async () => {
  const scan = newScan();
  for (let i = 0; i < 270; i++) visit(url + i, at - Math.floor(i / 5), "title " + i);
  visit(url + "old", at - day, "title 0");
  let previous = [];
  for (const limit of [81, 161, 241, 321]) {
    const next = await listHistory("", limit, [], undefined, scan);
    assert.deepEqual(next.slice(0, previous.length), previous);
    assert.equal(next.length, Math.min(limit, 271));
    previous = next;
  }
  assert.equal(calls.length, 271);
  assert.equal(previous.at(-1).at, at - day);
});

test("search pagination can recover skipped matches beyond the first time threshold", async () => {
  const scan = newScan();
  for (let i = 0; i < 520; i++) visit(url + i, at - i, i % 2 ? "匹配" + i : "其他");
  const a = await listHistory("匹配", 81, [], undefined, scan);
  const b = await listHistory("匹配", 161, [], undefined, scan);
  assert.deepEqual(b.slice(0, 81), a);
  assert.equal(b[160].title, "匹配321");
  assert.equal(new Set(calls).size, calls.length);
});

test("rare and missing substrings scan older ranges without rereading the full prefix", async () => {
  for (let i = 0; i < 10000; i++) visit(url + i, at - i, "第" + i + "篇");
  for (const term of ["9999篇", "不存在"]) {
    searches.length = 0;
    const result = await listHistory(term, 81, []);
    assert.deepEqual(result.map(r => r.title), term === "9999篇" ? ["第9999篇"] : []);
    assert.ok(searches.reduce((sum, q) => sum + q.count, 0) < 10100);
  }
  assert.deepEqual(calls, [url + 9999]);
});

test("normal scrolling reads only a small overlap with the preceding page", async () => {
  for (let i = 0; i < 3000; i++) visit(url + i, at - i, "page " + i);
  const scan = newScan();
  for (let i = 1; i <= 30; i++) {
    const rows = await listHistory("", i * 80 + 1, [], undefined, scan);
    assert.equal(rows.at(-1).url, url + i * 80);
  }
  assert.ok(searches.reduce((sum, q) => sum + q.count, 0) <= 3000);
  assert.equal(calls.length, new Set(calls).size);
});

test("a superseded search stops when its outstanding range returns", async () => {
  for (let i = 0; i < 200; i++) visit(url + i, at - i, "page " + i);
  assert.deepEqual(await listHistory("page 199", 81, [], () => searches.length === 2), []);
  assert.equal(searches.length, 2);
  assert.equal(calls.length, 0);
});

test("a boundary millisecond can contain more matches than a whole page", async () => {
  for (let i = 0; i < 650; i++) visit(url + i, at - i / 1000, "title " + i);
  const scan = newScan();
  const first = await listHistory("", 81, [], undefined, scan);
  const all = await listHistory("", 700, [], undefined, scan);
  assert.deepEqual(first, all.slice(0, 81));
  assert.equal(all.length, 650);
  assert.equal(calls.length, 650);
});

test("simultaneous duplicates choose the same URL regardless of batch order", async () => {
  for (const suffix of ["z", "a"]) visit(url + suffix, at, "same");
  assert.equal((await listHistory("", 1, []))[0].url, url + "a");
  const search = chrome.history.search;
  chrome.history.search = async options => (await search(options)).reverse();
  assert.equal((await listHistory("", 1, []))[0].url, url + "a");
});

test("revisits with a newer global timestamp cannot stall paging or hide older URLs", async () => {
  for (let i = 0; i < 600; i++) {
    visit(url + i, at - day - i, "title " + i);
    visit(url + i, at - i, "title " + i);
  }
  const mark = visit(url + "end", at - 2 * day, "old");
  const marks = [{ ...mark, viewed: at + 50 }];
  const scan = newScan();
  const first = await listHistory("", 81, marks, undefined, scan);
  assert.equal(first[0].title, "old");
  const all = await listHistory("", 1300, marks, undefined, scan);
  assert.deepEqual(first, all.slice(0, first.length));
  assert.equal(all.length, 1202);
  assert.equal(calls.length, 601);
});

test("only recent tab observations are held and cross-day switches are distinct", () => {
  let marks = [];
  const first = visit(url, at);
  for (let i = 0; i < 300; i++) marks = updateObservations(marks, { ...first, visitId: String(i) });
  assert.equal(marks.length, 256);
  marks = updateObservations(marks, { ...first, viewed: at });
  marks = updateObservations(marks, { ...first, viewed: at + day });
  marks = updateObservations(marks, { ...first, viewed: at + day + 1 });
  assert.deepEqual(marks.slice(-2).map(m => m.viewed), [at, at + day + 1]);
});
