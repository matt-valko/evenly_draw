// The object model: outlines, "make in area", plain-language commands, tidy-up.
// No DOM access except for measuring text. docs/ARCHITECTURE.md explains the object model.

/**
 * @typedef {object} Shape Anything on the page. Positions are the middle, in page pixels.
 * @property {number} id
 * @property {string} k kind: line, arrow, rect, ellipse, heart, bubble, wave, path, text or image
 * @property {number} cx
 * @property {number} cy
 * @property {number} w
 * @property {number} h
 * @property {number} rot degrees, clockwise
 * @property {string} stroke #RRGGBB or none; for text, the color of the words
 * @property {string} fill #RRGGBB or none
 * @property {number} sw line thickness
 * @property {boolean} [dash]
 * @property {number} [g] group: objects sharing a number move together
 * @property {boolean} [lock]
 * @property {number} [r] rect: corner radius
 * @property {Array<[number, number, 0|1]>} [pts] path: x and y from -0.5 to 0.5 of w and h, and 1 for a sharp corner
 * @property {boolean} [closed] path
 * @property {boolean} [smooth] path: curved through its points, rather than straight between them
 * @property {string} [text]
 * @property {string} [font] key of FONTS
 * @property {number} [fs] font size
 * @property {string} [img] image: key of `assets`; see photoBox for ar, z, fx, fy and mask
 * @property {number} [op] 0.1-1, how solid it is
 * @property {string} [g2] second color of a blend, or clear; gd is its direction
 * @property {{k: string, c: string, s: number}} [sh] shadow: kind, color, size
 */
/**
 * @typedef {object} Doc A design.
 * @property {string} id
 * @property {string} name
 * @property {number} w
 * @property {number} h
 * @property {string} bg page color; bg2 and bgd blend it
 * @property {number} next the next free object id
 * @property {Shape[]} objs back to front
 */
