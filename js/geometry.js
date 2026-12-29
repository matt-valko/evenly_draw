// Tremor filtering and shape recognition. No DOM access, so it can be tested in Node.
//
// A stroke goes through: steady (in time) -> polish (along its length) -> recognize.

/** @typedef {{x: number, y: number, c?: 1}} Point c marks a sharp corner */
const Geo = (() => {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const deg = r => r * 180 / Math.PI, rad = d => d * Math.PI / 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /**
   * The box around some points.
   * @param {Point[]} pts
   * @returns {{x, y, w, h, cx, cy}}
   */
  function bbox(pts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
  /** Distance along the line to each point, and in total. */
  function arcLengths(pts, closed) {
    const s = [0];
    for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + dist(pts[i - 1], pts[i]));
    return { s, total: s[s.length - 1] + (closed ? dist(pts[pts.length - 1], pts[0]) : 0) };
  }
  /** The same line as n evenly spaced points. */
  function resample(pts, n, closed) {
    const src = closed ? [...pts, pts[0]] : pts;
    const { s, total } = arcLengths(src);
    if (!total) return Array.from({ length: n }, () => ({ x: pts[0].x, y: pts[0].y }));
    const out = [], step = total / (closed ? n : n - 1);
    for (let i = 0, j = 1; i < n; i++) {
      const d = Math.min(i * step, total);
      while (j < src.length - 1 && s[j] < d) j++;
      const f = (d - s[j - 1]) / ((s[j] - s[j - 1]) || 1), a = src[j - 1], b = src[j];
      out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    }
    return out;
  }

  /**
   * The smoother behind everything: a Gaussian-weighted local quadratic regression of
   * x and y against `u` (time or distance). Unlike a running average it adds no lag,
   * keeps the ends of the stroke in place and does not shrink curves, while still
   * removing fast shake.
   * @param {Point[]} pts
   * @param {number[]} u time or distance of each point, rising
   * @param {number} sigma width of the window, in the units of `u`
   * @param {number} [period] length of the whole loop, for closed shapes
   */
  function localFit(pts, u, sigma, period) {
    const n = pts.length;
    if (n < 4 || sigma <= 0) return pts.map(p => ({ x: p.x, y: p.y }));
    const R = Math.min(3 * sigma, period ? period / 2 : Infinity);
    let lo = 0;
    return pts.map((p0, i) => {
      let a0 = 0, a1 = 0, a2 = 0, a3 = 0, a4 = 0, x0 = 0, x1 = 0, x2 = 0, y0 = 0, y1 = 0, y2 = 0;
      const add = (q, d) => {
        d /= sigma;
        const w = Math.exp(-d * d / 2), wd = w * d, wdd = wd * d, qx = q.x - p0.x, qy = q.y - p0.y;
        a0 += w; a1 += wd; a2 += wdd; a3 += wdd * d; a4 += wdd * d * d;
        x0 += w * qx; x1 += wd * qx; x2 += wdd * qx; y0 += w * qy; y1 += wd * qy; y2 += wdd * qy;
      };
      if (period) {
        for (let j = 0; j < n; j++) {
          let d = u[j] - u[i];
          if (d > period / 2) d -= period; else if (d < -period / 2) d += period;
          if (Math.abs(d) <= R) add(pts[j], d);
        }
      } else {
        while (u[i] - u[lo] > R) lo++;
        for (let j = lo; j < n && u[j] - u[i] <= R; j++) add(pts[j], u[j] - u[i]);
      }
      const e = 1e-3 * a0; a2 += e; a4 += e; // tiny ridge keeps sparse data stable
      const c0 = a2 * a4 - a3 * a3, c1 = a2 * a3 - a1 * a4, c2 = a1 * a3 - a2 * a2;
      const det = a0 * c0 + a1 * c1 + a2 * c2;
      if (Math.abs(det) < 1e-12) return { x: p0.x, y: p0.y };
      return { x: p0.x + (c0 * x0 + c1 * x1 + c2 * x2) / det, y: p0.y + (c0 * y0 + c1 * y1 + c2 * y2) / det };
    });
  }

  /**
   * First pass, in time. Tremor is a 4-12 Hz oscillation, so it is filtered by when each
   * point was drawn rather than where.
   * @param {{x, y, t}[]} raw t in milliseconds
   * @param {number} strength 0-10
   */
  function steady(raw, strength) {
    const pts = [];
    for (const p of raw) if (!pts.length || p.t - pts[pts.length - 1].t >= 5) pts.push(p);
    const last = raw[raw.length - 1];
    if (pts[pts.length - 1] !== last) pts.length > 1 ? pts[pts.length - 1] = last : pts.push(last);
    return localFit(pts, pts.map(p => p.t), strength * 18);
  }

  /** Indexes of deliberate sharp corners (62 degrees or more). `span` is how many points to look ahead and back. */
  function corners(pts, closed, span) {
    const n = pts.length, ang = [];
    for (let i = 0; i < n; i++) {
      if (!closed && (i < span || i >= n - span)) { ang.push(0); continue; }
      const a = pts[(i - span + n) % n], b = pts[i], c = pts[(i + span) % n];
      const d = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
      ang.push(Math.abs(Math.atan2(Math.sin(d), Math.cos(d))));
    }
    const out = [];
    for (let i = 0; i < n; i++) {
      if (ang[i] < rad(62)) continue;
      let top = true;
      for (let k = -span; k <= span && top; k++) {
        const j = closed ? (i + k + n) % n : i + k;
        if (j >= 0 && j < n && (ang[j] > ang[i] || (ang[j] === ang[i] && j < i))) top = false;
      }
      if (top) out.push(i);
    }
    return out;
  }

  /**
   * Second pass, along the length of the line. Deliberate sharp corners are kept.
   * Returned points carry c:1 where the drawn curve should stay sharp.
   * @param {number} strength 0-10
   * @param {number} [zoom] page zoom while drawing; shake is smaller on the page when zoomed in
   */
  function polish(pts, closed, strength, zoom = 1) {
    const len = arcLengths(pts, closed).total;
    if (len < 1 || strength <= 0) return pts;
    const n = 160, p = resample(pts, n, closed), step = len / n;
    const sigma = Math.min(strength * 2.2 / zoom, len * 0.005 * strength);
    const every = Math.max(1, Math.round(sigma * 0.9 / step));
    const cs = corners(p, closed, 9);
    const run = (seg, keepLast) => {
      const f = localFit(seg, seg.map((_, i) => i * step), sigma), out = [];
      f[0] = seg[0]; f[f.length - 1] = seg[seg.length - 1];
      for (let i = 0; i < f.length - 1; i += every) if (!i || f.length - 1 - i > every / 2) out.push(f[i]);
      if (keepLast) out.push(f[f.length - 1]);
      return out;
    };
    if (closed && !cs.length) {
      return localFit(p, p.map((_, i) => i * step), sigma, len).filter((_, i) => i % every === 0 && n - i > every / 2);
    }
    if (!closed) {
      if (!cs.length) { // let the filtered ends stand, so a flick at the end is calmed too
        const f = localFit(p, p.map((_, i) => i * step), sigma);
        return f.filter((_, i) => i === n - 1 || (i % every === 0 && n - 1 - i > every / 2));
      }
      const out = [], stops = [0, ...cs, n - 1];
      for (let i = 0; i + 1 < stops.length; i++) {
        const seg = run(p.slice(stops[i], stops[i + 1] + 1), i + 2 === stops.length);
        if (i) seg[0] = { ...seg[0], c: 1 };
        out.push(...seg);
      }
      return out;
    }
    const q = [...p.slice(cs[0]), ...p.slice(0, cs[0] + 1)], stops = [...cs.map(c => c - cs[0]), n], out = [];
    for (let i = 0; i + 1 < stops.length; i++) {
      const seg = run(q.slice(stops[i], stops[i + 1] + 1), false);
      seg[0] = { ...seg[0], c: 1 };
      out.push(...seg);
    }
    return out;
  }

  /* ---------- recognition ---------- */
  /** Best straight line through some points (total least squares). */
  function fitLine(pts) { // total least squares
    let mx = 0, my = 0;
    for (const p of pts) { mx += p.x; my += p.y; }
    mx /= pts.length; my /= pts.length;
    let xx = 0, xy = 0, yy = 0;
    for (const p of pts) { const a = p.x - mx, b = p.y - my; xx += a * a; xy += a * b; yy += b * b; }
    const th = Math.atan2(2 * xy, xx - yy) / 2;
    return { x: mx, y: my, dx: Math.cos(th), dy: Math.sin(th) };
  }
  function meet(a, b) {
    const d = a.dx * b.dy - a.dy * b.dx;
    if (Math.abs(d) < 0.12) return null;
    const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / d;
    return { x: a.x + a.dx * t, y: a.y + a.dy * t };
  }
  function segDist(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
  }
  function polyError(pts, vs, closed) {
    let sum = 0;
    for (const p of pts) {
      let m = Infinity;
      for (let i = 0; i < vs.length - (closed ? 0 : 1); i++) m = Math.min(m, segDist(p, vs[i], vs[(i + 1) % vs.length]));
      sum += m * m;
    }
    return Math.sqrt(sum / pts.length);
  }
  /** Drops the least important vertex until n remain, and reports the vertex indexes for each wanted n. */
  function reduce(pts, closed, want) {
    const idx = pts.map((_, i) => i), out = {}, min = Math.min(...want);
    while (idx.length >= min) {
      if (want.includes(idx.length)) out[idx.length] = idx.slice();
      let best = -1, area = Infinity;
      for (let i = closed ? 0 : 1; i < idx.length - (closed ? 0 : 1); i++) {
        const a = pts[idx[(i - 1 + idx.length) % idx.length]], b = pts[idx[i]], c = pts[idx[(i + 1) % idx.length]];
        const A = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));
        if (A < area) { area = A; best = i; }
      }
      if (best < 0) break;
      idx.splice(best, 1);
    }
    return out;
  }
  /** Replaces rough vertices with the crossing points of straight lines fitted to each side. */
  function sharpen(pts, idx, closed, size) {
    const n = pts.length, m = idx.length, lines = [];
    for (let i = 0; i < m - (closed ? 0 : 1); i++) {
      const a = idx[i], len = (idx[(i + 1) % m] - a + n) % n, cut = Math.floor(len * 0.18), side = [];
      for (let k = cut; k <= len - cut; k++) side.push(pts[(a + k) % n]);
      lines.push(side.length > 2 ? fitLine(side) : null);
    }
    return idx.map((v, i) => {
      const p = pts[v];
      if (!closed && (i === 0 || i === m - 1)) return p;
      const a = lines[(i - 1 + lines.length) % lines.length], b = lines[i], q = a && b && meet(a, b);
      return q && dist(p, q) < size * 0.22 ? q : p;
    });
  }
  function polyMoments(pts) {
    let A = 0, cx = 0, cy = 0, n = pts.length;
    const o = pts[0];
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n], c = (p.x - o.x) * (q.y - o.y) - (q.x - o.x) * (p.y - o.y);
      A += c; cx += (p.x + q.x - 2 * o.x) * c; cy += (p.y + q.y - 2 * o.y) * c;
    }
    if (Math.abs(A) < 1e-6) return null;
    cx = o.x + cx / (3 * A); cy = o.y + cy / (3 * A);
    let xx = 0, yy = 0, xy = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n], ax = p.x - cx, ay = p.y - cy, bx = q.x - cx, by = q.y - cy, c = ax * by - bx * ay;
      xx += (ax * ax + ax * bx + bx * bx) * c; yy += (ay * ay + ay * by + by * by) * c;
      xy += (ax * by + 2 * ax * ay + 2 * bx * by + bx * ay) * c / 2;
    }
    A /= 2;
    return { A: Math.abs(A), cx, cy, xx: xx / 12 / A, yy: yy / 12 / A, xy: xy / 12 / A };
  }
  /** The ellipse with the same area and spread as an outline, and how badly it fits (0 is perfect). */
  function fitEllipse(pts, size) {
    const m = polyMoments(pts);
    if (!m) return null;
    const th = Math.atan2(2 * m.xy, m.xx - m.yy) / 2, mid = (m.xx + m.yy) / 2, d = Math.hypot((m.xx - m.yy) / 2, m.xy);
    const a = 2 * Math.sqrt(Math.max(mid + d, 1e-6)), b = 2 * Math.sqrt(Math.max(mid - d, 1e-6));
    let sum = 0;
    for (const p of pts) {
      const x = p.x - m.cx, y = p.y - m.cy, u = x * Math.cos(th) + y * Math.sin(th), v = -x * Math.sin(th) + y * Math.cos(th);
      const r = Math.hypot(u, v), k = Math.hypot(u / a, v / b) || 1;
      sum += (r - r / k) ** 2;
    }
    let w = 2 * a, h = 2 * b, rot = deg(th);
    if (h / w > 0.84) { w = h = Math.sqrt(w * h); rot = 0; }
    else {
      const near = Math.round(rot / 90) * 90;
      if (Math.abs(rot - near) < 14) { if (near % 180) [w, h] = [h, w]; rot = 0; }
    }
    return { err: Math.sqrt(sum / pts.length) / size, obj: { k: 'ellipse', cx: m.cx, cy: m.cy, w, h, rot } };
  }
  const snapAngle = (d, step, tol) => { const s = Math.round(d / step) * step; return Math.abs(d - s) <= tol ? s : d; };

  function rectFrom(vs) { // 4 vertices -> best rectangle
    let sx = 0, sy = 0;
    for (let i = 0; i < 4; i++) { // length-weighted average direction, modulo 90 degrees
      const a = vs[i], b = vs[(i + 1) % 4], th = 4 * Math.atan2(b.y - a.y, b.x - a.x), l = dist(a, b);
      sx += l * Math.cos(th); sy += l * Math.sin(th);
    }
    const rot = snapAngle(deg(Math.atan2(sy, sx) / 4), 90, 13), c = Math.cos(rad(rot)), s = Math.sin(rad(rot));
    const cx = vs.reduce((t, p) => t + p.x, 0) / 4, cy = vs.reduce((t, p) => t + p.y, 0) / 4;
    let w = 0, h = 0;
    for (const p of vs) { w += Math.abs((p.x - cx) * c + (p.y - cy) * s) / 2; h += Math.abs(-(p.x - cx) * s + (p.y - cy) * c) / 2; }
    if (Math.min(w, h) / Math.max(w, h) > 0.88) w = h = (w + h) / 2;
    return { k: 'rect', cx, cy, w, h, rot };
  }
  function angles(vs) {
    return vs.map((b, i) => {
      const a = vs[(i - 1 + vs.length) % vs.length], c = vs[(i + 1) % vs.length];
      const t = Math.abs(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x));
      return deg(Math.min(t, 2 * Math.PI - t));
    });
  }
  /** Turns the whole polygon slightly if one side is nearly level or upright. */
  function levelPoly(vs) {
    let best = null;
    vs.forEach((a, i) => {
      const b = vs[(i + 1) % vs.length], d = deg(Math.atan2(b.y - a.y, b.x - a.x)), s = Math.round(d / 90) * 90;
      if (Math.abs(s - d) < 11 && (!best || dist(a, b) > best.l)) best = { l: dist(a, b), turn: rad(s - d) };
    });
    if (!best) return vs;
    const c = bbox(vs), co = Math.cos(best.turn), si = Math.sin(best.turn);
    return vs.map(p => ({ x: c.cx + (p.x - c.cx) * co - (p.y - c.cy) * si, y: c.cy + (p.x - c.cx) * si + (p.y - c.cy) * co }));
  }
  function regular(vs, star) { // even out a hand-drawn regular polygon or star
    const n = vs.length, cx = vs.reduce((t, p) => t + p.x, 0) / n, cy = vs.reduce((t, p) => t + p.y, 0) / n;
    const r = vs.map(p => Math.hypot(p.x - cx, p.y - cy)), dir = Math.sign((vs[0].x - cx) * (vs[1].y - cy) - (vs[1].x - cx) * (vs[0].y - cy)) || 1;
    const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    const outer = star ? (avg(r.filter((_, i) => i % 2 === 0)) > avg(r.filter((_, i) => i % 2)) ? 0 : 1) : 0;
    const R = star ? avg(r.filter((_, i) => i % 2 === outer)) : avg(r), q = star ? avg(r.filter((_, i) => i % 2 !== outer)) : R;
    if (star && q / R > 0.78) return null;
    if (r.some((v, i) => Math.abs(v - (star && i % 2 !== outer ? q : R)) > R * (star ? 0.32 : 0.2))) return null;
    let s = 0, c = 0;
    vs.forEach((p, i) => { const t = Math.atan2(p.y - cy, p.x - cx) - dir * i * 2 * Math.PI / n; s += Math.sin(t); c += Math.cos(t); });
    if (Math.hypot(s, c) / n < 0.94) return null; // corners not evenly spread
    let start = Math.atan2(s, c) + dir * outer * 2 * Math.PI / n;
    const step = star ? 4 * Math.PI / n : 2 * Math.PI / n, up = -Math.PI / 2;
    const off = start - up - Math.round((start - up) / step) * step; // rotation away from "pointing up"
    if (Math.abs(off) < rad(15)) start -= off;
    return vs.map((_, i) => {
      const t = start + dir * i * 2 * Math.PI / n, l = i % 2 ? q : R;
      return { x: cx + l * Math.cos(t), y: cy + l * Math.sin(t) };
    });
  }

  /**
   * Points to an editable object. Points are stored relative to the object's own box,
   * from -0.5 to 0.5, so moving and resizing never touch them.
   */
  function pathObj(pts, closed, smooth) {
    const b = bbox(pts), w = Math.max(b.w, 0.5), h = Math.max(b.h, 0.5), r = v => Math.round(v * 1e5) / 1e5;
    return { k: 'path', cx: b.cx, cy: b.cy, w, h, rot: 0, closed, smooth,
      pts: pts.map(p => [r((p.x - b.cx) / w), r((p.y - b.cy) / h), p.c ? 1 : 0]) };
  }
  /** A line or arrow object between two points. */
  function lineObj(a, b, k = 'line') {
    return { k, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, w: dist(a, b), h: 0, rot: deg(Math.atan2(b.y - a.y, b.x - a.x)) };
  }
  function bestLine(pts) {
    const f = fitLine(pts), n = pts.length, at = p => { const t = (p.x - f.x) * f.dx + (p.y - f.y) * f.dy; return { x: f.x + f.dx * t, y: f.y + f.dy * t }; };
    const o = lineObj(at(pts[0]), at(pts[n - 1]));
    o.rot = snapAngle(o.rot, 45, 7);
    return o;
  }

  /** Cuts off the little tails left when the end of a loop overshoots its start. */
  function closeLoop(pts) {
    const n = pts.length, k = Math.floor(n * 0.14);
    let best = Infinity, a = 0, b = n - 1;
    for (let i = 0; i <= k; i++) for (let j = n - 1; j >= n - 1 - k; j--) {
      const d = dist(pts[i], pts[j]) * (1 + 0.6 * (i + n - 1 - j) / k) + 1e-3 * (i + n - 1 - j);
      if (d < best) { best = d; a = i; b = j; }
    }
    return { pts: pts.slice(a, b + 1), gap: dist(pts[a], pts[b]) };
  }

  /**
   * Reads a rough stroke. Every reading is offered, so the person can overrule the guess
   * with one press.
   * @param {{x, y, t}[]} raw the stroke exactly as drawn
   * @param {{strength?: number, eager?: number, zoom?: number}} [opts]
   *   strength 0-10; eager 0.5-1.6, higher turns more strokes into clean shapes
   * @returns {{best: string, options: {key: string, label: string, obj: object}[]}}
   */
  function recognize(raw, opts = {}) {
    const strength = opts.strength ?? 6, eager = opts.eager ?? 1, zoom = opts.zoom || 1;
    const calm = steady(raw, strength), pts = resample(calm, 100, false), L = arcLengths(calm).total, box = bbox(pts);
    const options = [], add = (key, label, obj) => options.push({ key, label, obj });
    const chord = dist(pts[0], pts[pts.length - 1]), loop = closeLoop(pts);
    const closed = loop.gap < L * 0.13 && Math.min(box.w, box.h) > L * 0.04;
    let best = 'smooth';

    if (closed) {
      const c = resample(loop.pts, 96, true), b = bbox(c), size = Math.sqrt(Math.max(b.w, 1) * Math.max(b.h, 1));
      const idx = reduce(c, true, [3, 4, 5, 6, 10]), poly = {};
      for (const n of [3, 4, 5, 6, 10]) { const v = sharpen(c, idx[n], true, size); poly[n] = { v, err: polyError(c, v, true) / size }; }
      const scores = [];
      const ell = fitEllipse(c, size);
      if (ell) { add('ellipse', ell.obj.w === ell.obj.h ? 'Circle' : 'Oval', ell.obj); scores.push(['ellipse', ell.err]); }
      const isRect = angles(poly[4].v).every(a => Math.abs(a - 90) < 24);
      const rect = isRect ? rectFrom(poly[4].v) : { k: 'rect', cx: b.cx, cy: b.cy, w: b.w, h: b.h, rot: 0 };
      add('rect', rect.w === rect.h ? 'Square' : 'Rectangle', rect);
      if (isRect) scores.push(['rect', poly[4].err]);
      else { add('quad', 'Four sides', pathObj(levelPoly(poly[4].v), true, false)); scores.push(['quad', poly[4].err + 0.004]); }
      add('triangle', 'Triangle', pathObj(levelPoly(poly[3].v), true, false)); scores.push(['triangle', poly[3].err]);
      const star = regular(poly[10].v, true);
      for (const [n, name] of [[5, 'Pentagon'], [6, 'Hexagon']]) {
        const reg = regular(poly[n].v);
        if (reg) { add('p' + n, name, pathObj(reg, true, false)); scores.push(['p' + n, poly[n].err + 0.006 + (n - 5) * 0.002]); }
      }
      if (star) { add('star', 'Star', pathObj(star, true, false)); scores.push(['star', poly[10].err + 0.008]); }
      scores.sort((x, y) => x[1] - y[1]);
      if (scores[0][1] < 0.05 * eager) best = scores[0][0];
      add('smooth', 'Smooth shape', pathObj(polish(c, true, strength, zoom), true, true));
    } else {
      const f = lineObj(pts[0], pts[99]), dev = polyError(pts, [pts[0], pts[99]], false);
      if (chord > L * 0.72 && dev < f.w * 0.05 * eager) best = 'line';
      const ln = bestLine(pts);
      add('line', 'Straight line', ln); add('arrow', 'Arrow', { ...ln, k: 'arrow' });
      const D = Math.hypot(box.w, box.h), idx = reduce(pts, false, [3, 4, 5, 6, 7]);
      for (const n of [3, 4, 5, 6, 7]) {
        const v = sharpen(pts, idx[n], false, D), err = polyError(pts, v, false) / D;
        // On a curve the fitted sides meet well outside the drawn line; at a true corner they do not.
        const miss = Math.max(...v.slice(1, -1).map(q => Math.min(...pts.map(p => dist(p, q)))));
        const sharp = angles(v).slice(1, -1).every(a => a < 132) && miss < D * 0.03;
        if (sharp && err < 0.016 * eager) {
          add('zigzag', 'Straight sides', pathObj(v, false, false));
          if (best === 'smooth') best = 'zigzag';
          break;
        }
      }
      add('smooth', 'Smooth curve', pathObj(polish(calm, false, strength, zoom), false, true));
      add('ellipse', 'Circle', { k: 'ellipse', cx: box.cx, cy: box.cy, w: Math.max(box.w, box.h), h: Math.max(box.w, box.h), rot: 0 });
    }
    add('raw', 'As I drew it', pathObj(raw, false, false));
    return { best, options };
  }

  /** How much (pixels) and how fast (Hz) a traced line shakes. Used by the Steadiness window. */
  function measureTremor(raw) {
    const dur = raw[raw.length - 1].t - raw[0].t;
    if (raw.length < 20 || dur < 600) return null;
    const pts = localFit(raw, raw.map(p => p.t), 12), base = localFit(raw, raw.map(p => p.t), 180);
    let sum = 0, cross = 0, prev = 0;
    pts.forEach((p, i) => {
      const a = base[Math.max(0, i - 1)], b = base[Math.min(base.length - 1, i + 1)], l = dist(a, b) || 1;
      const off = ((p.x - base[i].x) * -(b.y - a.y) + (p.y - base[i].y) * (b.x - a.x)) / l;
      sum += off * off;
      if (Math.abs(off) > 0.3 && Math.sign(off) !== prev) { if (prev) cross++; prev = Math.sign(off); }
    });
    return { size: Math.sqrt(sum / pts.length) * Math.SQRT2, hz: cross / 2 / (dur / 1000) };
  }

  return { dist, deg, rad, clamp, bbox, resample, steady, polish, recognize, pathObj, lineObj, snapAngle, measureTremor, segDist, localFit, corners };
})();
if (typeof module !== 'undefined') module.exports = Geo;
