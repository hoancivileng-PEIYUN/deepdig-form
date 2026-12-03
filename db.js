'use strict';
const DB = (() => {
  let dbp;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('deepdig', 2);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('insp')) db.createObjectStore('insp', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('photos')) {
          const ps = db.createObjectStore('photos', { keyPath: 'id' });
          ps.createIndex('insp', 'inspId');
        }
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'id' });
      };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode); const s = t.objectStore(store);
      let out; Promise.resolve(fn(s)).then(v => out = v);
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  }
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return {
    put: (store, v) => tx(store, 'readwrite', s => req(s.put(v))),
    get: (store, k) => tx(store, 'readonly', s => req(s.get(k))),
    del: (store, k) => tx(store, 'readwrite', s => req(s.delete(k))),
    all: (store) => tx(store, 'readonly', s => req(s.getAll())),
    photosOf: (inspId) => tx('photos', 'readonly', s => req(s.index('insp').getAll(inspId))),
  };
})();

async function getSettings() {
  const s = await DB.get('settings', 'me');
  return s || { id: 'me', inspName: localStorage.inspName || '', sigInsp: null };
}
async function saveSettings(s) {
  s.id = 'me'; s.updated = Date.now();
  await DB.put('settings', s);
  if (s.inspName) localStorage.inspName = s.inspName;
  else delete localStorage.inspName;
}
