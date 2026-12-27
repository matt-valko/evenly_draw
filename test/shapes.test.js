const test = require('node:test'), assert = require('node:assert');
const S = require('../js/shapes.js'), X = require('../js/export.js');
const area = { x: 100, y: 50, w: 400, h: 200 };

test('commands are understood', () => {
  const p = (t, spec, style = {}) => { const r = S.parse(t); assert.ok(r, t); for (const [k, v] of Object.entries(spec)) assert.equal(r.spec[k], v, `${t}: ${k}`); for (const [k, v] of Object.entries(style)) assert.equal(r.style[k], v, `${t}: ${k}`); };
  p('five horizontal lines', { shape: 'hline', count: 5 });
  p('3 red circles in a row', { shape: 'circle', count: 3, arrange: 'row' }, { fill: S.COLORS.red, stroke: 'none' });
  p('make me a 3 by 4 grid of squares', { shape: 'square', rows: 3, cols: 4, count: 12 });
  p('4x2 stars', { shape: 'star', rows: 4, cols: 2 });
  p('two vertical dashed lines', { shape: 'vline', count: 2 }, { dash: true });
  p('a blue outline star', { shape: 'star', count: 1 }, { stroke: S.COLORS.blue, fill: 'none' });
  p('speech bubble', { shape: 'bubble', count: 1 });
  p('thick green line', { shape: 'hline', count: 1 }, { sw: 12, stroke: S.COLORS.green });
  p('some lines', { count: 3 });
  assert.equal(S.parse('hello there'), null);
});
test('everything made stays inside the area', () => {
  for (const shape of ['hline', 'vline', 'diagonal', 'arrow', 'wave', 'table', 'rays', 'rings', 'frame', 'rectangle', 'rounded', 'square', 'circle', 'oval', 'triangle', 'diamond', 'pentagon', 'hexagon', 'octagon', 'star', 'heart', 'bubble'])
    for (const count of [1, 2, 7]) for (const a of [area, { x: 0, y: 0, w: 90, h: 500 }]) {
      const objs = S.make({ shape, count }, a);
      assert.ok(objs.length >= 1, shape);
      const b = S.union(objs);
      assert.ok(b.x >= a.x - 0.6 && b.y >= a.y - 0.6 && b.x + b.w <= a.x + a.w + 0.6 && b.y + b.h <= a.y + a.h + 0.6, `${shape} x${count} ${JSON.stringify(b)}`);
      for (const o of objs) assert.ok(S.outline({ sw: 4, ...o }).flat().every(v => typeof v === 'string' || Number.isFinite(v)), shape);
    }
  assert.equal(S.make({ shape: 'circle', count: 3, arrange: 'row' }, area).length, 3);
});
test('tidy lines up, matches and spaces a wobbly row', () => {
  const r = (cx, cy, w, h, rot) => ({ k: 'rect', cx, cy, w, h, rot, sw: 4 });
  const o = [r(100, 100, 80, 84, 3), r(212, 110, 86, 80, -4), r(300, 96, 78, 82, 2)];
  S.tidy(o);
  assert.ok(o.every(x => x.rot === 0 || Object.is(x.rot, -0)));
  assert.ok(Math.abs(o[0].cy - o[2].cy) < 1e-6 && Math.abs(o[0].w - o[1].w) < 1e-6);
  assert.ok(Math.abs((o[1].cx - o[0].cx) - (o[2].cx - o[1].cx)) < 1e-6);
});
test('opened files are checked', () => {
  assert.throws(() => S.cleanDoc({}));
  const d = S.cleanDoc({ bg: '"><script>', w: 'x', name: 'A', objs: [{ k: 'rect', cx: 1, cy: 1, w: 5, h: 5, rot: 0, stroke: '"/><script>', sw: 4 }, { k: 'nope' }, { k: 'path', pts: [[0, 0]] }, { k: 'text', text: '<b>&', font: 'constructor' }] });
  assert.equal(d.objs.length, 2); assert.ok(!X.svg(d).includes('<script')); assert.ok(X.svg(d).includes('&lt;b&gt;&amp;'));
});
test('PDF cross-reference table points at each object', () => {
  const doc = S.cleanDoc({ w: 400, h: 300, objs: [{ k: 'ellipse', cx: 100, cy: 100, w: 50, h: 50, rot: 20, stroke: '#17212B', fill: '#D92D3A', sw: 3, dash: true }, { k: 'text', text: 'Caf\u00e9 (1)', cx: 200, cy: 200, fs: 30 }] });
  const s = Buffer.from(X.assemble(doc, X.pdfPage(doc))).toString('latin1');
  const at = [...s.matchAll(/^(\d{10}) 00000 n/gm)].map(m => +m[1]);
  at.forEach((a, i) => assert.ok(s.slice(a).startsWith(`${i + 1} 0 obj`)));
});
const F = require('../js/fonts.js'), T = require('../js/templates.js');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const word = (font, t = 'Hi & <you>') => ({ k: 'text', text: t, font, fs: 40, cx: 100, cy: 100 });

