// Designs, templates and pictures kept in this browser (IndexedDB).
const Library = (() => {
  let db = null;
  const wait = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  async function open() {
    const r = indexedDB.open('steady-draw', 1);
    r.onupgradeneeded = () => { for (const s of ['designs', 'templates', 'pictures']) r.result.createObjectStore(s, { keyPath: 'id' }); };
    db = await wait(r);
    db.onversionchange = () => { db.close(); db = null; };
    navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear it
  }
  const store = (name, mode) => { if (!db) throw new Error('This browser is not allowing storage, so only files can be saved.'); return db.transaction(name, mode).objectStore(name); };
  async function put(name, value) {
    const s = store(name, 'readwrite'); s.put(value);
    await new Promise((ok, no) => { s.transaction.oncomplete = ok; s.transaction.onabort = s.transaction.onerror = () => no(s.transaction.error || new Error('Not enough space in this browser.')); });
  }
  const all = async name => (await wait(store(name, 'readonly').getAll())).sort((a, b) => b.t - a.t);
  const get = (name, id) => wait(store(name, 'readonly').get(id));
  const del = (name, id) => wait(store(name, 'readwrite').delete(id));

  async function loadPictures(doc) {
    for (const id of Shapes.picturesIn(doc)) if (!Shapes.assets.has(id)) { const p = await get('pictures', id); if (p) Shapes.assets.set(id, p.src); }
  }
  async function clean(current) { // drop pictures nothing has used for a week
    const used = new Set([current, ...(await all('designs')).map(d => d.doc), ...(await all('templates')).map(d => d.doc)].flatMap(Shapes.picturesIn));
    for (const p of await all('pictures')) if (!used.has(p.id) && Date.now() - p.t > 7 * 864e5) await del('pictures', p.id);
  }
  return { open, put, all, get, del, loadPictures, clean, get ready() { return !!db; } };
})();
