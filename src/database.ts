import { cutoff } from "./model.js";

// 0.5 and earlier stored full records. Let them expire under the user's
// original policy, without opening a database on fresh installations.
export async function cleanLegacy(change?: { allHistory: boolean; urls?: string[] }) {
  const { days, historyImport } = await chrome.storage.local.get(["days", "historyImport"]);
  if (days === undefined && historyImport === undefined) return;
  const info = (await indexedDB.databases()).find(item => item.name === "timeflow");
  if (info) {
    const remaining = await new Promise<number>((resolve, reject) => {
      const request = indexedDB.open("timeflow");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("entries", "readwrite");
        const store = tx.objectStore("entries");
        tx.onabort = () => { db.close(); reject(tx.error); };
        let count = 0;
        tx.oncomplete = () => { db.close(); resolve(count); };
        if (change?.allHistory) store.clear();
        else {
          const range = IDBKeyRange.upperBound(cutoff(days === 7 || days === 90 ? days : 30), true);
          const expired = store.index("at").openKeyCursor(range);
          expired.onsuccess = () => {
            const cursor = expired.result;
            if (cursor) { store.delete(cursor.primaryKey); cursor.continue(); }
          };
          for (const url of change?.urls ?? []) {
            const matches = store.index("url").getAllKeys(url);
            matches.onsuccess = () => { for (const key of matches.result) store.delete(key); };
          }
        }
        // Count on a later startup if cursor deletes are still queued.
        const check = store.count();
        check.onsuccess = () => { count = check.result; };
      };
    });
    if (remaining) {
      await chrome.storage.local.set({ days: days ?? 30 });
      await chrome.storage.local.remove("historyImport");
      return;
    }
  }
  await chrome.storage.local.remove(["days", "historyImport"]);
}
