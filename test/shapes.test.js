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