const Shapes = (() => {
  const G = typeof Geo !== 'undefined' ? Geo : require('./geometry.js');
  const FONTS = { sans: 'Arial, Helvetica, sans-serif', serif: '"Times New Roman", Times, serif', mono: '"Courier New", Courier, monospace',
    clear: '"Atkinson Hyperlegible", Arial, sans-serif', modern: 'Poppins, Arial, sans-serif', elegant: '"Bodoni Moda", "Times New Roman", serif', tall: 'Oswald, Arial, sans-serif', hand: 'Caveat, cursive', script: 'Pacifico, cursive' };
  const FONT_NAMES = { clear: 'Clear', modern: 'Modern', elegant: 'Elegant', tall: 'Tall', hand: 'Handwritten', script: 'Script', sans: 'Arial', serif: 'Times', mono: 'Courier' };
  const assets = new Map(); // picture id -> data URL; designs only store the id
  const KINDS = ['line', 'arrow', 'rect', 'ellipse', 'path', 'text', 'heart', 'bubble', 'wave', 'image'];
  const isLine = o => o.k === 'line' || o.k === 'arrow';

  /**
   * Outline as absolute commands (M, L, C, Z) around (0,0), before turning. The screen, SVG
   * and PDF all draw from this, so they cannot disagree.
   * @param {Shape} o
   * @returns {Array<[string, ...number[]]>}
   */
  function outline(o) {
    const w = o.w / 2, h = o.h / 2;
    switch (o.k) {
      case 'line': return [['M', -w, 0], ['L', w, 0]];
      case 'arrow': {
        const a = Math.min(Math.max(12, o.sw * 3.5), o.w * 0.6);
        return [['M', -w, 0], ['L', w, 0], ['M', w - a, -a * 0.7], ['L', w, 0], ['L', w - a, a * 0.7]];
      }
      case 'image': { // the frame a picture is seen through
        const box = { w: o.w, h: o.h };
        if (o.mask === 'circle') return outline({ ...box, k: 'ellipse' });
        if (o.mask === 'heart') return outline({ ...box, k: 'heart' });
        if (POLY[o.mask]) return outline({ ...G.pathObj(POLY[o.mask].map(p => ({ ...p })), true, false), ...box });
        return outline({ ...box, k: 'rect', r: o.mask === 'rounded' ? Math.min(o.w, o.h) * 0.12 : 0 });
      }
      case 'rect': {
        const r = Math.min(o.r || 0, w, h), k = r * 0.4477;
        if (!r) return [['M', -w, -h], ['L', w, -h], ['L', w, h], ['L', -w, h], ['Z']];
        return [['M', r - w, -h], ['L', w - r, -h], ['C', w - k, -h, w, k - h, w, r - h], ['L', w, h - r], ['C', w, h - k, w - k, h, w - r, h],
          ['L', r - w, h], ['C', k - w, h, -w, h - k, -w, h - r], ['L', -w, r - h], ['C', -w, k - h, k - w, -h, r - w, -h], ['Z']];
      }
      case 'ellipse': {
        const a = w * 0.5523, b = h * 0.5523;
        return [['M', w, 0], ['C', w, b, a, h, 0, h], ['C', -a, h, -w, b, -w, 0], ['C', -w, -b, -a, -h, 0, -h], ['C', a, -h, w, -b, w, 0], ['Z']];
      }
      case 'heart': return [['M', 0, h], ['C', -w * 0.45, h * 0.55, -w, h * 0.2, -w, -h * 0.38], ['C', -w, -h * 1.12, -w * 0.2, -h * 1.22, 0, -h * 0.5],
        ['C', w * 0.2, -h * 1.22, w, -h * 1.12, w, -h * 0.38], ['C', w, h * 0.2, w * 0.45, h * 0.55, 0, h], ['Z']];
      case 'bubble': {
        const r = Math.min(w, h) * 0.35, k = r * 0.4477, b = h * 0.55;
        return [['M', r - w, -h], ['L', w - r, -h], ['C', w - k, -h, w, k - h, w, r - h], ['L', w, b - r], ['C', w, b - k, w - k, b, w - r, b],
          ['L', -w * 0.15, b], ['L', -w * 0.55, h], ['L', -w * 0.5, b], ['L', r - w, b], ['C', k - w, b, -w, b - k, -w, b - r],
          ['L', -w, r - h], ['C', -w, k - h, k - w, -h, r - w, -h], ['Z']];
      }
      case 'wave': {
        const n = Math.max(1, Math.round(o.w / (o.h * 4 || 1))), s = o.w / (n * 2), out = [['M', -w, 0]];
        for (let i = 0; i < n * 2; i++) { const x = -w + i * s, y = (i % 2 ? 1 : -1) * h * 4 / 3; out.push(['C', x + s * 0.36, y, x + s * 0.64, y, x + s, 0]); }
        return out;
      }
      case 'path': {
        const p = o.pts.map(q => [q[0] * o.w, q[1] * o.h, q[2]]), n = p.length, out = [['M', p[0][0], p[0][1]]];
        const at = i => p[o.closed ? (i + n) % n : i];
        for (let i = 0; i < n - (o.closed ? 0 : 1); i++) {
          const b = at(i), c = at(i + 1);
          if (!o.smooth) { out.push(['L', c[0], c[1]]); continue; }
          // Catmull-Rom tangents, limited so uneven spacing cannot create loops.
          const a = b[2] ? b : at(i - 1) || b, d = c[2] ? c : at(i + 2) || c, len = Math.hypot(c[0] - b[0], c[1] - b[1]);
          const ctl = (p0, p1, s, q) => { const x = p1[0] - p0[0], y = p1[1] - p0[1], l = Math.hypot(x, y) || 1, m = Math.min(l / 6, len * 0.4) * s / l; return [q[0] + x * m, q[1] + y * m]; };
          out.push(['C', ...ctl(a, c, 1, b), ...ctl(b, d, -1, c), c[0], c[1]]);
        }
        if (o.closed) out.push(['Z']);
        return out;
      }
    }
    return [];
  }
  const num = v => Math.round(v * 100) / 100;
  /** Outline commands to the `d` attribute of an SVG path. */
  const toD = cmds => cmds.map(c => c[0] + c.slice(1).map(num).join(' ')).join('');

  /** The upright box on the page that holds a (possibly turned) object. */
  function bounds(o) { // axis-aligned box on the page
    const c = Math.abs(Math.cos(G.rad(o.rot))), s = Math.abs(Math.sin(G.rad(o.rot)));
    const w = o.w * c + o.h * s, h = o.w * s + o.h * c;
    return { x: o.cx - w / 2, y: o.cy - h / 2, w, h, cx: o.cx, cy: o.cy };
  }
  /** The box around several objects. */
  function union(objs) {
    const pts = objs.flatMap(o => { const b = bounds(o); return [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h }]; });
    return G.bbox(pts);
  }
  const lines = t => t.split('\n');
  let ctx;
  /** Sets a text object's size from its words. Text with `mw` shrinks from `fs0` until it fits that width. */
  function measure(o) { // size a text object from its content
    ctx ||= typeof document !== 'undefined' && document.createElement('canvas').getContext('2d');
    const ls = lines(o.text);
    const width = () => {
      if (ctx) { ctx.font = `${o.bold ? 'bold ' : ''}${o.fs}px ${FONTS[o.font]}`; if ('fontVariantLigatures' in ctx) ctx.fontVariantLigatures = 'none'; }
      return Math.max(o.fs * 0.4, ...ls.map(l => ctx ? ctx.measureText(l).width : l.length * o.fs * 0.5));
    };
    if (o.mw) o.fs = o.fs0; // template text shrinks to fit the space it was given
    o.w = width();
    if (o.mw && o.w > o.mw) { o.fs *= o.mw / o.w; o.w = width(); }
    o.h = ls.length * o.fs * 1.2;
    return o;
  }

  /* Pictures: the frame is w by h; the photo always covers it and is never stretched.
     ar = photo width/height, z = zoom (1 just covers), fx/fy = which part shows, 0 to 1. */
  const MASKS = ['rounded', 'circle', 'heart', 'star', 'hexagon', 'triangle', 'diamond'];
  /**
   * Where the photo lies, relative to its frame. The frame is w by h; the photo always covers
   * it and is never stretched. ar = photo width/height, z = zoom (1 just covers),
   * fx/fy = which part shows, 0 to 1.
   */
  function photoBox(o) {
    const ar = o.ar || o.w / o.h || 1, z = o.z || 1, wide = ar > o.w / o.h, h = (wide ? o.h : o.w / ar) * z, w = h * ar;
    return { x: -o.w / 2 - (w - o.w) * (o.fx ?? 0.5), y: -o.h / 2 - (h - o.h) * (o.fy ?? 0.5), w, h };
  }
  const isCropped = o => { const b = photoBox(o); return !!o.mask || b.w > o.w * 1.004 || b.h > o.h * 1.004; };
  /** New fx/fy after moving the photo inside its frame by dx and dy on the page. */
  function slidePhoto(o, dx, dy) { // move the photo inside its frame, dx and dy on the page
    const b = photoBox(o), d = spin(dx, dy, -o.rot), go = (f, by, room) => room < 0.5 ? 0.5 : G.clamp(f - by / room, 0, 1);
    return { fx: go(o.fx ?? 0.5, d.x, b.w - o.w), fy: go(o.fy ?? 0.5, d.y, b.h - o.h) };
  }

  const poly = (n, inner) => Array.from({ length: inner ? n * 2 : n }, (_, i) => {
    const m = inner ? n * 2 : n, t = -Math.PI / 2 + i * 2 * Math.PI / m, r = inner && i % 2 ? inner : 1; return { x: r * Math.cos(t), y: r * Math.sin(t) };
  });
  const POLY = {
    triangle: [{ x: 0, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }], diamond: poly(4), pentagon: poly(5), hexagon: poly(6), octagon: poly(8).map(p => {
      const c = Math.cos(Math.PI / 8), s = Math.sin(Math.PI / 8); return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }; }), star: poly(5, 0.42),
  };
  // Shapes that look wrong when squashed keep their proportions unless "stretch" is chosen.
  const FREE = { rectangle: 1, rounded: 1, oval: 1, bubble: 1, wave: 1, triangle: 1, diamond: 1 };
  const LINES = { hline: 1, vline: 1, diagonal: 1, arrow: 1, wave: 1, table: 1, rays: 1, rings: 1, frame: 1 };

  function shapeIn(name, x, y, w, h, stretch) {
    const cx = x + w / 2, cy = y + h / 2;
    let sw = w, sh = h, base;
    if (POLY[name]) base = G.pathObj(POLY[name].map(p => ({ ...p })), true, false);
    if (name === 'square' || name === 'circle') sw = sh = Math.min(w, h);
    else if (!FREE[name] && !stretch) { const ar = base ? base.w / base.h : 1.08; sw = Math.min(w, h * ar); sh = sw / ar; }
    const box = { cx, cy, w: sw, h: sh, rot: 0 };
    if (base) return { ...base, ...box };
    const k = { rectangle: 'rect', rounded: 'rect', square: 'rect', oval: 'ellipse', circle: 'ellipse', heart: 'heart', bubble: 'bubble' }[name];
    return { k, ...box, ...(name === 'rounded' ? { r: Math.min(sw, sh) * 0.2 } : {}) };
  }

  /**
   * Fills an area with shapes. Returns geometry only; the caller adds colors.
   * @param {{shape: string, count?: number, arrange?: 'auto'|'row'|'column'|'grid', rows?: number,
   *   cols?: number, gap?: number, stretch?: boolean}} spec gap is 0-1 of a cell
   * @param {{x, y, w, h}} area
   */
  function make(spec, area) {
    const n = G.clamp(Math.round(spec.count || 1), 1, 60), { x, y, w, h } = area, P = (a, b) => ({ x: a, y: b }), L = G.lineObj, out = [];
    switch (spec.shape) {
      case 'hline': for (let i = 0; i < n; i++) out.push(L(P(x, y + h * (i + 0.5) / n), P(x + w, y + h * (i + 0.5) / n))); return out;
      case 'arrow': for (let i = 0; i < n; i++) out.push(w >= h ? L(P(x, y + h * (i + 0.5) / n), P(x + w, y + h * (i + 0.5) / n), 'arrow') : L(P(x + w * (i + 0.5) / n, y), P(x + w * (i + 0.5) / n, y + h), 'arrow')); return out;
      case 'vline': for (let i = 0; i < n; i++) out.push(L(P(x + w * (i + 0.5) / n, y), P(x + w * (i + 0.5) / n, y + h))); return out;
      case 'wave': for (let i = 0; i < n; i++) out.push({ k: 'wave', cx: x + w / 2, cy: y + h * (i + 0.5) / n, w, h: Math.min(h / n * 0.6, w / 6), rot: 0 }); return out;
      case 'diagonal': // evenly spaced parallels, cut to the area
        for (let i = 1; i <= n; i++) {
          const t = 2 * i / (n + 1);
          out.push(t <= 1 ? L(P(x, y + h * t), P(x + w * t, y)) : L(P(x + w * (t - 1), y + h), P(x + w, y + h * (t - 1))));
        }
        return out;
      case 'rays': for (let i = 0; i < Math.max(n, 3); i++) {
        const t = -Math.PI / 2 + i * 2 * Math.PI / Math.max(n, 3), r = Math.min(w, h) / 2, c = Math.cos(t), s = Math.sin(t);
        out.push(L(P(x + w / 2 + c * r * 0.35, y + h / 2 + s * r * 0.35), P(x + w / 2 + c * r, y + h / 2 + s * r)));
      } return out;
      case 'rings': for (let i = n; i > 0; i--) { const d = Math.min(w, h) * i / n; out.push({ k: 'ellipse', cx: x + w / 2, cy: y + h / 2, w: d, h: d, rot: 0 }); } return out;
      case 'frame': return [{ k: 'rect', cx: x + w / 2, cy: y + h / 2, w, h, rot: 0, noFill: true }];
      case 'table': {
        const { cols, rows } = layout(n, spec, w, h);
        out.push({ k: 'rect', cx: x + w / 2, cy: y + h / 2, w, h, rot: 0 });
        for (let i = 1; i < cols; i++) out.push(L(P(x + w * i / cols, y), P(x + w * i / cols, y + h)));
        for (let i = 1; i < rows; i++) out.push(L(P(x, y + h * i / rows), P(x + w, y + h * i / rows)));
        return out;
      }
    }
    const { cols, rows, total } = layout(n, spec, w, h), g = spec.gap ?? 0.2;
    // Outer edges touch the area; the gap is only between shapes.
    const cw = w / (cols + (cols - 1) * g), ch = h / (rows + (rows - 1) * g);
    for (let i = 0; i < total; i++) out.push(shapeIn(spec.shape, x + (i % cols) * cw * (1 + g), y + Math.floor(i / cols) * ch * (1 + g), cw, ch, spec.stretch));
    return out;
  }
  function layout(n, spec, w, h) {
    let cols = G.clamp(spec.cols || 0, 0, 20), rows = G.clamp(spec.rows || 0, 0, 20);
    if (cols && rows) return { cols, rows, total: cols * rows };
    if (spec.arrange === 'row') cols = n;
    else if (spec.arrange === 'column') cols = 1;
    else if (!cols) cols = rows ? Math.ceil(n / rows) : G.clamp(Math.round(Math.sqrt(n * w / h)), 1, n);
    return { cols, rows: Math.ceil(n / cols), total: n };
  }

  /* ---------- plain-language commands ---------- */
  const COLORS = { black: '#17212B', white: '#FFFFFF', gray: '#8A94A0', grey: '#8A94A0', red: '#D92D3A', orange: '#F07818', yellow: '#FFC91F', green: '#1E8E4E', teal: '#0E8F94', blue: '#2447D6', purple: '#7A3FC4', pink: '#E8559A', brown: '#80522D' };
  const NUMS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
  const WORDS = [ // first match wins, so specific phrases come first
    ['table', /\b(tables?|grid lines|gridlines)\b/], ['rays', /\b(rays?|sunburst|starburst|sun)\b/], ['rings', /\b(rings?|target|bullseye|concentric( circles?)?)\b/],
    ['frame', /\b(frames?|borders?)\b/], ['bubble', /\b((speech|chat) )?bubbles?\b/], ['wave', /\b(waves?|wavy|squiggl\w+)\b/], ['arrow', /\barrows?\b/],
    ['vline', /\b(vertical|upright) (\w+ )*?(lines?|stripes?)\b|\bcolumns? of lines\b/], ['diagonal', /\b(diagonal|slanted|hatch\w*)\b/], ['hline', /\b(lines?|stripes?|rules?)\b/],
    ['rounded', /\b(rounded|buttons?|pills?)\b/], ['square', /\b(squares?)\b/], ['rectangle', /\b(rectangles?|box(es)?|bars?|panels?)\b/], ['circle', /\b(circles?|dots?|balls?|rounds?)\b/],
    ['oval', /\b(ovals?|ellipses?)\b/], ['triangle', /\btriangles?\b/], ['diamond', /\b(diamonds?|rhombus)\b/], ['pentagon', /\bpentagons?\b/], ['hexagon', /\b(hexagons?|honeycomb)\b/],
    ['octagon', /\b(octagons?|stop sign)\b/], ['star', /\bstars?\b/], ['heart', /\bhearts?\b/],
  ];
  /**
   * Reads a typed or spoken request such as "3 red circles in a row".
   * @returns {{spec: object, style: object}|null} null when no shape was recognized
   */
  function parse(text) {
    let s = ' ' + text.toLowerCase().replace(/[-,.!?]/g, ' ').replace(/×/g, ' by ').replace(/(\d)\s*x\s*(\d)/g, '$1 by $2').replace(/\s+/g, ' ') + ' ';
    s = s.replace(/\ba (couple|pair)( of)?\b/g, '2').replace(/\ba dozen\b/g, '12').replace(/\ba few\b/g, '3');
    NUMS.forEach((w, i) => { s = s.replace(new RegExp(`\\b${w}\\b`, 'g'), i); });
    const hit = WORDS.find(([, re]) => re.test(s));
    if (!hit) return null;
    const spec = { shape: hit[0] }, style = {};
    const grid = s.match(/\b(\d+) (?:by|rows?(?: (?:and|of|by))*) (\d+)\b/);
    if (grid) { spec.rows = +grid[1]; spec.cols = +grid[2]; spec.count = spec.rows * spec.cols; }
    else {
      const n = s.match(/\b(\d+)\b/);
      const plural = { rays: 12, rings: 4, table: 9 }[spec.shape] || (/\b(lines|stripes|arrows|waves|dots|squares|circles|stars|boxes|rectangles|triangles|hearts|ovals|diamonds|hexagons)\b/.test(s) ? 3 : 1);
      spec.count = n ? +n[1] : plural;
      if (/\b(row|across|side by side|horizontally)\b/.test(s)) spec.arrange = 'row';
      else if (/\b(column|stack\w*|down|vertically|top to bottom)\b/.test(s)) spec.arrange = 'column';
    }
    const color = Object.keys(COLORS).find(c => new RegExp(`\\b${c}\\b`).test(s));
    const area = !['hline', 'vline', 'diagonal', 'arrow', 'wave', 'rays', 'frame'].includes(spec.shape);
    if (color) {
      if (!area || /\b(outlined?|hollow|empty)\b/.test(s)) { style.stroke = COLORS[color]; if (area) style.fill = 'none'; }
      else { style.fill = COLORS[color]; style.stroke = 'none'; }
    } else if (/\b(outlined?|hollow|empty)\b/.test(s)) style.fill = 'none';
    if (/\bdash(ed)?\b|\bdotted\b/.test(s)) style.dash = true;
    if (/\b(thick|bold|heavy)\b/.test(s)) style.sw = 12; else if (/\b(thin|fine)\b/.test(s)) style.sw = 2;
    if (/\b(close|touching|tight)\b/.test(s)) spec.gap = 0; else if (/\b(spread|spaced|wide apart)\b/.test(s)) spec.gap = 0.6;
    return { spec, style };
  }

  /* ---------- tidy up: straighten, match sizes, line up, space evenly ---------- */
  /** Straightens, matches sizes that are nearly equal, lines up and spaces evenly. Changes the objects. */
  function tidy(objs) {
    for (const o of objs) {
      const s = Math.round(o.rot / 45) * 45; if (Math.abs(o.rot - s) <= 10) o.rot = s;
      if (!isLine(o) && !['text', 'path', 'image'].includes(o.k) && Math.abs(o.w - o.h) < 0.1 * Math.max(o.w, o.h)) o.w = o.h = (o.w + o.h) / 2;
    }
    if (objs.length < 2) return;
    const cluster = (list, val, tol) => { // group neighboring values
      const s = [...list].sort((a, b) => val(a) - val(b)), out = [];
      for (const o of s) { const g = out[out.length - 1]; if (g && val(o) - val(g[g.length - 1]) <= tol(o, g[0])) g.push(o); else out.push([o]); }
      return out;
    };
    const mean = (g, f) => g.reduce((t, o) => t + f(o), 0) / g.length;
    const family = o => o.k + (o.pts ? o.pts.length : '');
    for (const f of new Set(objs.map(family))) for (const dim of ['w', 'h']) {
      const same = objs.filter(o => family(o) === f && o.k !== 'text' && o.k !== 'image' && o.rot % 90 === 0 && o[dim] > 1);
      for (const g of cluster(same, o => o[dim], (a, b) => 0.22 * Math.max(a[dim], b[dim]))) { const m = mean(g, o => o[dim]); g.forEach(o => { o[dim] = m; }); }
    }
    const B = bounds;
    const align = (c, d) => cluster(objs, o => o[c], (a, b) => Math.max(10, 0.3 * Math.min(B(a)[d] || 40, B(b)[d] || 40))).map(g => { const m = mean(g, o => o[c]); g.forEach(o => { o[c] = m; }); return g; });
    const space = (groups, c, d) => { for (const g of groups) if (g.length > 2) {
      g.sort((a, b) => a[c] - b[c]);
      const gaps = g.slice(1).map((o, i) => B(o)[c === 'cx' ? 'x' : 'y'] - B(g[i])[c === 'cx' ? 'x' : 'y'] - B(g[i])[d]), avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      const tol = 0.4 * mean(g, o => B(o)[d]) + 10;
      if (gaps.every(v => Math.abs(v - avg) < tol)) for (let i = 1; i < g.length - 1; i++) g[i][c] = g[i - 1][c] + B(g[i - 1])[d] / 2 + avg + B(g[i])[d] / 2;
    } };
    const rows = align('cy', 'h'), cols = align('cx', 'w');
    // In a grid the shared columns already set the spacing; only space loose rows and columns.
    if (rows.length === 1 || cols.every(g => g.length === 1)) space(rows, 'cx', 'w');
    if (cols.length === 1 || rows.every(g => g.length === 1)) space(cols, 'cy', 'h');
  }

  /* ---------- make equal ---------- */
  /** Resizes objects about the point c. Line thickness stays. Changes the objects. */
  function scaleAll(objs, k, c) { // about the point c; line thickness stays
    for (const o of objs) { o.cx = c.x + (o.cx - c.x) * k; o.cy = c.y + (o.cy - c.y) * k; if (o.r) o.r *= k;
      if (o.k === 'text') { if (o.mw) { o.mw *= k; o.fs0 = G.clamp(o.fs0 * k, 4, 2000); } o.fs = G.clamp(o.fs * k, 4, 2000); measure(o); } else { o.w = Math.max(1, o.w * k); o.h *= k; } }
  }
  /** What counts as one thing: a group does, unless that group is all there is. */
  function unitsOf(objs) { // a group counts as one thing, unless it is all there is
    const m = new Map(); objs.forEach(o => { const k = o.g ? 'g' + o.g : 'o' + o.id; m.set(k, [...(m.get(k) || []), o]); });
    return m.size > 1 ? [...m.values()] : objs.map(o => [o]);
  }
  /**
   * Makes uneven things match. Changes the objects.
   * @param {Shape[]} objs
   * @param {'size'|'w'|'h'|'sw'|'rot'|'x'|'y'|'all'} what x and y are the gaps across and down
   * @param {'avg'|'big'|'small'} [how] what to match to
   * @returns {boolean} false when there was nothing to match
   */
  function equalize(objs, what, how = 'avg') {
    const pick = v => how === 'big' ? Math.max(...v) : how === 'small' ? Math.min(...v) : v.reduce((a, b) => a + b, 0) / v.length;
    const units = unitsOf(objs), single = units.filter(u => u.length === 1).map(u => u[0]);
    if (what === 'size') {
      const words = units.every(u => u.length === 1 && u[0].k === 'text'), at = u => { const b = u.length > 1 ? union(u) : u[0]; return words ? b.fs : Math.max(b.w, b.h); };
      if (units.length < 2) return false;
      const to = pick(units.map(at)); units.forEach(u => { const b = u.length > 1 ? union(u) : u[0]; scaleAll(u, to / at(u), { x: b.cx, y: b.cy }); }); return true;
    }
    if (what === 'w' || what === 'h') {
      const list = single.filter(o => o.k !== 'text' && !(what === 'h' && isLine(o))); if (list.length < 2) return false;
      const to = pick(list.map(o => o[what])); list.forEach(o => { o[what] = to; }); return true;
    }
    if (what === 'sw') {
      const list = objs.filter(o => o.k !== 'text' && o.k !== 'image' && o.stroke !== 'none'); if (list.length < 2) return false;
      const to = pick(list.map(o => o.sw)); list.forEach(o => { o.sw = to; }); return true;
    }
    if (what === 'rot') { // half turns count as the same angle, so nothing ends up upside down
      if (single.length < 2) return false;
      let x = 0, y = 0; single.forEach(o => { x += Math.cos(G.rad(o.rot * 2)); y += Math.sin(G.rad(o.rot * 2)); });
      let to = Math.hypot(x, y) < 0.01 ? single[0].rot : G.deg(Math.atan2(y, x)) / 2; const near = Math.round(to / 45) * 45; if (Math.abs(to - near) <= 5) to = near;
      single.forEach(o => { o.rot = to + Math.round((o.rot - to) / 180) * 180; }); return true;
    }
    if (what === 'x' || what === 'y') {
      if (units.length < 3) return false;
      const c = what === 'x' ? 'cx' : 'cy', d = what === 'x' ? 'w' : 'h', list = units.map(u => ({ u, b: union(u) })).sort((p, q) => p.b[c] - q.b[c]), all = union(objs);
      const gap = (all[d] - list.reduce((t, p) => t + p.b[d], 0)) / (list.length - 1); let pos = all[what];
      for (const p of list) { p.u.forEach(o => { o[c] += pos - p.b[what]; }); pos += p.b[d] + gap; } return true;
    }
    // Everything. Things that already sit roughly in a row or a column are lined up and spaced too.
    const mids = units.map(u => union(u)), reach = c => Math.max(...mids.map(b => b[c])) - Math.min(...mids.map(b => b[c])), rx = reach('cx'), ry = reach('cy');
    const did = ['size', 'sw', 'rot'].map(k => equalize(objs, k, how)).some(Boolean), row = ry < rx * 0.35, col = rx < ry * 0.35;
    if (units.length > 1 && (row || col)) {
      const [c, d, o2, start] = row ? ['cx', 'w', 'cy', 'x'] : ['cy', 'h', 'cx', 'y'], now = units.map(u => ({ u, b: union(u) })).sort((p, q) => p.b[c] - q.b[c]), all = union(objs), sum = now.reduce((t, p) => t + p.b[d], 0), mid = mids.reduce((t, b) => t + b[o2], 0) / mids.length;
      const gap = Math.max((all[d] - sum) / (now.length - 1), sum / now.length * 0.1); let pos = all[c] - (sum + gap * (now.length - 1)) / 2; // grown things are pushed apart, not left overlapping
      for (const p of now) { p.u.forEach(o => { o[c] += pos - p.b[start]; o[o2] += mid - p.b[o2]; }); pos += p.b[d] + gap; }
    }
    return did;
  }

  /* ---------- smoothing something already on the page ---------- */
  const canSmooth = o => ['path', 'rect', 'heart', 'bubble'].includes(o.k);
  const isAngular = o => o.k === 'rect' || (o.k === 'path' && !o.smooth && o.pts.length < 40); // straight sides, with nothing to smooth but the corners
  /** Smooths an open line, then again with a wider window toward its ends, where one pass leaves a small hook. */
  function calmEnds(pts, step, sigma) {
    const u = pts.map((_, i) => i * step), once = G.localFit(pts, u, sigma), wide = G.localFit(once, u, sigma * 2), end = u[u.length - 1];
    return once.map((p, i) => { const t = G.clamp(1 - Math.min(u[i], end - u[i]) / (sigma * 2.5), 0, 1), k = t * t * (3 - 2 * t); return { x: p.x + (wide[i].x - p.x) * k, y: p.y + (wide[i].y - p.y) * k }; });
  }
  /**
   * Smooths something already on the page, whatever drew it.
   * @param {Shape} o
   * @param {number} level 0-10
   * @param {boolean} keep leave sharp corners sharp
   * @returns {Shape} a new object, or the same one when there is nothing to do
   */
  function smoother(o, level, keep) {
    if (!canSmooth(o) || !(level > 0) || (keep && isAngular(o))) return o;
    if (o.k === 'rect') return { ...o, r: Math.max(o.r || 0, Math.min(o.w, o.h) / 20 * level) };
    const p = asPath(o), local = { ...o, k: 'path', pts: p.pts, closed: p.closed, smooth: p.smooth }, line = []; let at = null;
    outline(local).forEach((c, i) => { // the drawn curve as many small steps
      if (c[0] === 'Z') return;
      if (c[0] === 'C') for (let t = 0.25; t < 1; t += 0.25) { const u = 1 - t, f = j => u * u * u * at[j] + 3 * u * u * t * c[1 + j] + 3 * u * t * t * c[3 + j] + t * t * t * c[5 + j]; line.push({ x: f(0), y: f(1) }); }
      at = c.slice(-2); const q = p.pts[i % p.pts.length]; line.push({ x: at[0], y: at[1], ...(q[2] ? { c: 1 } : {}) });
    });
    if (p.closed) line.pop();
    const { total } = along(line, p.closed); if (total < 1) return o;
    const n = G.clamp(Math.ceil(total / 3), 160, 480), step = total / n, box = G.bbox(line), sigma = Math.min(total, 2.2 * Math.hypot(box.w, box.h)) * (keep ? 0.0026 : 0.0016) * Math.pow(level, 1.5), every = Math.max(1, Math.min(Math.round(sigma * 0.6 / step), n >> 5));
    const thin = (list, closed) => list.filter((_, i) => closed ? i % every === 0 && list.length - i > every / 2 : i === list.length - 1 || (i % every === 0 && list.length - 1 - i > every / 2));
    let out;
    if (keep) {
      let ring = line, stops = line.flatMap((q, i) => q.c && (p.closed || (i && i < line.length - 1)) && bendAt(line, i) > 30 ? [i] : []);
      if (!stops.length && !p.pts.some(q => q[2])) { // drawn by hand and never marked: look for corners under the shake
        ring = G.resample(line, n, p.closed); const calm = G.localFit(ring, ring.map((_, i) => i * step), total * 0.012, p.closed ? total : 0); stops = G.corners(calm, p.closed, Math.round(n * 0.055));
      }
      const fit = (seg, a, b) => { // a, b: this end is a corner and must not move
        const len = along(seg, false).total, m = Math.max(4, Math.round(len / step)), q = G.resample(seg, m, false), f = G.localFit(q, q.map((_, i) => i * len / (m - 1)), Math.min(sigma, len / 4));
        if (a) f[0] = q[0]; if (b) f[m - 1] = q[m - 1]; return thin(f, false);
      };
      if (!stops.length) { const q = G.resample(line, n, p.closed); out = thin(p.closed ? G.localFit(q, q.map((_, i) => i * step), sigma, total) : calmEnds(q, step, sigma), p.closed); }
      else {
        const L = ring.length, cuts = p.closed ? [...stops, stops[0] + L] : [0, ...stops, L - 1], many = p.closed ? [...ring, ...ring, ring[0]] : ring; out = [];
        for (let i = 0; i + 1 < cuts.length; i++) { const seg = fit(many.slice(cuts[i], cuts[i + 1] + 1), p.closed || i > 0, p.closed || i + 2 < cuts.length); if (p.closed || i) seg[0] = { ...seg[0], c: 1 }; if (p.closed || i + 2 < cuts.length) seg.pop(); out.push(...seg); }
      }
    } else { // plain averaging rounds corners without overshooting; the ends of an open line are calmed first
      const even = G.resample(line, n, p.closed), q = p.closed ? even : calmEnds(even, step, sigma), R = Math.ceil(sigma * 3 / step), A = q[0], Z = q[n - 1];
      const get = i => p.closed ? q[((i % n) + n) % n] : i < 0 ? { x: 2 * A.x - q[Math.min(-i, n - 1)].x, y: 2 * A.y - q[Math.min(-i, n - 1)].y } : i >= n ? { x: 2 * Z.x - q[Math.max(0, 2 * n - 2 - i)].x, y: 2 * Z.y - q[Math.max(0, 2 * n - 2 - i)].y } : q[i];
      out = q.map((_, i) => { let w = 0, x = 0, y = 0; for (let d = -R; d <= R; d++) { const k = Math.exp(-((d * step / sigma) ** 2) / 2), v = get(i + d); w += k; x += v.x * k; y += v.y * k; } return { x: x / w, y: y / w }; });
      if (p.closed) { const a = G.bbox(q), b = G.bbox(out), kx = a.w / (b.w || 1), ky = a.h / (b.h || 1); out = out.map(v => ({ x: a.cx + (v.x - b.cx) * kx, y: a.cy + (v.y - b.cy) * ky })); } // averaging shrinks, so put the size back
      out = thin(out, p.closed);
    }
    const res = G.pathObj(out, p.closed, true), v = spin(res.cx, res.cy, o.rot), { r, ...rest } = o;
    return { ...rest, ...res, cx: o.cx + v.x, cy: o.cy + v.y, rot: o.rot };
  }

  /* ---------- reshaping: a few handles bend the whole curve ---------- */
  const canReshape = o => ['path', 'line', 'rect', 'ellipse', 'heart', 'bubble', 'wave'].includes(o.k);
  /** Any shape as path points with the same place, size and turn, ready for reshaping or smoothing. */
  function asPath(o) { // any shape as a path with the same place, size and turn
    if (o.k === 'path') return { pts: o.pts, closed: o.closed, smooth: o.smooth };
    const unit = pts => pts.map(p => [p.x / (o.w || 1), p.y / (o.h || 1), p.c ? 1 : 0]);
    if (o.k === 'line') return { closed: false, smooth: true, pts: Array.from({ length: 17 }, (_, i) => [i / 16 - 0.5, 0, 0]) };
    if (o.k === 'rect' && !o.r) return { closed: true, smooth: false, pts: [[-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0]] };
    const pts = []; let at = null, closed = false;
    for (const c of outline(o)) {
      if (c[0] === 'Z') { closed = true; continue; }
      if (c[0] === 'C') for (let i = 1; i < 6; i++) {
        const t = i / 6, u = 1 - t, f = (a, b, d, e) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * d + t * t * t * e;
        pts.push({ x: f(at.x, c[1], c[3], c[5]), y: f(at.y, c[2], c[4], c[6]) });
      }
      if (c[0] === 'L') at.c = 1; // straight sides stay straight
      at = { x: c[c.length - 2], y: c[c.length - 1], ...(c[0] === 'L' ? { c: 1 } : {}) }; pts.push(at);
    }
    if (closed && G.dist(pts[0], at) < 0.01) { if (at.c) pts[0].c = 1; pts.pop(); }
    pts.forEach((p, i) => { if ((closed || (i && i < pts.length - 1)) && bendAt(pts, i) > 45) p.c = 1; });
    return { closed, smooth: true, pts: unit(pts) };
  }
  function bendAt(p, i) { // degrees the outline turns at a point
    const n = p.length, a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n], d = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
    return Math.abs(G.deg(Math.atan2(Math.sin(d), Math.cos(d))));
  }
  const localPts = (o, p) => p.pts.map(q => ({ x: q[0] * o.w, y: q[1] * o.h, ...(q[2] ? { c: 1 } : {}) }));
  function along(pts, closed) { const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + G.dist(pts[i - 1], pts[i])); return { s, total: s[s.length - 1] + (closed ? G.dist(pts[pts.length - 1], pts[0]) : 0) }; }
  /** Which points to show as reshape handles: corners first, then the longest gaps. */
  function handlesFor(o, count) { // indexes of the points to show
    const p = asPath(o), pts = localPts(o, p), n = pts.length;
    if (n <= count || (!p.smooth && n <= 12)) return pts.map((_, i) => i);
    const { s, total } = along(pts, p.closed), keep = new Set(p.closed ? [] : [0, n - 1]);
    pts.forEach((q, i) => { if (q.c && bendAt(pts, i) > 40 && keep.size < 12) keep.add(i); });
    if (!keep.size || (!p.closed && keep.size === 2)) { // no corners: spread evenly
      for (let k = 0; k < count; k++) { const d = total * k / (p.closed ? count : count - 1); let b = 0; s.forEach((v, i) => { if (Math.abs(v - d) < Math.abs(s[b] - d)) b = i; }); keep.add(b); }
    } else while (keep.size < count) { // otherwise fill the longest gaps
      let best = -1, far = -1;
      s.forEach((v, i) => { let m = Infinity; for (const k of keep) { const d = Math.abs(v - s[k]); m = Math.min(m, p.closed ? Math.min(d, total - d) : d); } if (m > far) { far = m; best = i; } });
      if (far <= 0) break; keep.add(best);
    }
    return [...keep].sort((a, b) => a - b);
  }
  const spin = (x, y, d) => { const t = G.rad(d), c = Math.cos(t), s = Math.sin(t); return { x: x * c - y * s, y: x * s + y * c }; };
  function pointOn(o, i) { const q = asPath(o).pts[i], v = spin(q[0] * o.w, q[1] * o.h, o.rot); return { x: o.cx + v.x, y: o.cy + v.y }; }
  /** Moves handle j by (dx, dy) on the page. Everything up to the next handles follows softly. */
  function reshape(o, handles, j, dx, dy) {
    const p = asPath(o), pts = localPts(o, p), { s, total } = along(pts, p.closed), m = handles.length, d = spin(dx, dy, -o.rot), h = handles[j];
    const gap = dir => { const k = p.closed ? handles[(j + dir + m) % m] : handles[j + dir]; if (k == null) return 0; const v = (s[k] - s[h]) * dir; return p.closed ? (v + total) % total || total : v; };
    const before = gap(-1), after = gap(1);
    const out = pts.map((q, i) => {
      let w = i === h ? 1 : 0;
      if (!w) {
        let f = s[i] - s[h]; if (p.closed) f = (f + total) % total;
        const back = p.closed ? total - f : -f;
        if (f > 0 && f < after) w = (1 + Math.cos(Math.PI * f / after)) / 2; else if (back > 0 && back < before) w = (1 + Math.cos(Math.PI * back / before)) / 2;
      }
      return { ...q, x: q.x + d.x * w, y: q.y + d.y * w };
    });
    const r = G.pathObj(out, p.closed, p.smooth), v = spin(r.cx, r.cy, o.rot);
    return { ...r, cx: o.cx + v.x, cy: o.cy + v.y, rot: o.rot };
  }
  function toggleCorner(o, i) { const p = asPath(o); return { k: 'path', closed: p.closed, smooth: p.smooth, pts: p.pts.map((q, n) => n === i ? [q[0], q[1], q[2] ? 0 : 1] : q) }; }

  /* ---------- effects ----------
     op: 0.1-1, how solid the whole object is.
     g2 + gd: the fill (or the color of words) blends into g2, a color or 'clear', in direction gd.
     sh: { k: kind, c: color, s: size in page units }. */
  const SHADOWS = { soft: { y: 0.5, blur: 0.5, op: 0.35 }, strong: { y: 0.8, blur: 0.45, op: 0.65 }, crisp: { x: 0.6, y: 0.6, blur: 0, op: 1 }, glow: { blur: 0.7, op: 0.9 } };
  const BLENDS = ['down', 'across', 'corner', 'center'];
  const isOpen = o => isLine(o) || o.k === 'wave' || (o.k === 'path' && !o.closed);
  const canBlend = o => o.k === 'text' || (o.k !== 'image' && !isOpen(o));
  /** A shadow's offset, blur, strength and color in page units. Offsets ignore the turn, so light comes from one side. */
  function shadowOf(o) { // offsets are on the page, so light always comes from the same side
    const d = o.sh && SHADOWS[o.sh.k]; return d ? { x: (d.x || 0) * o.sh.s, y: (d.y || 0) * o.sh.s, blur: d.blur * o.sh.s, op: d.op, c: o.sh.c } : null;
  }
  function cleanEffects(o, c) {
    if (typeof o.op === 'number' && o.op < 1) c.op = fin(o.op, 1, 0.1, 1);
    if (o.g2 === 'clear' || /^#[0-9a-f]{6}$/i.test(o.g2)) { c.g2 = o.g2; c.gd = BLENDS.includes(o.gd) ? o.gd : 'down'; }
    if (o.sh && Object.hasOwn(SHADOWS, o.sh.k)) c.sh = { k: o.sh.k, c: /^#[0-9a-f]{6}$/i.test(o.sh.c) ? o.sh.c : '#000000', s: fin(o.sh.s, 16, 1, 400) };
  }

  /* ---------- the same design on a different page size ---------- */
  /** Scales everything about an object except where it is. */
  function grow(o, k) { // everything about an object except where it is
    o.sw = Math.max(0.5, o.sw * k); if (o.r) o.r *= k; if (o.sh) o.sh.s *= k;
    if (o.k === 'text') { if (o.mw) { o.mw *= k; o.fs0 *= k; } o.fs *= k; measure(o); } else { o.w *= k; o.h *= k; }
  }
  /**
   * The same design on a different page size. Backgrounds and borders fit the new page, bands
   * along an edge keep to that edge, shapes that run off a corner stay there, and what is left
   * (words, logos, buttons) is scaled as blocks, side by side or stacked if that leaves it larger.
   * @returns {Doc & {small: boolean}} a new design; small means some words became hard to read
   */
  function reflow(doc, W, H) {
    const d = JSON.parse(JSON.stringify(doc)), w = d.w, h = d.h, s = Math.min(W / w, H / h), tol = Math.min(w, h) * 0.012;
    const units = [], byGroup = new Map();
    for (const o of d.objs) { if (o.g && byGroup.has(o.g)) byGroup.get(o.g).push(o); else { const u = [o]; units.push(u); if (o.g) byGroup.set(o.g, u); } }
    const free = { x0: 0, y0: 0, x1: w, y1: h }, room = { x0: 0, y0: 0, x1: W, y1: H }, content = [], bands = [], later = [];
    const place = (u, b, cx, cy, k) => u.forEach(o => { const x = (o.cx - b.cx) * k, y = (o.cy - b.cy) * k; grow(o, k); o.cx = cx + x; o.cy = cy + y; });
    const stretch = (u, b, t) => u.forEach(o => { // t: new box; turned or round things are only moved
      const kx = t.w / b.w, ky = t.h / b.h, flat = Math.abs(o.rot % 180) < 0.01, up = Math.abs(o.rot % 180 - 90) < 0.01 || Math.abs(o.rot % 180 + 90) < 0.01;
      const x = t.x + (o.cx - b.x) * kx, y = t.y + (o.cy - b.y) * ky;
      if (o.k === 'text' || o.k === 'arrow' || !(flat || up)) grow(o, Math.min(kx, ky)); else { o.w *= flat ? kx : ky; o.h *= flat ? ky : kx; o.sw = Math.max(0.5, o.sw * s); if (o.r) o.r *= s; if (o.sh) o.sh.s *= s; }
      o.cx = x; o.cy = y;
    });
    // Neighboring bands (such as two waves) move as one.
    for (const [a, d1, lim, c, d2, lim2] of [['x', 'w', w, 'y', 'h', h], ['y', 'h', h, 'x', 'w', w]]) for (let i = 0; i < units.length; i++) for (let j = units.length - 1; j > i; j--) {
      const p = union(units[i]), q = union(units[j]), full = b => b[a] <= tol && b[a] + b[d1] >= lim - tol && b[d2] < lim2 * 0.5;
      if (full(p) && full(q) && Math.max(p[c], q[c]) - Math.min(p[c] + p[d2], q[c] + q[d2]) < lim2 * 0.12) units[i].push(...units.splice(j, 1)[0]);
    }
    const corners = [];
    for (const u of units) {
      const b = union(u), l = b.x, t = b.y, rr = w - b.x - b.w, bb = h - b.y - b.h, solid = u.every(o => ['rect', 'image', 'line', 'wave'].includes(o.k));
      const spanX = l <= tol && rr <= tol, spanY = t <= tol && bb <= tol, off = [l, t, rr, bb].map(v => v < -tol);
      if (solid && b.w > w * 0.85 && b.h > h * 0.8 && u.some(o => o.k !== 'line')) {
        if (Math.min(l, t, rr, bb) > tol) { // an inner border: stay inside it
          free.x0 = Math.max(free.x0, l); free.y0 = Math.max(free.y0, t); free.x1 = Math.min(free.x1, w - rr); free.y1 = Math.min(free.y1, h - bb);
          room.x0 = Math.max(room.x0, l * s); room.y0 = Math.max(room.y0, t * s); room.x1 = Math.min(room.x1, W - rr * s); room.y1 = Math.min(room.y1, H - bb * s);
        }
        later.push(() => stretch(u, b, { x: l * s, y: t * s, w: W - (l + rr) * s, h: H - (t + bb) * s })); // background or border
      } else if (solid && spanY && !spanX && (l <= tol || rr <= tol) && b.w < w * 0.6) { // band down one side
        const nw = b.w * Math.min(W / w, s * 1.6), left = l <= tol, box = { x: left ? 0 : W - nw, y: t * s, w: nw, h: H - (t + bb) * s };
        if (left) { free.x0 = Math.max(free.x0, b.x + b.w); room.x0 = Math.max(room.x0, nw); } else { free.x1 = Math.min(free.x1, b.x); room.x1 = Math.min(room.x1, W - nw); }
        bands.push({ b, box }); later.push(() => stretch(u, b, box));
      } else if (solid && spanX && !spanY && b.h < h * 0.6) { // band across, along the top, bottom or in between
        const nh = b.h * Math.min(H / h, s * 1.6), top = t <= tol, bottom = bb <= h * 0.06 && !top, box = { x: l * s, y: top ? t * s : bottom ? H - nh - bb * s : (b.cy / h) * H - nh / 2, w: W - (l + rr) * s, h: nh };
        if (top) { free.y0 = Math.max(free.y0, b.y + b.h); room.y0 = Math.max(room.y0, box.y + nh); } else if (bottom) { free.y1 = Math.min(free.y1, b.y); room.y1 = Math.min(room.y1, box.y); }
        bands.push({ b, box }); later.push(() => stretch(u, b, box));
      } else if (off.some(Boolean)) { // runs off the page: keep it at the same edge
        corners.push({ u, b, off }); later.push(() => place(u, b, off[0] ? b.cx * s : off[2] ? W - (w - b.cx) * s : b.cx / w * W, off[1] ? b.cy * s : off[3] ? H - (h - b.cy) * s : b.cy / h * H, s));
      } else content.push({ u, b });
    }
    // Things sitting on a band travel with it.
    const loose = content.filter(c => {
      const on = bands.find(({ b }) => c.b.x >= b.x - tol && c.b.y >= b.y - tol && c.b.x + c.b.w <= b.x + b.w + tol && c.b.y + c.b.h <= b.y + b.h + tol); if (!on) return true;
      const k = Math.min(on.box.w / on.b.w, on.box.h / on.b.h); later.push(() => place(c.u, c.b, on.box.x + (c.b.cx - on.b.x) / on.b.w * on.box.w, on.box.y + (c.b.cy - on.b.y) / on.b.h * on.box.h, k)); return false;
    });
    if (loose.length) {
      // Overlapping things (words on a button) belong together.
      const blocks = [];
      const hug = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      const join = parts => { const b = G.bbox(parts.flatMap(p => [{ x: p.b.x, y: p.b.y }, { x: p.b.x + p.b.w, y: p.b.y + p.b.h }])); return { u: parts.flatMap(p => p.u), b }; };
      for (const c of loose) { let m = c, hit; while ((hit = blocks.findIndex(x => hug(x.b, m.b))) >= 0) m = join([m, blocks.splice(hit, 1)[0]]); blocks.push(m); }
      const fw = Math.max(free.x1 - free.x0, 1), fh = Math.max(free.y1 - free.y0, 1), rw = room.x1 - room.x0, rh = room.y1 - room.y0, all = join(blocks).b;
      const fill = G.clamp(Math.max(all.w / fw, all.h / fh), 0.3, 0.92), size = b => Math.min(rw * fill / b.w, rh * fill / b.h);
      let plan = { k: size(all) };
      for (const [c, d1, x, y] of [['cy', 'h', 'x', 'y'], ['cx', 'w', 'y', 'x']]) { // try cutting into two halves
        const sorted = [...blocks].sort((a, b) => a.b[c] - b.b[c]);
        for (let i = 1; i < sorted.length; i++) {
          const A = join(sorted.slice(0, i)), B = join(sorted.slice(i)); if (A.b[y] + A.b[d1] > B.b[y] + 1) continue;
          const across = c === 'cy', gap = 0.07 * Math.max(across ? A.b.w + B.b.w : A.b.h + B.b.h, 1), box = across ? { w: A.b.w + B.b.w + gap, h: Math.max(A.b.h, B.b.h) } : { w: Math.max(A.b.w, B.b.w), h: A.b.h + B.b.h + gap };
          const k = size(box) * (fill < 0.92 ? 0.92 / fill : 1); if (k > plan.k * (plan.A ? 1 : 1.3)) plan = { k, A, B, across, gap, box };
        }
      }
      const k = plan.k, spot = (from, len, lo, hi, nlo, nhi, nlen) => { // keep the same lean to one side, inside the page
        const a = Math.max(from - lo, 0), z = Math.max(hi - from - len, 0), lean = a + z > 1 ? a / (a + z) : 0.5, left = nhi - nlo - nlen; return nlo + left * lean;
      };
      if (plan.A) {
        const { A, B, across, gap, box } = plan, x0 = room.x0 + (rw - box.w * k) / 2, y0 = room.y0 + (rh - box.h * k) / 2;
        const at = (p, x, y) => later.push(() => place(p.u, p.b, x, y, k));
        if (across) { at(A, x0 + A.b.w * k / 2, y0 + box.h * k / 2); at(B, x0 + (A.b.w + gap + B.b.w / 2) * k, y0 + box.h * k / 2); }
        else { at(A, x0 + box.w * k / 2, y0 + A.b.h * k / 2); at(B, x0 + box.w * k / 2, y0 + (A.b.h + gap + B.b.h / 2) * k); }
      } else {
        const open = (len, max) => H / W < h / w * 1.1 ? 1 : Math.min(1.3, Math.max(1, max * fill / (len * k))), ey = open(all.h, rh); // let blocks breathe a little
        const nx = spot(all.x, all.w, free.x0, free.x1, room.x0, room.x1, all.w * k), ny = spot(all.y, all.h, free.y0, free.y1, room.y0, room.y1, all.h * k * (blocks.length > 1 ? ey : 1));
        const spread = blocks.length > 1 ? ey : 1;
        for (const p of blocks) later.push(() => place(p.u, p.b, nx + (p.b.cx - all.x) * k, ny + ((p.b.cy - all.y) * spread) * k, k));
      }
    }
    later.forEach(f => f());
    // A corner shape that was clear of the words must stay clear: shrink it into its corner.
    const touch = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (const { u, b, off } of corners) {
      const clear = content.filter(c => !touch(c.b, b));
      for (let i = 0; i < 12; i++) {
        const now = union(u); if (!clear.some(c => touch(union(c.u), now))) break;
        place(u, now, off[0] ? now.cx * 0.88 : off[2] ? W - (W - now.cx) * 0.88 : now.cx, off[1] ? now.cy * 0.88 : off[3] ? H - (H - now.cy) * 0.88 : now.cy, 0.88);
      }
    }
    d.w = W; d.h = H; d.id = newId();
    d.small = d.objs.some(o => o.k === 'text' && o.fs < Math.min(W, H) * 0.02);
    return d;
  }

  /* ---------- checking files that are opened ---------- */
  const color = (c, d) => c === 'none' || /^#[0-9a-f]{6}$/i.test(c) ? c : d;
  const fin = (v, d, a = -1e5, b = 1e5) => typeof v === 'number' && Number.isFinite(v) ? G.clamp(v, a, b) : d;
  /** Checks one object from an opened file. Unknown fields are dropped; null means unusable. */
  function cleanObj(o) {
    if (!o || !KINDS.includes(o.k)) return null;
    const c = { id: 0, k: o.k, cx: fin(o.cx, 0), cy: fin(o.cy, 0), w: fin(o.w, 10, 0), h: fin(o.h, 10, 0), rot: fin(o.rot, 0),
      stroke: color(o.stroke, '#17212B'), fill: color(o.fill, 'none'), sw: fin(o.sw, 4, 0.5, 200), dash: !!o.dash };
    if (o.r) c.r = fin(o.r, 0, 0);
    if (Number.isInteger(o.g)) c.g = o.g;
    if (o.lock) c.lock = true;
    cleanEffects(o, c);
    if (o.k === 'path') {
      if (!Array.isArray(o.pts)) return null;
      c.pts = o.pts.slice(0, 20000).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map(p => [p[0], p[1], p[2] ? 1 : 0]);
      if (c.pts.length < 2) return null;
      c.closed = !!o.closed; c.smooth = !!o.smooth;
    }
    if (o.k === 'image') { if (!isId(o.img)) return null; c.img = o.img; c.stroke = c.fill = 'none';
      c.ar = fin(o.ar, c.w / (c.h || 1) || 1, 0.01, 100); c.z = fin(o.z, 1, 1, 8); c.fx = fin(o.fx, 0.5, 0, 1); c.fy = fin(o.fy, 0.5, 0, 1); if (MASKS.includes(o.mask)) c.mask = o.mask; }
    if (o.k === 'text') {
      c.text = String(o.text ?? '').slice(0, 5000); c.fs = fin(o.fs, 48, 4, 2000); c.bold = !!o.bold; if (o.al === 'l' || o.al === 'r') c.al = o.al;
      if (o.mw) { c.mw = fin(o.mw, 500, 10); c.fs0 = fin(o.fs0, c.fs, 4, 2000); }
      c.font = Object.hasOwn(FONTS, o.font) ? o.font : 'sans'; measure(c);
    }
    return c;
  }
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  const isId = v => typeof v === 'string' && /^[a-z0-9]{6,24}$/.test(v);
  const picturesIn = d => [...new Set(d.objs.filter(o => o.k === 'image').map(o => o.img))];
  const SAFE_PICTURE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
  /** A design with its pictures included, ready to be saved as a file. */
  function pack(d) { return { ...d, assets: Object.fromEntries(picturesIn(d).filter(i => assets.has(i)).map(i => [i, assets.get(i)])) }; }
  /** Opened file to a checked design, with its pictures stored under fresh ids. */
  function unpack(d) { // opened file -> checked design, with its pictures under fresh ids
    const doc = cleanDoc(d), map = {};
    for (const o of doc.objs) if (o.k === 'image') {
      const src = d.assets && Object.hasOwn(d.assets, o.img) ? d.assets[o.img] : null;
      if (typeof src === 'string' && SAFE_PICTURE.test(src)) { if (!map[o.img]) { map[o.img] = newId(); assets.set(map[o.img], src); } o.img = map[o.img]; }
    }
    doc.objs = doc.objs.filter(o => o.k !== 'image' || assets.has(o.img)); doc.id = newId();
    return doc;
  }
  /** Changes one color everywhere in a design. */
  function recolor(d, from, to) { // change one color everywhere
    for (const k of ['bg', 'bg2']) if (d[k] === from) d[k] = to;
    for (const o of d.objs) { for (const k of ['stroke', 'fill', 'g2']) if (o[k] === from) o[k] = to; if (o.sh?.c === from) o.sh.c = to; }
  }
  /** The colors a design uses, most used first. */
  function colorsIn(d) {
    const n = {}; const count = c => { if (c && c !== 'none') n[c] = (n[c] || 0) + 1; };
    count(d.bg); if (d.bg !== 'none') count(d.bg2); d.objs.forEach(o => { count(o.stroke); if (!isLine(o)) count(o.fill); if (o.g2 !== 'clear' && canBlend(o)) count(o.g2); });
    return Object.keys(n).sort((a, b) => n[b] - n[a]);
  }
  /**
   * Checks a design from storage or a file. Everything that enters the app goes through here,
   * because its values end up in SVG markup.
   * @returns {Doc}
   */
  function cleanDoc(d) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.objs)) throw new Error('not a Evenly Drawn file');
    const objs = d.objs.slice(0, 5000).map(cleanObj).filter(Boolean);
    objs.forEach((o, i) => { o.id = i + 1; });
    return { app: 'evenly-drawn', v: 2, id: isId(d.id) ? d.id : newId(), name: String(d.name || 'My design').slice(0, 80), w: fin(d.w, 1080, 50, 8000), h: fin(d.h, 1080, 50, 8000),
      bg: color(d.bg, '#FFFFFF'), ...(/^#[0-9a-f]{6}$/i.test(d.bg2) ? { bg2: d.bg2, bgd: BLENDS.includes(d.bgd) ? d.bgd : 'down' } : {}), next: Math.max(objs.length, ...objs.map(o => o.g || 0)) + 1, objs };
  }

  return { scaleAll, equalize, canSmooth, isAngular, smoother, SHADOWS, BLENDS, isOpen, canBlend, shadowOf, MASKS, photoBox, isCropped, slidePhoto, reflow, canReshape, asPath, handlesFor, pointOn, reshape, toggleCorner, SAFE_PICTURE, isId, FONTS, FONT_NAMES, assets, newId, pack, unpack, picturesIn, recolor, colorsIn, COLORS, LINES, isLine, outline, toD, bounds, union, measure, make, parse, tidy, cleanDoc, lines };
})();
if (typeof module !== 'undefined') module.exports = Shapes;