test('SVG words become shapes, or stay editable with the font inside', () => {
  const d = S.cleanDoc({ objs: Object.keys(F.data).map(f => word(f)) });
  assert.ok(!X.svg(d).includes('<text') && !X.leftAsText(d));
  const live = X.svg(d, { words: 'live' });
  assert.equal((live.match(/<text/g) || []).length, 6); assert.equal((live.match(/@font-face/g) || []).length, 6); assert.ok(live.includes('Hi &amp; &lt;you&gt;'));
  const other = S.cleanDoc({ objs: [word('modern', '\u041f\u0440\u0438\u0432\u0435\u0442')] });
  assert.ok(X.svg(other).includes('<text') && X.leftAsText(other)); // never drops letters
});
test('pictures survive save and open; unsafe ones are refused', () => {
  S.assets.set('pic123', PNG);
  const pic = { k: 'image', img: 'pic123', cx: 5, cy: 5, w: 10, h: 10 }, d = S.cleanDoc({ objs: [pic] });
  assert.ok(X.svg(d).includes(PNG));
  const back = S.unpack(JSON.parse(JSON.stringify(S.pack(d)))); assert.notEqual(back.objs[0].img, 'pic123'); assert.equal(S.assets.get(back.objs[0].img), PNG); assert.notEqual(back.id, d.id);
  for (const bad of ['javascript:alert(1)', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,AA"onload="x']) assert.equal(S.unpack({ objs: [{ ...pic, img: 'other1' }], assets: { other1: bad } }).objs.length, 0);
});
test('template text shrinks to fit, and grows back', () => {
  const o = S.measure({ ...word('modern', 'Hi'), mw: 200, fs0: 40 }); assert.equal(o.fs, 40);
  o.text = 'A very much longer heading'; S.measure(o); assert.ok(o.fs < 40 && o.w <= 200.01); o.text = 'Hi'; S.measure(o); assert.equal(o.fs, 40);
});
test('recolor changes one color everywhere', () => {
  const d = T.build(0), from = '#FFC94D'; assert.ok(S.colorsIn(d).includes(from)); S.recolor(d, from, '#123456'); assert.ok(!S.colorsIn(d).includes(from) && S.colorsIn(d).includes('#123456'));
});
test('every ready-made template exports with no plain text left', () => {
  T.names.forEach((_, i) => { const d = T.build(i); assert.ok(d.objs.length > 2); assert.ok(!X.svg(d).includes('<text')); assert.ok(!/NaN|undefined/.test(X.svg(d) + X.pdfPage(d))); });
});
test('designs always get a usable id, and keep the one they have', () => {
  const a = S.cleanDoc({ objs: [] }); assert.equal(typeof a.id, 'string'); assert.notEqual(a.id, S.cleanDoc({ objs: [] }).id);
  assert.equal(S.cleanDoc(JSON.parse(JSON.stringify(a))).id, a.id); assert.equal(S.cleanDoc({ objs: [{ k: 'image' }] }).objs.length, 0);
});
test('reshaping moves the chosen point fully, its neighbors not at all', () => {
  const G = require('../js/geometry.js');
  for (const [name, o] of Object.entries({
    line: { k: 'line', cx: 100, cy: 100, w: 200, h: 0, rot: 30 }, rect: { k: 'rect', cx: 100, cy: 100, w: 80, h: 60, rot: 20 }, ellipse: { k: 'ellipse', cx: 90, cy: 90, w: 100, h: 70, rot: 45 },
    heart: { k: 'heart', cx: 90, cy: 90, w: 100, h: 90, rot: 0 }, bubble: { k: 'bubble', cx: 90, cy: 90, w: 100, h: 90, rot: 10 }, wave: { k: 'wave', cx: 90, cy: 90, w: 200, h: 40, rot: 0 }, rounded: { k: 'rect', r: 12, cx: 90, cy: 90, w: 100, h: 90, rot: 0 },
    curve: { ...G.pathObj(Array.from({ length: 40 }, (_, i) => ({ x: i * 5, y: 40 * Math.sin(i / 6) })), false, true), rot: 15 } })) {
    const h = S.handlesFor(o, 6); assert.ok(h.length >= 3 && h.length <= 12, name + h.length);
    for (let j = 0; j < h.length; j++) {
      const b = h.map(i => S.pointOn(o, i)), n = { ...o, ...S.reshape(o, h, j, 17, -9) }, a = h.map(i => S.pointOn(n, i));
      a.forEach((p, i) => { assert.ok(Math.abs(p.x - b[i].x - (i === j ? 17 : 0)) < 0.05 && Math.abs(p.y - b[i].y + (i === j ? 9 : 0)) < 0.05, `${name} handle ${j}, point ${i}`); });
    }
    const same = { ...o, ...S.reshape(o, h, 0, 0, 0) }, u = S.bounds(o), v = S.bounds(same);
    assert.ok(Math.abs(u.w - v.w) < 4 && Math.abs(u.cx - v.cx) < 3 && Math.abs(u.cy - v.cy) < 3, `${name} keeps its place`);
  }
});
test('locks are kept in files', () => { assert.equal(S.cleanDoc({ objs: [{ k: 'rect', lock: true }] }).objs[0].lock, true); });
test('a photo always covers its frame and is never stretched', () => {
  for (const ar of [0.4, 1, 3]) for (const [w, h] of [[100, 50], [50, 100], [80, 80]]) for (const z of [1, 2.5]) for (const f of [0, 0.5, 1]) {
    const o = { k: 'image', w, h, ar, z, fx: f, fy: 1 - f, rot: 0 }, b = S.photoBox(o);
    assert.ok(Math.abs(b.w / b.h - ar) < 1e-9 && b.x <= -w / 2 + 1e-9 && b.y <= -h / 2 + 1e-9 && b.x + b.w >= w / 2 - 1e-9 && b.y + b.h >= h / 2 - 1e-9);
  }
  const o = { k: 'image', w: 100, h: 100, ar: 2, z: 1, rot: 0 }, m = { ...o, ...S.slidePhoto(o, 20, 0) }; assert.ok(Math.abs(S.photoBox(m).x - S.photoBox(o).x - 20) < 1e-9);
  assert.equal(S.slidePhoto(o, 9999, 0).fx, 0); assert.ok(!S.isCropped({ k: 'image', w: 200, h: 100, ar: 2, z: 1 }));
  assert.equal(S.cleanDoc({ objs: [{ k: 'image', img: 'pic123', w: 5, h: 5, mask: '"/><script>' }] }).objs[0].mask, undefined);
});
test('other sizes: words stay on the page, nothing is lost, the original is untouched', () => {
  T.names.forEach((name, i) => { for (const [w, h] of [[1080, 1080], [1080, 1920], [1600, 900], [1500, 500], [300, 900]]) {
    const d = T.build(i), before = JSON.stringify(d), n = S.reflow(d, w, h);
    assert.equal(JSON.stringify(d), before); assert.equal(n.objs.length, d.objs.length); assert.notEqual(n.id, d.id); assert.equal(n.w, w);
    for (const o of n.objs) { assert.ok([o.cx, o.cy, o.w, o.h, o.sw].every(Number.isFinite)); if (o.k === 'text') { const b = S.bounds(o); assert.ok(b.x > -1 && b.y > -1 && b.x + b.w < w + 1 && b.y + b.h < h + 1, `${name} ${w}x${h}: ${o.text}`); } }
  } });
  const photo = S.cleanDoc({ w: 100, h: 100, objs: [{ k: 'image', img: 'pic123', cx: 50, cy: 50, w: 100, h: 100, ar: 1 }] }), p = S.reflow(photo, 300, 100).objs[0];
  assert.deepEqual([p.w, p.h, p.ar], [300, 100, 1]); // a background photo is cropped to fill, not stretched
  assert.equal(S.reflow(S.cleanDoc({ objs: [] }), 200, 300).h, 300);
});
test('effects are checked, recolored and scaled', () => {
  const o = S.cleanDoc({ bg2: '#112233', bgd: 'x"', objs: [{ k: 'rect', cx: 50, cy: 50, w: 40, h: 40, fill: '#D92D3A', op: 0.5, g2: '#FFC91F', gd: 'center', sh: { k: 'soft', c: '#112233', s: 10 } }, { k: 'rect', op: 'x', g2: '"><script>', sh: { k: 'constructor', c: '"' } }] });
  assert.equal(o.bgd, 'down'); assert.deepEqual([o.objs[0].op, o.objs[0].g2, o.objs[0].sh.s], [0.5, '#FFC91F', 10]); assert.ok(!o.objs[1].g2 && !o.objs[1].sh && !o.objs[1].op);
  S.recolor(o, '#112233', '#445566'); assert.equal(o.objs[0].sh.c, '#445566'); assert.equal(o.bg2, '#445566'); assert.ok(S.colorsIn(o).includes('#FFC91F'));
  const n = S.reflow({ ...o, w: 100, h: 100, objs: [o.objs[0]] }, 200, 200).objs[0]; assert.ok(Math.abs(n.sh.s / 10 - n.w / 40) < 1e-9); assert.equal(o.objs[0].sh.s, 10);
});
test('PDF with every effect has a sound object table', () => {
  const sh = k => ({ k, c: '#000000', s: 8 }), base = { cx: 100, cy: 100, w: 60, h: 40, fill: '#D92D3A' };
  const d = S.cleanDoc({ w: 300, h: 300, bg2: '#2447D6', objs: [{ ...base, k: 'rect', op: 0.4, g2: 'clear', sh: sh('crisp') }, { ...base, k: 'ellipse', g2: '#FFC91F', gd: 'center' }, { ...word('modern'), g2: '#FFC91F' }, { ...word('sans'), g2: 'clear' }] });
  const res = { shading: [], state: [], forms: [] }, s = Buffer.from(X.assemble(d, X.pdfPage(d, {}, new Map(), res), [], res)).toString('latin1');
  const at = [...s.matchAll(/^(\d{10}) 00000 n/gm)].map(m => +m[1]); at.forEach((a, i) => assert.ok(s.slice(a).startsWith(`${i + 1} 0 obj`)));
  assert.ok(!/FORM|NaN|undefined/.test(s)); for (const [, n] of s.matchAll(/(\d+) 0 R/g)) assert.ok(+n <= at.length);
});
