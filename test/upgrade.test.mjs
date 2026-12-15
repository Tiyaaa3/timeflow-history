import assert from "node:assert/strict";
import test from "node:test";
import "fake-indexeddb/auto";
import { cleanLegacy } from "../dist/database.js";

test("a new installation never creates a history database", async () => {
  globalThis.chrome = { storage: { local: { get: async () => ({}) } } };
  await cleanLegacy();
  assert.deepEqual(await indexedDB.databases(), []);
});

test("legacy rows expire under their prior policy, Chrome removal and clear leave settings intact", async () => {
  const data = { days: 7, pinned: true, historyImport: null };
  globalThis.chrome = { storage: { local: {
    get: async () => ({ ...data }),
    set: async obj => Object.assign(data, obj),
    remove: async keys => { for (const key of [keys].flat()) delete data[key]; },
  } } };
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("timeflow", 2);
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore("entries", { keyPath: "id" });
      for (const key of ["at", "url"]) store.createIndex(key, key);
      for (const id of [0, 1, 2]) store.put({ id, url: "https://example.org/" + id,
        at: Date.now() - (id ? 1 : 10) * 86400000 });
    };
    request.onsuccess = () => resolve(request.result);
  });
  const ids = () => new Promise(resolve => {
    const op = db.transaction("entries").objectStore("entries").getAllKeys();
    op.onsuccess = () => resolve(op.result);
  });
  await cleanLegacy();
  assert.deepEqual(await ids(), [1, 2]);
  assert.deepEqual(data, { pinned: true, days: 7 });
  await cleanLegacy({ urls: ["https://example.org/1"] });
  assert.deepEqual(await ids(), [2]);
  await cleanLegacy({ allHistory: true });
  assert.deepEqual(await ids(), []);
  assert.deepEqual(data, { pinned: true });
  db.close();
});
