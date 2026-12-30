// Designs, templates and pictures kept in this browser (IndexedDB).
const Library = (() => {
  let db = null;
  const wait = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  /** Opens the database. Until this succeeds `ready` is false and only files can be saved. */
  async function open() {
    // The app's first name. Changing it would hide everything saved so far.
    const r = indexedDB.open('steady-draw', 1);
    r.onupgradeneeded = () => { for (const s of ['designs', 'templates', 'pictures']) r.result.createObjectStore(s, { keyPath: 'id' }); };
    db = await wait(r);
    db.onversionchange = () => { db.close(); db = null; };
    navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear it
  }
  const store = (name, mode) => { if (!db) throw new Error('This browser is not allowing storage, so only files can be saved.'); return db.transaction(name, mode).objectStore(name); };
  /** Saves one item. name: designs, templates or pictures. */
  async function put(name, value) {
    const s = store(name, 'readwrite'); s.put(value);
    await new Promise((ok, no) => { s.transaction.oncomplete = ok; s.transaction.onabort = s.transaction.onerror = () => no(s.transaction.error || new Error('Not enough space in this browser.')); });
  }
  const all = async name => (await wait(store(name, 'readonly').getAll())).sort((a, b) => b.t - a.t);
  const get = (name, id) => wait(store(name, 'readonly').get(id));
  const del = (name, id) => wait(store(name, 'readwrite').delete(id));

  /** Loads the pictures a design needs into Shapes.assets. */
  async function loadPictures(doc) {
    for (const id of Shapes.picturesIn(doc)) if (!Shapes.assets.has(id)) { const p = await get('pictures', id); if (p) Shapes.assets.set(id, p.src); }
  }
  /** Drops pictures that nothing has used for a week. */
  async function clean(current) { // drop pictures nothing has used for a week
    const used = new Set([current, ...(await all('designs')).map(d => d.doc), ...(await all('templates')).map(d => d.doc)].flatMap(Shapes.picturesIn));
    for (const p of await all('pictures')) if (!used.has(p.id) && Date.now() - p.t > 7 * 864e5) await del('pictures', p.id);
  }
  /** One file with every design, template and picture. Built in pieces so that it can be large. */
  async function backup(extra) {
    const parts = [`{"app":"evenly-drawn-backup","v":1,"made":${Date.now()},"extra":${JSON.stringify(extra)}`], count = {};
    for (const kind of ['designs', 'templates']) { const list = await all(kind); count[kind] = list.length; parts.push(`,"${kind}":${JSON.stringify(list)}`); }
    parts.push(',"pictures":{');
    (await all('pictures')).forEach((p, i) => parts.push(`${i ? ',' : ''}${JSON.stringify(p.id)}:${JSON.stringify(p.src)}`));
    parts.push('}}'); return { blob: new Blob(parts, { type: 'application/json' }), count };
  }
  /** Adds what is missing from a backup. Nothing already here is changed: a differing design comes in beside it. */
  async function restore(data) {
    const got = { designs: 0, templates: 0, same: 0, bad: 0 }, have = new Set((await all('pictures')).map(p => p.id)), src = data.pictures && typeof data.pictures === 'object' ? data.pictures : {};
    for (const [id, v] of Object.entries(src)) if (Shapes.isId(id) && !have.has(id) && typeof v === 'string' && Shapes.SAFE_PICTURE.test(v)) { await put('pictures', { id, t: Date.now(), src: v }); have.add(id); }
    for (const kind of ['designs', 'templates']) {
      const here = (await all(kind)).map(d => ({ id: d.id, look: look(d.doc) }));
      for (const item of Array.isArray(data[kind]) ? data[kind] : []) {
        let d; try { d = Shapes.cleanDoc(item.doc); } catch { got.bad++; continue; }
        const old = here.find(h => h.id === d.id);
        if (here.some(h => h.look === look(d))) { got.same++; continue; }
        if (old) { d.id = Shapes.newId(); d.name = (d.name + ' (from backup)').slice(0, 80); }
        await put(kind, { id: d.id, t: Number.isFinite(item.t) ? item.t : Date.now(), doc: d }); here.push({ id: d.id, look: look(d) }); got[kind]++;
      }
    }
    return got;
  }
  /** What a design contains, apart from its id, so restoring twice adds nothing. */
  function look(doc) { const { id, name, next, ...rest } = Shapes.cleanDoc(doc); return JSON.stringify([name.replace(/ \(from backup\)$/, ''), rest]); }
  return { backup, restore, open, put, all, get, del, loadPictures, clean, get ready() { return !!db; } };
})();
