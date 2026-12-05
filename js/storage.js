/* IndexedDB storage. The browser is the working database. */
export let memoryOnly = false;
export function markMemoryOnly() { memoryOnly = true; }

const DB_NAME = 'brimstone-lineups', DB_VER = 2;
let dbP = null;
const memMeta = new Map();

function openDB() {
  if (dbP) return dbP;
  dbP = new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no-indexeddb'));
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('lineups')) db.createObjectStore('lineups', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('labels')) db.createObjectStore('labels', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbP;
}
const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

async function dbAll() {
  const db = await openDB();
  return reqP(db.transaction('lineups').objectStore('lineups').getAll());
}
async function dbPut(rec) {
  if (memoryOnly) return;
  const db = await openDB();
  await reqP(db.transaction('lineups', 'readwrite').objectStore('lineups').put(rec));
}
async function dbDel(id) {
  if (memoryOnly) return;
  const db = await openDB();
  await reqP(db.transaction('lineups', 'readwrite').objectStore('lineups').delete(id));
}
async function dbAllLabels() {
  const db = await openDB();
  return reqP(db.transaction('labels').objectStore('labels').getAll());
}
async function dbPutLabel(rec) {
  if (memoryOnly) return;
  const db = await openDB();
  await reqP(db.transaction('labels', 'readwrite').objectStore('labels').put(rec));
}
async function dbDelLabel(id) {
  if (memoryOnly) return;
  const db = await openDB();
  await reqP(db.transaction('labels', 'readwrite').objectStore('labels').delete(id));
}
async function metaGet(k) {
  if (memoryOnly) return memMeta.get(k);
  const db = await openDB();
  return reqP(db.transaction('meta').objectStore('meta').get(k));
}
async function metaSet(k, v) {
  if (memoryOnly) { memMeta.set(k, v); return; }
  const db = await openDB();
  await reqP(db.transaction('meta', 'readwrite').objectStore('meta').put(v, k));
}


export { dbAll, dbPut, dbDel, dbAllLabels, dbPutLabel, dbDelLabel, metaGet, metaSet };
