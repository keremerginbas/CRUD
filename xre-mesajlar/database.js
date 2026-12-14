/* Local conversation archive. Nothing leaves this browser. */
(function (root) {
  'use strict';
  const DB_NAME = 'xre-mesajlar-v1';
  let connection;
  function open() {
    if (connection) return connection;
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('conversations', {keyPath: 'id'});
        store.createIndex('cardKey', 'cardKey');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => { connection = null; reject(request.error); };
    });
    return connection;
  }
  const result = request => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const store = async mode => (await open()).transaction('conversations', mode).objectStore('conversations');
  const messageKey = m => [m.date, m.direction, m.text].join('|');

  async function getAll() { return result((await store('readonly')).getAll()); }
  async function byCardKey(cardKey) { const all = await result((await store('readonly')).index('cardKey').getAll(cardKey)); return all.sort((a, b) => String(b.lastDate).localeCompare(String(a.lastDate)))[0] || null; }
  // Messages are merged, never replaced: a partial re-read cannot lose older ones.
  async function upsert(conversation) {
    if (!conversation?.id) throw Error('Konuşma kimliği yok.');
    const objects = await store('readwrite');
    const old = await result(objects.get(conversation.id));
    const merged = new Map((old?.messages || []).map(m => [messageKey(m), m]));
    for (const m of conversation.messages || []) merged.set(messageKey(m), m);
    const messages = [...merged.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const next = {...old, ...conversation, messages, phone: conversation.phone || old?.phone || '', phoneText: conversation.phoneText || old?.phoneText || '',
      firstSavedAt: old?.firstSavedAt || new Date().toISOString(), updatedAt: new Date().toISOString()};
    await result(objects.put(next));
    return next;
  }
  async function clear() { return result((await store('readwrite')).clear()); }
  root.MesajDB = {getAll, byCardKey, upsert, clear};
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MesajDB;
})(typeof globalThis === 'undefined' ? self : globalThis);
