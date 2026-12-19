/* İlanRadar — IndexedDB kayıt deposu (eklenti sayfalarında çalışır). */
(function (root) {
  'use strict';
  const DB_NAME = 'ilanradar-v2';
  const STORE = 'records';
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const s = db.createObjectStore(STORE, {keyPath: 'key'});
          s.createIndex('date', 'date');
          s.createIndex('source', 'source');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function tx(mode, fn) {
    return open().then(db => new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const store = t.objectStore(STORE);
      let out;
      Promise.resolve(fn(store, v => { out = v; })).catch(reject);
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('İşlem iptal edildi'));
    }));
  }

  const req2p = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

  const IRDB = {
    put(record) { return tx('readwrite', s => { s.put(record); }); },
    putMany(records) { return tx('readwrite', s => { records.forEach(r => s.put(r)); }); },
    has(key) { return tx('readonly', (s, set) => req2p(s.getKey(key)).then(k => set(k !== undefined))); },
    get(key) { return tx('readonly', (s, set) => req2p(s.get(key)).then(set)); },
    all() { return tx('readonly', (s, set) => req2p(s.getAll()).then(set)); },
    count() { return tx('readonly', (s, set) => req2p(s.count()).then(set)); },
    remove(keys) { return tx('readwrite', s => { keys.forEach(k => s.delete(k)); }); },
    clear() { return tx('readwrite', s => { s.clear(); }); },
  };

  root.IRDB = IRDB;
})(globalThis);
