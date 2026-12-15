import test from "node:test";
import assert from "node:assert/strict";
import { closedRows } from "../dist/closed.js";

const tabs = [
  { sessionId: "one", title: "论文 · 算法", url: "https://example.org/first" },
  { sessionId: "two", title: "论文 · 大模型", url: "https://example.org/second" },
];
const closed = [
  { lastModified: 100, window: { sessionId: "win", tabs } },
  { lastModified: 95, tab: { sessionId: "solo", title: "第三页", url: "https://example.org/third" } },
];

test("closed windows stay grouped and use independent tab restore IDs", () => {
  const rows = closedRows(closed, "");
  assert.deepEqual(rows.map(r => r.id), ["win", "solo"]);
  assert.equal(rows[0].at, 100000);
  assert.equal(rows[0].total, 2);
  assert.deepEqual(rows[0].tabs.map(t => t.id), ["one", "two"]);
  assert.equal(rows[1].at, 95000);
});

test("search matches titles and URL fragments inside windows without changing the restore target", () => {
  for (const query of [" 大模 ", "ECON"]) {
    const matches = closedRows(closed, query);
    assert.equal(matches.length, 1);
    assert.equal(matches[0].id, "win");
    assert.equal(matches[0].total, 2);
    assert.deepEqual(matches[0].tabs.map(t => t.id), ["two"]);
  }
  assert.equal(closedRows(closed, "论文")[0].tabs.length, 2);
  assert.equal(closedRows(closed, "窗口")[0].tabs.length, 2);
  assert.deepEqual(closedRows(closed, "third").map(r => r.id), ["solo"]);
  assert.deepEqual(closedRows(closed, "missing"), []);
});

test("private sessions and missing IDs cannot become restore targets", () => {
  const unavailable = [{ title: "未知" }, { ...tabs[0], incognito: true }];
  const sessions = [
    { window: { ...closed[0].window, incognito: true } },
    { window: { tabs } },
    { window: { sessionId: "window-only", tabs: unavailable }, lastModified: 1 },
    ...unavailable.map(tab => ({ tab })),
  ];
  const rows = closedRows(sessions, "");
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].tabs, []);
  assert.equal(rows[0].id, "window-only");
  assert.deepEqual(closedRows(sessions, "未知"), []);
});
