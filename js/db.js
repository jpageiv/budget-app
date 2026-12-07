// Thin promise wrapper around IndexedDB. All data lives on this device.

const DB_NAME = 'budget-app';
const DB_VERSION = 1;

export const STORES = ['categories', 'transactions', 'income', 'recurring', 'goals'];
const META = 'meta';

let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another tab upgraded the database: let go and reload into the new version.
      db.onversionchange = () => { db.close(); location.reload(); };
      resolve(db);
    };
    req.onerror = () => { dbPromise = null; reject(req.error); };
    req.onblocked = () => console.warn('IndexedDB upgrade blocked by another open tab');
  });
  return dbPromise;
}

const reqP = (r) => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});

const txDone = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
});

export async function getAll(store) {
  const db = await open();
  return reqP(db.transaction(store).objectStore(store).getAll());
}

/**
 * Run several writes atomically. fn receives a map of object stores by name.
 * Example: write(['transactions'], (s) => s.transactions.put(tx))
 */
export async function write(storeNames, fn) {
  const db = await open();
  const tx = db.transaction(storeNames, 'readwrite');
  const stores = Object.fromEntries(storeNames.map((n) => [n, tx.objectStore(n)]));
  fn(stores);
  await txDone(tx);
}

export const put = (store, obj) => write([store], (s) => s[store].put(obj));
export const del = (store, id) => write([store], (s) => s[store].delete(id));

export async function getMeta(key) {
  const db = await open();
  const row = await reqP(db.transaction(META).objectStore(META).get(key));
  return row ? row.value : undefined;
}

export const setMeta = (key, value) => write([META], (s) => s[META].put({ key, value }));

/** Clear everything and, optionally, load a full data set, in one atomic transaction. */
export function replaceAll(data = null, meta = {}) {
  return write([...STORES, META], (s) => {
    for (const name of [...STORES, META]) s[name].clear();
    if (data) {
      for (const name of STORES) for (const row of data[name] || []) s[name].put(row);
    }
    for (const [key, value] of Object.entries(meta)) s[META].put({ key, value });
  });
}
