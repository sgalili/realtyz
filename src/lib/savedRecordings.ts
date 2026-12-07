/** Campaign recordings kept on this device per user+workspace (IndexedDB), so leaving the screen keeps the list. */
export type SavedRecording = { id: string; label: string; file: File; createdAt?: number; durationSeconds?: number };
type Row = { key: string; id: string; label: string; blob: Blob; name: string; type: string; at: number; durationSeconds?: number };
const DB = 'toraff-campaign-recordings';
const STORE = 'recordings';
const LIMIT = 20;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('unavailable')); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { const store = req.result.createObjectStore(STORE, { keyPath: 'id' }); store.createIndex('key', 'key'); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); resolve(req.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}
export async function loadSavedRecordings(key: string): Promise<SavedRecording[]> {
  const rows = await run<Row[]>('readonly', store => store.index('key').getAll(key) as IDBRequest<Row[]>);
  return rows.sort((a, b) => b.at - a.at).slice(0, LIMIT).map(row => ({ id: row.id, label: row.label, createdAt: row.at, ...(row.durationSeconds === undefined ? {} : { durationSeconds: row.durationSeconds }), file: new File([row.blob], row.name, { type: row.type }) }));
}
export async function saveRecording(key: string, rec: SavedRecording) {
  await run('readwrite', store => store.put({ key, id: rec.id, label: rec.label, blob: rec.file, name: rec.file.name, type: rec.file.type, at: rec.createdAt ?? Date.now(), ...(rec.durationSeconds === undefined ? {} : { durationSeconds: rec.durationSeconds }) } satisfies Row));
  const rows = await run<Row[]>('readonly', store => store.index('key').getAll(key) as IDBRequest<Row[]>);
  for (const old of rows.sort((a, b) => b.at - a.at).slice(LIMIT)) await deleteSavedRecording(key, old.id);
}
export async function deleteSavedRecording(_key: string, id: string) {
  await run('readwrite', store => store.delete(id));
}
