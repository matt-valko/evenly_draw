const test = require('node:test'), assert = require('node:assert');
const Geo = require('../js/geometry.js');

// Deterministic random numbers so failures repeat.
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

// Trace corner points at a hand-like speed, then add an oscillating tremor.
function draw(vertices, { amp = 6, hz = 6, secs = 3, seed = 1, x = 300, y = 300 } = {}) {
  const r = rng(seed * 7919 + 13), n = Math.round(secs * 90), pts = Geo.resample(vertices, n, false);
  const p1 = r() * 6.28, p2 = r() * 6.28, f1 = hz * (0.9 + r() * 0.2), f2 = hz * (0.9 + r() * 0.2);
  return pts.map((p, i) => {
    const t = i / n * secs;
    return { x: x + p.x + amp * Math.sin(6.283 * f1 * t + p1) + (r() - 0.5), y: y + p.y + amp * Math.sin(6.283 * f2 * t + p2) + (r() - 0.5), t: t * 1000 };
  });
}
const ring = (n, rx, ry = rx, rot = -Math.PI / 2, inner = 1) => Array.from({ length: n + 1 }, (_, i) => {
  const t = rot + i * 2 * Math.PI / n, k = i % 2 ? inner : 1; return { x: rx * k * Math.cos(t), y: ry * k * Math.sin(t) };
});
const P = (...a) => a.map(([x, y]) => ({ x, y }));
const shapes = {
  ellipse: ring(80, 110), rect: P([-140, -90], [140, -90], [140, 90], [-140, 90], [-140, -90]),
  triangle: P([0, -120], [130, 100], [-130, 100], [0, -120]), line: P([-160, 10], [160, -5]),
  p5: ring(5, 130), p6: ring(6, 130), star: ring(10, 150, 150, -Math.PI / 2, 0.42),
  zigzag: P([-200, 80], [-70, -80], [70, 80], [200, -80]),
};
for (const [want, v] of Object.entries(shapes)) {
  for (const [level, amp] of [['mild', 3], ['moderate', 7], ['strong', 12]]) {
    test(`recognises ${want} with ${level} tremor`, () => {
      let ok = 0; const got = [];
      for (let seed = 1; seed <= 30; seed++) {
        const secs = want === 'star' ? 6 : want === 'line' ? 1.8 : 4;
        const res = Geo.recognize(draw(v, { amp, seed, hz: 5 + seed % 4, secs }), { strength: 7 });
        got.push(res.best); if (res.best === want) ok++;
      }
      assert.ok(ok >= 27, `${ok}/30: ${got}`);
    });
  }
}
test('smoothing removes most of the shake and keeps the ends', () => {
  const clean = P([0, 0], [400, 0]), raw = draw(clean, { amp: 8, x: 0, y: 0 });
  const out = Geo.steady(raw, 7), rms = a => Math.sqrt(a.reduce((t, p) => t + p.y * p.y, 0) / a.length);
  assert.ok(rms(out) < rms(raw) * 0.25, `${rms(raw)} -> ${rms(out)}`);
  assert.ok(Math.abs(out[0].x) < 20 && Math.abs(out.at(-1).x - 400) < 20);
});
test('smoothing does not shrink a circle', () => {
  const b = Geo.bbox(Geo.steady(draw(ring(80, 100), { amp: 0, secs: 2 }), 7));
  assert.ok(b.w > 194, String(b.w));
});
test('a wavy line and a semicircle stay curves', () => {
  const wave = Array.from({ length: 80 }, (_, i) => ({ x: i * 6, y: 50 * Math.sin(i / 8) }));
  const half = Array.from({ length: 60 }, (_, i) => ({ x: 120 * Math.cos(i / 59 * Math.PI), y: 120 * Math.sin(i / 59 * Math.PI) }));
  for (const v of [wave, half]) for (let seed = 1; seed < 20; seed++)
    assert.equal(Geo.recognize(draw(v, { amp: 4, seed, secs: 4 }), { strength: 7 }).best, 'smooth');
});
test('nearly level lines and boxes are straightened', () => {
  const line = Geo.recognize(draw(P([0, 0], [300, 14]), { secs: 2 })).options.find(o => o.key === 'line').obj;
  assert.equal(line.rot, 0);
  const box = P([0, 0], [200, 12], [190, 140], [-8, 130], [0, 0]);
  const res = Geo.recognize(draw(box, { secs: 4 }));
  assert.equal(res.best, 'rect'); assert.equal(res.options.find(o => o.key === 'rect').obj.rot % 90, 0);
});
test('a loop that overshoots its start is still a circle', () => {
  const t = Array.from({ length: 90 }, (_, i) => { const a = i / 80 * 6.283; return { x: 110 * Math.cos(a), y: 110 * Math.sin(a) + (i > 80 ? i - 80 : 0) }; });
  assert.equal(Geo.recognize(draw(t, { secs: 4 })).best, 'ellipse');
});
test('measures tremor size and speed', () => {
  const m = Geo.measureTremor(draw(P([0, 0], [500, 0]), { amp: 8, hz: 6, secs: 4 }));
  assert.ok(m.size > 5 && m.size < 11 && m.hz > 4.5 && m.hz < 8, JSON.stringify(m));
});
test('odd input does not crash', () => {
  for (const raw of [[{ x: 1, y: 1, t: 0 }, { x: 1, y: 1, t: 0 }], [{ x: 0, y: 0, t: 0 }, { x: 50, y: 0, t: 1 }], draw(P([0, 0], [2, 1]), { amp: 0 })])
    for (const o of Geo.recognize(raw).options) assert.ok(Number.isFinite(o.obj.cx + o.obj.w + o.obj.rot), o.key);
});
