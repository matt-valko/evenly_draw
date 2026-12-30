// The interface. State lives in the variables below; render() draws the page and the side
// panel from it. Buttons carry data-act="name:arg", which runs ACT[name](arg).
// docs/ARCHITECTURE.md has the overview.
(async () => {
await Fonts.load(); // words can only be measured once the fonts are in
const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
// The app was first called Steady Draw. Its storage names stay, or saved designs would seem to vanish.
const store = { get(k) { try { return JSON.parse(localStorage.getItem('steady-draw.' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('steady-draw.' + k, JSON.stringify(v)); return true; } catch { return false; } } };

/* ================= state ================= */
const DEFAULTS = { smooth: 7, eager: 2, mode: 'shapes', slop: 10, repeat: 250, join: 500, noHold: false, snap: true, size: 1, penOnly: false, lens: false, power: 3, brand: [], font: 'modern' };
const set = { ...DEFAULTS, ...store.get('settings') };
set.brand = (Array.isArray(set.brand) ? set.brand : []).filter(c => /^#[0-9A-F]{6}$/i.test(c)).slice(0, 10);
if (!Object.hasOwn(Shapes.FONTS, set.font)) set.font = 'modern';
const blank = (w = 1080, h = 1080) => Shapes.cleanDoc({ w, h, objs: [] });
let doc; try { doc = Shapes.cleanDoc(store.get('doc')); } catch { doc = blank(); }
let tool = 'draw', sel = new Set(), area = null, corner = null, made = null, last = null, mirror = false, guides = [];
let style = { stroke: '#17212B', fill: 'none', sw: 6, dash: false };
let gen = { shape: null, count: 1, arrange: 'auto', gap: 0.2, stretch: false, style: {} };
let view = { x: 0, y: 0, z: 1 }, g = null, note = null;
let hist = [JSON.stringify(doc)], at = 0;
const picked = () => doc.objs.filter(o => sel.has(o.id));

/** Records an undo step and saves, if anything changed. */
function commit() {
  const s = JSON.stringify(doc);
  if (s === hist[at]) return;
  hist = hist.slice(0, at + 1); hist.push(s); if (hist.length > 200) hist.shift();
  at = hist.length - 1; save();
}
const known = new Set(); // designs already in the library
function save() {
  if (!store.set('doc', doc)) say('This browser could not auto-save. Use “Save this design” under My designs.');
  if (Library.ready && (doc.objs.length || known.has(doc.id))) { known.add(doc.id); Library.put('designs', { id: doc.id, t: Date.now(), doc: JSON.parse(JSON.stringify(doc)) }).catch(e => say('Auto-save to My designs failed. ' + e.message)); }
}
/** Shows another design. Undo steps back to whatever was open before. */
function openDoc(d, message) { // undo steps back to whatever was open before
  doc = d; fx = null; sel.clear(); area = made = last = corner = null; swapFrom = null; tool = d.objs.length ? 'select' : 'draw';
  if ($('dlg').open) $('dlg').close(); fit(); done(message);
}
function travel(d) {
  if (at + d < 0 || at + d >= hist.length) return;
  at += d; const size = doc.w + 'x' + doc.h; doc = JSON.parse(hist[at]); save();
  sel = new Set(picked().filter(o => !o.lock).map(o => o.id)); if (bend) bend.idx = null; made = last = null;
  say(d < 0 ? 'Undone.' : 'Put back.'); if (size !== doc.w + 'x' + doc.h) fit(); render();
}
function add(geom, st = style, index) {
  const o = { ...st, ...geom, id: doc.next++ };
  if (geom.noFill) { o.fill = 'none'; delete o.noFill; }
  if (o.k !== 'image' && o.stroke === 'none' && (o.fill === 'none' || Shapes.isLine(o) || o.k === 'wave' || (o.k === 'path' && !o.closed))) o.stroke = o.fill === 'none' ? '#17212B' : o.fill;
  index == null ? doc.objs.push(o) : doc.objs.splice(index, 0, o);
  return o;
}
function say(text, chips = []) {
  $('say').textContent = text;
  $('chips').innerHTML = chips.map(c => `<button data-act="${esc(c.act)}" aria-pressed="${!!c.on}">${esc(c.label)}</button>`).join('');
}

/* ================= drawing the screen ================= */
const ICON = {
  draw: 'M4 20c4-14 9 6 16-14M3 21l2-1', area: 'M4 4h4M12 4h4M20 4v4M20 12v4M4 8v4M4 16v4h4M12 20h3M19 17v6M16 20h6', select: 'M6 3l12 10h-6l-3 7z', text: 'M5 6V4h14v2M12 4v16M9 20h6',
  hand: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3', undo: 'M8 5L3 10l5 5M3 10h11a6 6 0 010 12h-3', redo: 'M16 5l5 5-5 5M21 10H10a6 6 0 000 12h3',
  picture: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h1', steady: 'M3 12h3l2-6 3 12 3-9 2 3h5', help: 'M9 9a3 3 0 115 2c-1 1-2 1.500-2 3M12 18v.1',
  mic: 'M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3M6 11a6 6 0 0012 0M12 17v4',
};
const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;
const TOOLS = [['draw', 'Draw'], ['area', 'Make in area'], ['select', 'Select'], ['text', 'Text'], ['hand', 'Move page']];

/** Redraws everything from the current state. During a drag, renderStage alone is enough. */
function render() { renderStage(); renderChrome(); renderPanel(); }
function hitSVG(o) {
  const tf = `translate(${o.cx} ${o.cy}) rotate(${o.rot})`, d = o.k === 'text' ? `M${-o.w / 2} ${-o.h / 2}h${o.w}v${o.h}h${-o.w}z` : Shapes.toD(Shapes.outline(o));
  return `<path class="hit" data-id="${o.id}" transform="${tf}" d="${d}" stroke-width="${Math.max(o.sw, 36 / view.z)}"/>`;
}
function renderStage() {
  $('canvas').dataset.tool = tool; $('canvas').classList.toggle('lensed', !!set.lens); if (!set.lens && lens) hideLens();
  $('world').setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.z})`);
  $('page').innerHTML = Exporter.pageSVG(doc.bg === 'none' ? { ...doc, bg: '#FFFFFF', bg2: null } : doc, ` stroke="#8A94A0" stroke-width="${1 / view.z}"`);
  $('objs').innerHTML = doc.objs.map(o => `<g>${hitSVG(o)}${Exporter.objSVG(o)}</g>`).join('');
  const c = cropping(), src = c && Shapes.assets.get(c.img), b = c && Shapes.photoBox(c); // the hidden part of the photo shows faintly
  $('ghost').innerHTML = src ? `<image transform="translate(${c.cx} ${c.cy}) rotate(${c.rot})" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" preserveAspectRatio="none" opacity=".3" xlink:href="${src}"/>` : '';
  renderOver();
}
const toScreen = p => ({ x: p.x * view.z + view.x, y: p.y * view.z + view.y });
const turn = (x, y, d) => { const r = Geo.rad(d), c = Math.cos(r), s = Math.sin(r); return { x: x * c - y * s, y: x * s + y * c }; };
function frame() { // the box that the handles belong to
  const p = picked(); if (!p.length) return null;
  if (p.length === 1) return p[0];
  const b = Shapes.union(p); return { cx: b.cx, cy: b.cy, w: b.w, h: b.h, rot: 0, k: 'many' };
}
let bend = null; // reshaping: { id, n: how many points, idx: which, on: the chosen one }
function bending() { // the shape being reshaped, or null as soon as it is no longer the one selected
  const o = bend && tool === 'select' && sel.size === 1 && sel.has(bend.id) && doc.objs.find(q => q.id === bend.id);
  if (!o || !Shapes.canReshape(o)) { bend = null; return null; }
  bend.idx ||= Shapes.handlesFor(o, bend.n); bend.on = Math.min(bend.on, bend.idx.length - 1); return o;
}
let crop = null; // the id of the picture being cropped
function cropping() {
  const o = crop && tool === 'select' && sel.size === 1 && sel.has(crop) && doc.objs.find(q => q.id === crop && q.k === 'image');
  if (!o) crop = null; return o || null;
}
function knobs() {
  if (tool === 'area' && area) {
    const { x, y, w, h } = area;
    return [[0, 0], [.5, 0], [1, 0], [1, .5], [1, 1], [.5, 1], [0, 1], [0, .5]].filter(([a, b]) => (w * view.z > 170 || a !== .5) && (h * view.z > 170 || b !== .5))
      .map(([a, b]) => ({ id: `area:${a}:${b}`, ...toScreen({ x: x + w * a, y: y + h * b }) }));
  }
  const b = bending();
  if (b) return bend.idx.map((i, j) => ({ id: 'bend:' + j, on: j === bend.on, ...toScreen(Shapes.pointOn(b, i)) }));
  const f = tool === 'select' && frame(); if (!f) return [];
  const c = toScreen({ x: f.cx, y: f.cy }), w = f.w * view.z / 2, h = f.h * view.z / 2;
  const put = (id, x, y) => { const p = turn(x, y, f.rot); return { id, x: c.x + p.x, y: c.y + p.y }; };
  if (Shapes.isLine(f)) return [put('end:-1', -w - 12, 0), put('end:1', w + 12, 0)];
  const m = 20; // handles sit just outside, so they never cover a small shape
  return [put('size:-1:-1', -w - m, -h - m), put('size:1:-1', w + m, -h - m), put('size:1:1', w + m, h + m), put('size:-1:1', -w - m, h + m), ...(f.k === 'many' || cropping() ? [] : [put('turn', 0, -h - m - 44)])];
}
function renderOver() {
  let s = guides.map(q => { const a = toScreen(q.x != null ? { x: q.x, y: 0 } : { x: 0, y: q.y }), b = toScreen(q.x != null ? { x: q.x, y: doc.h } : { x: doc.w, y: q.y }); return `<line class="guide" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`; }).join('');
  if (tool === 'area' && area) { const a = toScreen(area); s += `<rect class="area" x="${a.x}" y="${a.y}" width="${area.w * view.z}" height="${area.h * view.z}"/>`; }
  if (corner) { const c = toScreen(corner); s += `<circle class="knob" cx="${c.x}" cy="${c.y}" r="12"/>`; }
  if (g?.marquee) { const a = toScreen(g.marquee); s += `<rect class="area" x="${a.x}" y="${a.y}" width="${g.marquee.w * view.z}" height="${g.marquee.h * view.z}"/>`; }
  if (tool === 'select' && !bending()) for (const o of picked()) {
    const c = toScreen({ x: o.cx, y: o.cy }), w = o.w * view.z + 12, h = o.h * view.z + 12;
    s += `<rect class="box" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" transform="translate(${c.x} ${c.y}) rotate(${o.rot})"/>`;
  }
  if (!g?.hideKnobs) s += knobs().map(k => `<circle class="grab" data-h="${k.id}" cx="${k.x}" cy="${k.y}" r="27"/><circle class="knob${k.on ? ' on' : ''}" cx="${k.x}" cy="${k.y}" r="${k.id === 'turn' ? 14 : 11}"${k.id === 'turn' ? ' stroke-dasharray="6 5"' : ''}/>`).join('');
  $('over').innerHTML = s;
}
function keepFocus(el, html) { // rebuilding a panel must not lose the keyboard position
  const a = document.activeElement, key = el.contains(a) && (a.dataset.act || a.dataset.in), top = el.scrollTop;
  el.innerHTML = html; el.scrollTop = top;
  if (key) [...el.querySelectorAll('[data-act],[data-in]')].find(b => (b.dataset.act || b.dataset.in) === key)?.focus({ preventScroll: true });
}
function renderChrome() {
  document.documentElement.dataset.size = set.size;
  keepFocus($('top'), `<input data-in="name" aria-label="Design name" value="${esc(doc.name)}" maxlength="80">
    <button data-act="undo" ${at ? '' : 'disabled'}>${icon('undo')}Undo</button><button data-act="redo" ${at < hist.length - 1 ? '' : 'disabled'}>${icon('redo')}Redo</button><span class="sp"></span>
    <button data-act="zoom:0.8" aria-label="Zoom out">−</button><output>${Math.round(view.z * 100)}%</output><button data-act="zoom:1.25" aria-label="Zoom in">+</button><button data-act="fit">Fit</button><button data-act="flip:lens" aria-pressed="${set.lens}">Magnifier</button><span class="sp"></span>
    <button data-act="dlg:new">New</button><button data-act="dlg:designs">My designs</button><button data-act="dlg:copy">Make a copy</button><button data-act="dlg:template">Save as template</button><button class="go" data-act="dlg:export">Export</button>`);
  keepFocus($('tools'), TOOLS.map(([id, l]) => `<button data-act="tool:${id}" aria-pressed="${tool === id}">${icon(id)}${l}</button>`).join('') + `<button data-act="picture">${icon('picture')}Picture</button><button data-act="dlg:steady">${icon('steady')}Steadiness</button><button data-act="dlg:help">${icon('help')}Help</button>`);
}

/* ================= side panel ================= */
const btn = (act, label, extra = '') => `<button data-act="${act}" ${extra}>${label}</button>`;
const opt = (act, label, on, cls = '') => btn(act, label, `aria-pressed="${!!on}" class="${cls}"`);
const step = (key, label, val) => `<div class="step"><span>${label}</span>${btn('step:' + key + ':-1', '−', `aria-label="${label}: less"`)}<b>${val}</b>${btn('step:' + key + ':1', '+', `aria-label="${label}: more"`)}</div>`;
const toggle = (key, label, on) => `<button class="switch" role="switch" data-act="flip:${key}" aria-checked="${!!on}">${label}</button>`;
function swatches(key, value, none) {
  const known = Object.entries(Shapes.COLORS).filter(([n]) => n !== 'grey');
  const custom = value !== 'none' && !known.some(([, c]) => c === value) && !set.brand.includes(value);
  return `<div class="sw">${none ? `<button data-act="color:${key}:none" aria-pressed="${value === 'none'}">None</button>` : ''}${known.map(([n, c]) => `<button data-act="color:${key}:${c}" style="--c:${c}" aria-label="${n}" title="${n}" aria-pressed="${value === c}"></button>`).join('')}
    <label ${custom ? `style="background:${value};outline:4px solid var(--ink);outline-offset:2px"` : ''}>${custom ? '' : 'Other'}<input type="color" data-in="color:${key}" value="${value === 'none' ? '#2447D6' : value}" aria-label="Other color"></label></div>
    <div class="brand">${set.brand.map(c => `<button data-act="color:${key}:${c}" style="--c:${c}" aria-label="My color ${c}" aria-pressed="${value === c}"></button>`).join('')}${custom && !set.brand.includes(value) && set.brand.length < 10 ? btn('brandAdd:' + value, 'Keep as my color') : ''}${btn('dlg:brand', 'My colors and font')}</div>`;
}
function styleSection(o) {
  const textOnly = o.k === 'text';
  return `<h3>${textOnly ? 'Text color' : 'Line color'}</h3>${swatches('stroke', o.stroke, !textOnly)}
    ${textOnly ? '' : `<h3>Fill color</h3>${swatches('fill', o.fill, true)}<h3>Line</h3>${step('sw', 'Thickness', Math.round(o.sw))}${toggle('dash', 'Dashed', o.dash)}`}`;
}
const MAKE = [['hline', 'Lines'], ['vline', 'Upright lines'], ['diagonal', 'Slanted lines'], ['arrow', 'Arrow'], ['wave', 'Wave'], ['table', 'Table'], ['rectangle', 'Rectangle'], ['rounded', 'Rounded box'], ['square', 'Square'], ['circle', 'Circle'], ['oval', 'Oval'], ['triangle', 'Triangle'],
  ['diamond', 'Diamond'], ['pentagon', 'Pentagon'], ['hexagon', 'Hexagon'], ['octagon', 'Octagon'], ['star', 'Star'], ['heart', 'Heart'], ['bubble', 'Speech bubble'], ['frame', 'Border'], ['rays', 'Rays'], ['rings', 'Rings']];
const FIRST = { hline: 3, vline: 3, diagonal: 5, table: 9, rays: 12, rings: 4 };
const thumbs = {};
const thumb = s => thumbs[s] ||= `<svg viewBox="0 0 40 40" aria-hidden="true">${Shapes.make({ shape: s, count: FIRST[s] || 1 }, { x: 4, y: s === 'rectangle' || s === 'rounded' || s === 'oval' ? 9 : 4, w: 32, h: s === 'rectangle' || s === 'rounded' || s === 'oval' ? 22 : 32 }).map(o => Exporter.objSVG({ stroke: '#17212B', fill: 'none', sw: 2.5, ...o })).join('')}</svg>`;
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
const mic = to => Speech ? `<button data-act="mic:${to}">${icon('mic')}Speak</button>` : '';

function renderPanel() {
  let h = '';
  if (tool === 'draw') h = `<h2>Draw</h2><p class="hint">${set.noHold ? 'Click once to start, move, then click again to finish.' : 'Draw freely. The shake is removed when you lift.'}</p>
    <h3>Help me with</h3><div class="grid2">${opt('mode:shapes', 'Shapes and smoothing', set.mode === 'shapes')}${opt('mode:smooth', 'Smoothing only', set.mode === 'smooth')}</div>
    <h3>Steadying</h3>${step('smooth', 'Smoothing', set.smooth)}${toggle('mirror', 'Mirror left and right', mirror)}${toggle('noHold', 'Draw without holding', set.noHold)}${styleSection(style)}`;
  else if (tool === 'area') h = areaPanel();
  else if (tool === 'text') h = `<h2>Text</h2><p class="hint">Tap the page where the words should go.</p>${btn('textMiddle', 'Put text in the middle', 'class="go" style="width:100%"')}`;
  else if (tool === 'hand') h = `<h2>Move page</h2><p class="hint">Drag the page, or use these buttons. Zooming in makes your hand movements count for less.</p><div class="pad">${btn('pan:0:1', '↑', 'aria-label="Look up"')}${btn('pan:1:0', '←', 'aria-label="Look left"')}${btn('fit', 'Fit', 'style="font-size:1rem"')}${btn('pan:-1:0', '→', 'aria-label="Look right"')}${btn('pan:0:-1', '↓', 'aria-label="Look down" style="grid-column:2"')}</div>`;
  else h = selectPanel();
  keepFocus($('panel'), h);
}
function areaPanel() {
  const inside = area ? within(area).length : 0;
  const places = `<h3>Or choose a place</h3><div class="grid3">${[['all', 'Whole page'], ['top', 'Top half'], ['bottom', 'Bottom half'], ['mid', 'Middle'], ['left', 'Left half'], ['right', 'Right half']].map(([k, l]) => btn('place:' + k, l)).join('')}</div>`;
  if (!area) return `<h2>Make in area</h2><p class="hint">Mark where you want something: drag a box, or tap two opposite corners.</p>${places}`;
  return `<h2>What should go here?</h2>
    <form data-form="ask"><input class="field" data-in="ask" id="ask" aria-label="Describe what to make" placeholder="3 red circles in a row" autocomplete="off" value="${esc(askText)}"><div class="row" style="margin-top:.5rem"><button class="go" type="submit" data-act="ask">Make it</button>${mic('ask')}</div></form>
    ${made ? `<h3>Adjust what I made</h3>${step('count', 'How many', gen.count)}${step('gap', 'Space between', Math.round(gen.gap * 10))}<div class="grid2">${[['auto', 'Best fit'], ['row', 'Row'], ['column', 'Column'], ['grid', '3 by 3']].map(([k, l]) => opt('arrange:' + k, l, gen.arrange === k)).join('')}</div>${toggle('stretch', 'Stretch to fill', gen.stretch)}<div class="row">${btn('keep', 'Keep and add more', 'class="go"')}${btn('done', 'Finish')}</div>` : ''}
    <h3>Or pick one</h3><div class="grid3">${MAKE.map(([k, l]) => opt('make:' + k, thumb(k) + l, made && gen.shape === k, 'tile')).join('')}</div>
    <div style="margin-top:.5rem">${btn('picture', icon('picture') + 'Put a picture here', 'style="width:100%"')}</div>
    ${inside ? `<h3>Already in this area: ${inside}</h3><div class="row">${btn('tidyArea', 'Tidy these up')}${btn('pickArea', 'Select them')}</div>` : ''}
    ${places}<div class="row" style="margin-top:.5rem">${btn('clearArea', 'Remove the area')}</div>${styleSection({ ...style, ...gen.style })}`;
}
const SIZES = [['Square post', 1080, 1080], ['Tall post', 1080, 1350], ['Tall story', 1080, 1920], ['Wide banner', 1600, 900], ['A4 page', 794, 1123], ['Letter page', 816, 1056], ['Business card', 1050, 600], ['Wide cover', 1500, 500], ['Slide', 1920, 1080]];
const nameOf = o => o.k === 'text' ? `“${o.text.split('\n')[0].slice(0, 20)}”` : { image: 'picture', line: 'line', arrow: 'arrow', rect: 'box', ellipse: 'circle', heart: 'heart', bubble: 'speech bubble', wave: 'wave' }[o.k] || 'shape';
let fx = null; // what is being adjusted: shadow, blend, clear, calm (smoothing) or equal
let equalTo = 'avg', calm = null, calmBack = false;
/** The smoothing session for the selection. It always starts from the originals, so it can be turned down again. */
function calming(p) { // smoothing always starts from the originals, so it can be turned down again
  const sig = JSON.stringify(p);
  if (calm?.sig !== sig) { const base = new Map(p.map(o => [o.id, JSON.parse(JSON.stringify(o))])); calm = { base, sig, level: 0, keep: p.some(o => Shapes.canSmooth(o) && !Shapes.isAngular(o)) }; }
  return calm;
}
/** Sets the smoothing level or corner choice for the selection. */
function calmTo(level, keep) {
  const p = picked(), c = calming(p); c.level = Geo.clamp(level ?? c.level, 0, 10); c.keep = keep ?? c.keep;
  p.forEach(o => { const to = JSON.parse(JSON.stringify(Shapes.smoother(c.base.get(o.id), c.level, c.keep))); for (const k of Object.keys(o)) delete o[k]; Object.assign(o, to); });
  c.sig = JSON.stringify(picked()); done(c.level ? 'Smoothed. Not right? Change the amount on the right.' : 'Smoothing is off for this.');
}
const paintOf = o => o.k === 'text' ? (o.stroke === 'none' ? '#17212B' : o.stroke) : o.fill === 'none' ? (o.stroke === 'none' ? '#2447D6' : o.stroke) : o.fill;
function effectPanel(p) {
  const end = `<div style="margin-top:1.35rem">${btn('fxDone', 'Finish', 'class="go wide"')}</div>`, o = p[0];
  const demo = more => `<svg viewBox="0 0 40 40" aria-hidden="true">${Exporter.objSVG({ k: 'rect', r: 4, cx: 19, cy: 19, w: 24, h: 24, rot: 0, sw: 1.5, stroke: 'none', fill: '#2447D6', ...more })}</svg>`;
  if (fx === 'calm') {
    const c = calming(p), can = p.filter(Shapes.canSmooth);
    if (!can.length) return `<h2>Smooth</h2><p>There is nothing to smooth here. Lines, circles, words and pictures are already smooth.</p>${end}`;
    return `<h2>Smooth</h2><p class="hint">Takes the shake out of anything already on the page. Turn it down again if it goes too far.</p>${step('calm', 'Smoothing', c.level)}<div class="grid2">${[[0, 'Off'], [3, 'A little'], [6, 'Medium'], [10, 'A lot']].map(([k, l]) => opt('calmAt:' + k, l, c.level === k)).join('')}</div>
      <h3>Corners</h3><div class="grid2">${opt('calmKeep:1', 'Keep sharp', c.keep)}${opt('calmKeep:0', 'Round them', !c.keep)}</div>${c.keep && can.every(o => Shapes.isAngular(c.base.get(o.id))) ? '<p>This has straight sides, so only its corners can be smoothed. Choose “Round them”.</p>' : ''}${end}`;
  }
  if (fx === 'equal') {
    if (p.length < 2) return `<h2>Make equal</h2><p class="hint">Select two or more things to match them with each other.</p><div class="grid2">${['text', 'line', 'arrow', 'image'].includes(o.k) ? '' : btn('even:square', 'Same width and height')}${btn('even:level', 'Straighten')}</div>${end}`;
    return `<h2>Make equal</h2><p class="hint">Makes uneven things match.</p>${btn('equal:all', 'Everything', 'class="go wide"')}
      <h3>Match to the</h3><div class="grid3">${[['avg', 'Average'], ['big', 'Biggest'], ['small', 'Smallest']].map(([k, l]) => opt('equalTo:' + k, l, equalTo === k)).join('')}</div>
      <h3>Just one thing</h3><div class="grid2">${[['size', 'Size'], ['sw', 'Line thickness'], ['w', 'Width'], ['h', 'Height'], ['rot', 'Angle']].map(([k, l]) => btn('equal:' + k, l)).join('')}</div>
      <h3>Gaps between them</h3><div class="grid2">${btn('equal:x', 'Gaps across')}${btn('equal:y', 'Gaps down')}</div>${end}`;
  }
  if (fx === 'clear') {
    const v = Math.round((1 - (o.op ?? 1)) * 100);
    return `<h2>See-through</h2><p class="hint">Lets what is behind show through.</p>${step('op', 'See-through', v + '%')}<div class="grid2">${[[0, 'Solid'], [25, 'A little'], [50, 'Half'], [75, 'Mostly']].map(([k, l]) => opt('op:' + k, l, v === k)).join('')}</div>${end}`;
  }
  if (fx === 'shadow') {
    const s = p.find(q => q.sh)?.sh;
    return `<h2>Shadow</h2><p class="hint">Helps words and shapes stand out from what is behind them.</p><div class="grid3">${[['none', 'None'], ['soft', 'Soft'], ['strong', 'Strong'], ['crisp', 'Crisp'], ['glow', 'Glow']].map(([k, l]) => opt('shade:' + k, demo(k === 'none' ? {} : { sh: { k, c: k === 'glow' ? '#F07818' : '#17212B', s: 6 } }) + l, (s?.k || 'none') === k, 'tile')).join('')}</div>
      ${s ? `<h3>Size</h3>${step('shs', 'Size', Math.round(s.s))}<h3>Shadow color</h3>${swatches('shc', s.c)}` : ''}${end}`;
  }
  const t = p.length ? p.find(q => q.g2 && Shapes.canBlend(q)) || p.find(Shapes.canBlend) : { page: true, paint: doc.bg === 'none' ? '#FFFFFF' : doc.bg, g2: doc.bg2, gd: doc.bgd };
  if (!t) return `<h2>Blend</h2><p>Lines and pictures cannot be blended. Select a filled shape or some words.</p>${end}`;
  const from = t.page ? t.paint : paintOf(t), dir = t.gd || 'down';
  return `<h2>${t.page ? 'Blend the page' : 'Blend'}</h2><p class="hint">One color runs smoothly into another.</p>
    <h3>Second color</h3>${swatches('g2', t.g2 && t.g2 !== 'clear' ? t.g2 : 'none')}${t.page ? '' : `<div style="margin-top:.5rem">${opt('blendTo:clear', 'Fade away to nothing', t.g2 === 'clear', 'wide')}</div>`}
    ${t.g2 ? `<h3>Direction</h3><div class="grid2">${[['down', 'Down'], ['across', 'Across'], ['corner', 'Corner to corner'], ['center', 'From the center']].map(([k, l]) => opt('blendDir:' + k, demo({ fill: from, g2: t.g2, gd: k }) + l, dir === k, 'tile')).join('')}</div>
      <div class="row" style="margin-top:.5rem">${t.g2 === 'clear' ? '' : btn('blendSwap', 'Swap the colors')}${btn('blendTo:none', 'Remove blend')}</div><h3>First color</h3>${swatches('g1', from)}` : ''}${end}`;
}
function selectPanel() {
  const p = picked(), n = p.length, b = bending();
  if (fx && !b && !cropping() && (n || fx === 'blend')) return effectPanel(p);
  fx = null;
  if (b) return `<h2>Reshape</h2><p class="hint">Drag a round point, or tap one and use the arrows. The line next to it follows.</p>
    ${step('points', 'Points', bend.idx.length)}<h3>Move the yellow point</h3><div class="pad">${btn('nudge:0:-1', '↑', 'aria-label="Move point up"')}${btn('nudge:-1:0', '←', 'aria-label="Move point left"')}${btn('point:1', 'Next', 'style="font-size:1rem" aria-label="Next point"')}${btn('nudge:1:0', '→', 'aria-label="Move point right"')}${btn('nudge:0:1', '↓', 'aria-label="Move point down" style="grid-column:2"')}</div>
    ${Shapes.asPath(b).smooth ? `<div style="margin-top:.5rem">${opt('corner', 'Sharp corner here', Shapes.asPath(b).pts[bend.idx[bend.on]][2], 'wide')}</div>` : ''}<div style="margin-top:1.35rem">${btn('bendDone', 'Finish reshaping', 'class="go wide"')}</div>`;
  if (!n) {
    const words = doc.objs.filter(q => q.k === 'text'), pics = doc.objs.filter(q => q.k === 'image'), colors = Shapes.colorsIn(doc).slice(0, 12);
    if (!colors.includes(swapFrom)) swapFrom = null;
    return `<h2>${doc.objs.length ? 'Quick changes' : 'Select'}</h2><p class="hint">Change things here without touching the page, or tap near anything on the page to pick it.</p>
      ${words.length ? `<h3>Words</h3>${words.slice(0, 40).map((q, i) => `<textarea class="quick" data-in="words:${q.id}" rows="${Math.min(4, q.text.split('\n').length)}" aria-label="Words ${i + 1}">${esc(q.text)}</textarea>`).join('')}` : ''}
      ${pics.length ? `<h3>Pictures</h3>${pics.slice(0, 12).map((q, i) => btn('replace:' + q.id, 'Replace picture ' + (i + 1), 'style="width:100%;margin-bottom:.5rem"')).join('')}` : ''}
      ${colors.length ? `<h3>Change a color everywhere</h3><div class="sw">${colors.map(c => `<button data-act="swap:${c}" style="--c:${c}" aria-label="Change ${c}" aria-pressed="${c === swapFrom}"></button>`).join('')}</div>${swapFrom ? `<h3>Change it to</h3>${swatches('swap', swapFrom)}` : ''}` : ''}
      ${doc.objs.some(q => q.lock) ? `<h3>Locked items</h3>${doc.objs.filter(q => q.lock).slice(0, 20).map(q => btn('unlock:' + q.id, 'Unlock ' + esc(nameOf(q)), 'class="wide"')).join('')}${doc.objs.filter(q => q.lock).length > 1 ? btn('unlock:all', 'Unlock everything', 'class="wide"') : ''}` : ''}
      <h3>Pick items</h3><div class="grid2">${btn('all', 'Select all', doc.objs.length ? '' : 'disabled')}${btn('next:1', 'Next item', doc.objs.length ? '' : 'disabled')}</div><h3>Page color</h3>${swatches('bg', doc.bg, true)}<div style="margin-top:.5rem">${btn('fx:blend', 'Blend the page into a second color', 'class="wide"')}</div>`;
  }
  const c = cropping();
  if (c) return `<h2>Crop picture</h2><p class="hint">Drag the photo to choose what shows, or use the arrows. The faint part is hidden.</p>
    ${step('photo', 'Zoom', Math.round((c.z || 1) * 100) + '%')}<h3>Move the photo</h3><div class="pad">${btn('nudge:0:-1', '↑', 'aria-label="Move photo up"')}${btn('nudge:-1:0', '←', 'aria-label="Move photo left"')}${btn('cropMid', 'Center', 'style="font-size:1rem"')}${btn('nudge:1:0', '→', 'aria-label="Move photo right"')}${btn('nudge:0:1', '↓', 'aria-label="Move photo down" style="grid-column:2"')}</div>
    <div style="margin-top:1rem">${btn('cropDone', 'Finish cropping', 'class="go wide"')}</div>
    <h3>Shape</h3><div class="grid3">${[['none', 'Plain', 'rectangle'], ['rounded', 'Rounded', 'rounded'], ...['circle', 'heart', 'star', 'hexagon', 'triangle', 'diamond'].map(k => [k, k[0].toUpperCase() + k.slice(1), k])].map(([k, l, t]) => opt('mask:' + k, thumb(t) + l, (c.mask || 'none') === k, 'tile')).join('')}</div>
    <h3>Proportions</h3><div class="grid3">${[['photo', 'Whole photo'], ['1:1', 'Square'], ['4:3', 'Wide 4:3'], ['16:9', 'Wide 16:9'], ['3:4', 'Tall 3:4'], ['9:16', 'Tall 9:16']].map(([k, l]) => btn('ratio:' + k, l)).join('')}</div>
    <h3>Frame</h3>${step('w', 'Width', Math.round(c.w))}${step('h', 'Height', Math.round(c.h))}`;
  const o = p[0], many = n > 1, grouped = p.some(q => q.g);
  return `<h2>${many ? n + ' items' : { text: 'Text', line: 'Line', arrow: 'Arrow', image: 'Picture' }[o.k] || 'Shape'} selected</h2>
    ${!many && o.k === 'text' ? `<textarea data-in="text" id="textbox" rows="3" aria-label="Your words">${esc(o.text)}</textarea><div class="row" style="margin:.5rem 0">${mic('text')}${opt('bold', 'Bold', o.bold)}</div><div class="grid3">${Object.entries(Shapes.FONT_NAMES).map(([k, l]) => btn('font:' + k, l, `aria-pressed="${o.font === k}" style='font-family:${Shapes.FONTS[k]};font-weight:400'`)).join('')}</div><div class="grid3" style="margin-top:.5rem">${[['l', 'Left'], ['c', 'Center'], ['r', 'Right']].map(([k, l]) => opt('al:' + k, l, (o.al || 'c') === k)).join('')}</div>` : ''}
    ${!many && o.k === 'image' ? `<div class="row">${btn('crop', 'Crop', 'class="go"')}${btn('replace:' + o.id, 'Replace picture')}${btn('cover', 'Fill the page')}</div>` : ''}
    <div class="grid2" style="margin-top:.5rem">${btn('copy', 'Duplicate')}${btn('delete', 'Delete', 'class="stop"')}${btn('next:1', 'Next item')}${btn('lock', 'Lock in place')}</div>
    <h3>Clean up</h3><div class="grid2">${p.some(Shapes.canSmooth) ? btn('fx:calm', 'Smooth') : ''}${btn('fx:equal', 'Make equal')}${btn('tidy', 'Tidy up')}${!many && Shapes.canReshape(o) ? btn('reshape', 'Reshape') : ''}</div>
    <h3>Move</h3><div class="pad">${btn('nudge:0:-1', '↑', 'aria-label="Move up"')}${btn('nudge:-1:0', '←', 'aria-label="Move left"')}${btn('center', 'Center', 'style="font-size:1rem"')}${btn('nudge:1:0', '→', 'aria-label="Move right"')}${btn('nudge:0:1', '↓', 'aria-label="Move down" style="grid-column:2"')}</div>
    <h3>Size and turn</h3>${step('scale', 'Size', Math.round(frame().w))}${!many && !Shapes.isLine(o) && o.k !== 'text' && o.k !== 'image' ? step('w', 'Width', Math.round(o.w)) + step('h', 'Height', Math.round(o.h)) : ''}${many ? '' : step('rot', 'Turn', Math.round(((o.rot % 360) + 360) % 360) + '°')}
    ${o.k === 'image' && !many ? '' : styleSection(p.find(q => q.k !== 'image') || o)}
    <h3>Effects</h3><div class="grid3">${opt('fx:shadow', 'Shadow', p.some(q => q.sh))}${p.some(Shapes.canBlend) ? opt('fx:blend', 'Blend', p.some(q => q.g2)) : ''}${opt('fx:clear', 'See-through', p.some(q => q.op < 1))}</div>
    ${many ? `<h3>Line up</h3><div class="grid3">${[['l', 'Left'], ['c', 'Center'], ['r', 'Right'], ['t', 'Top'], ['m', 'Middle'], ['b', 'Bottom']].map(([k, l]) => btn('align:' + k, l)).join('')}</div><div class="grid2" style="margin-top:.5rem">${btn('spread:x', 'Space across', n > 2 ? '' : 'disabled')}${btn('spread:y', 'Space down', n > 2 ? '' : 'disabled')}</div>` : ''}
    <h3>Order</h3><div class="grid2">${btn('front', 'Bring to front')}${btn('back', 'Send to back')}${btn('piece', many ? 'Save these as a template' : 'Save this as a template', 'style="grid-column:1/-1"')}${many ? btn('group', 'Group') : ''}${grouped ? btn('ungroup', 'Ungroup') : ''}</div>`;
}

/* ================= actions ================= */
let justLocked = [], askText = '', ear = null, swapFrom = null, picFor = null;
const within = a => doc.objs.filter(o => !o.lock && o.cx >= a.x && o.cx <= a.x + a.w && o.cy >= a.y && o.cy <= a.y + a.h);
const spreadGroup = ids => { const gs = new Set(doc.objs.filter(o => ids.has(o.id) && o.g).map(o => o.g)); doc.objs.forEach(o => { if (gs.has(o.g) && !o.lock) ids.add(o.id); }); return ids; };
/** Finishes an action: record it, say what happened, redraw. */
const done = text => { commit(); if (text) say(text); render(); };

function setTool(t) {
  tool = t; corner = null; fx = calm = null; calmBack = false; if (t !== 'select') sel.clear(); if (t !== 'area') { area = null; made = null; }
  say({ draw: set.noHold ? 'Click to start drawing. Click again to finish.' : 'Ready to draw.', area: 'Drag a box, or tap two opposite corners.', select: 'Tap near something to pick it.', text: 'Tap where the words should go.', hand: 'Drag to move the page.' }[t]);
  render();
}
function rebuild() { // make, or re-make, the current request inside the area
  if (made) doc.objs = doc.objs.filter(o => !made.includes(o.id));
  const spec = { ...gen }; if (gen.arrange === 'grid' && !(gen.rows && gen.cols)) spec.rows = spec.cols = 3;
  const geoms = Shapes.make(spec, area), tag = geoms.length > 1 ? doc.next++ : 0;
  made = geoms.map(q => add(tag ? { ...q, g: tag } : q, { ...style, ...gen.style }).id);
  if (!['table', 'frame'].includes(gen.shape)) gen.count = geoms.length;
}
function build() { if (area && gen.shape) { rebuild(); commit(); } }
function ask(text) {
  askText = text.trim(); if (!askText) return say('Type what you want, such as “5 lines” or “blue star”.');
  const r = Shapes.parse(askText);
  if (!r) return say('I did not recognise a shape there. Try “3 red circles in a row”, “5 lines” or “3 by 4 grid of squares”.');
  gen = { shape: null, arrange: 'auto', gap: 0.2, stretch: false, ...r.spec, style: r.style }; build(); say('Made it. Adjust it on the right, or press Undo.'); render();
}
function addText(p) {
  const o = add(Shapes.measure({ k: 'text', text: 'Your text', fs: Math.round(Math.min(doc.w, doc.h) / 14), font: set.font, bold: false, cx: p.x, cy: p.y, rot: 0 }), { ...style, fill: 'none', stroke: style.stroke === 'none' ? '#17212B' : style.stroke });
  setTool('select'); sel = new Set([o.id]); done('Type your words in the box on the right.'); $('textbox').focus(); $('textbox').select();
}
const scale = Shapes.scaleAll;
function bendTo(o, from, j, dx, dy) { for (const k of Object.keys(o)) delete o[k]; const { r, ...rest } = from; Object.assign(o, rest, Shapes.reshape(from, bend.idx, j, dx, dy)); }
function rewrap(o) { // re-measure words, keeping the edge they line up on in place
  const w = o.w, s = { l: 0.5, r: -0.5 }[o.al] || 0; Shapes.measure(o);
  const d = turn((o.w - w) * s, 0, o.rot); o.cx += d.x; o.cy += d.y;
}
function blendTo(v) { // v: a color, 'clear' or 'none'
  if (!sel.size) { if (v === 'none') { delete doc.bg2; delete doc.bgd; } else if (v !== 'clear') { if (doc.bg === 'none') doc.bg = '#FFFFFF'; doc.bg2 = v; doc.bgd ||= 'down'; } return; }
  picked().filter(Shapes.canBlend).forEach(o => { if (v === 'none') { delete o.g2; delete o.gd; return; } if (o.k !== 'text' && o.fill === 'none') o.fill = paintOf(o); o.g2 = v; o.gd ||= 'down'; });
}
function restyle(key, v) {
  if (key === 'g2') return blendTo(v);
  if (key === 'g1') { if (!sel.size) doc.bg = v; else picked().filter(o => o.g2 && Shapes.canBlend(o)).forEach(o => { o[o.k === 'text' ? 'stroke' : 'fill'] = v; }); return; }
  if (key === 'shc') { picked().forEach(o => { if (o.sh) o.sh.c = v; }); return; }
  if (key === 'swap') { if (swapFrom && v !== 'none') { Shapes.recolor(doc, swapFrom, v); swapFrom = v; } return; }
  if (key === 'bg') { doc.bg = v; return; }
  if (tool === 'select' && sel.size) { picked().forEach(o => { if (o.k === 'text' && (key !== 'stroke' || v === 'none')) return; o[key] = v; if (o.k === 'text') o.fill = 'none'; }); }
  else { style[key] = v; if (gen.style) delete gen.style[key]; }
}
const stepTo = (v, d, list) => { const i = list.findIndex(x => x >= v - 1e-6); return list[Geo.clamp((i < 0 ? list.length - 1 : i) + d, 0, list.length - 1)]; };
const WIDTHS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 36, 50, 80];

const ACT = {
  undo: () => travel(-1), redo: () => travel(1), tool: setTool, fit: () => { fit(); render(); },
  zoom: k => { const r = $('stage').getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, +k); },
  pan: (x, y) => { view.x += x * 120; view.y += y * 120; renderStage(); },
  mode: m => { set.mode = m; keepSettings(); }, bold: () => { const o = picked()[0]; o.bold = !o.bold; rewrap(o); done(); }, font: f => { const o = picked()[0]; o.font = f; rewrap(o); done(); }, al: a => { const o = picked()[0]; if (a === 'c') delete o.al; else o.al = a; done(); },
  swap: c => { swapFrom = swapFrom === c ? null : c; say(swapFrom ? 'Now choose the new color.' : ''); renderPanel(); },
  brandAdd: c => { if (!set.brand.includes(c)) set.brand.push(c); keepSettings(); say('Kept. It now shows under every color list.'); }, brandDrop: c => { set.brand = set.brand.filter(x => x !== c); keepSettings(); openDialog('brand'); }, brandFont: f => { set.font = f; keepSettings(); openDialog('brand'); },
  picture: () => { picFor = null; $('pic').click(); }, replace: id => { picFor = +id; $('pic').click(); },
  cover: () => { const o = picked()[0]; Object.assign(o, { w: doc.w, h: doc.h, rot: 0, cx: doc.w / 2, cy: doc.h / 2 }); delete o.mask; doc.objs = [o, ...doc.objs.filter(q => q !== o)]; done('The picture now fills the page, behind everything else.'); say($('say').textContent, [{ act: 'crop', label: 'Choose what shows' }, { act: 'lock', label: 'Lock it in place' }]); },
  dup: () => { const n = doc.name.replace(/ copy( \d+)?$/, ''); openDoc({ ...JSON.parse(JSON.stringify(doc)), id: Shapes.newId(), name: (n + ' copy').slice(0, 80) }, `This is now a copy. “${doc.name}” is safe in My designs.`); },
  size: i => { const k = +i; wanted.has(k) ? wanted.delete(k) : wanted.add(k); openDialog('copy'); },
  sizeOwn: () => { const w = Math.round(+$('cw').value), h = Math.round(+$('ch').value); if (!(w >= 50 && w <= 8000 && h >= 50 && h <= 8000)) { $('cerr').textContent = 'Width and height must be between 50 and 8000.'; return; } makeSizes([[`${w} × ${h}`, w, h]]); },
  sizesGo: () => makeSizes([...wanted].sort((a, b) => a - b).map(i => SIZES[i])),
  ready: i => openDoc(Templates.build(+i), 'Started from the template. Change the words and colors on the right.'),
  lib: (what, id) => libraryAction(what, id), tplSave: how => saveTemplate(how), piece: () => { piece = true; openDialog('template'); },
  words: how => { out.words = how; openDialog('export'); },
  color: (key, v) => { restyle(key, v); if (tool === 'area' && made) build(); done(); },
  flip: key => {
    if (key === 'mirror') mirror = !mirror;
    else if (key === 'stretch') { gen.stretch = !gen.stretch; build(); }
    else if (key === 'dash') { const on = !(tool === 'select' && sel.size ? picked()[0] : { ...style, ...gen.style }).dash; restyle('dash', on); if (made) build(); }
    else { set[key] = !set[key]; keepSettings(); }
    done();
    if ($('dlg').open) openDialog($('dlg').dataset.name);
  },
  step: (key, dir) => {
    const d = +dir, p = picked();
    if (key === 'smooth') { set.smooth = Geo.clamp(set.smooth + d, 0, 10); keepSettings(); if (tool === 'draw' && last) redoLast(); }
    else if (key === 'slop') { set.slop = Geo.clamp(set.slop + 2 * d, 2, 40); keepSettings(); } else if (key === 'repeat') { set.repeat = Geo.clamp(set.repeat + 50 * d, 0, 1000); keepSettings(); }
    else if (key === 'join') { set.join = Geo.clamp(set.join + 100 * d, 0, 2000); keepSettings(); } else if (key === 'eager') { set.eager = Geo.clamp(set.eager + d, 1, 3); keepSettings(); } else if (key === 'size') { set.size = Geo.clamp(set.size + d, 1, 3); keepSettings(); }
    else if (key === 'power') { set.power = Geo.clamp(set.power + d, 2, 6); keepSettings(); } else if (key === 'points') { if (bending()) { bend.n = Geo.clamp(bend.idx.length + d, 3, 12); bend.idx = null; bend.on = 0; } }
    else if (key === 'calm') return calmTo(calming(p).level + d);
    else if (key === 'op') { const v = Geo.clamp(Math.round((1 - (p[0].op ?? 1)) * 10) + d, 0, 9); p.forEach(o => { if (v) o.op = 1 - v / 10; else delete o.op; }); }
    else if (key === 'shs') { p.forEach(o => { if (o.sh) o.sh.s = Geo.clamp(Math.round(o.sh.s * (d > 0 ? 1.25 : 0.8) + d * 0.5), 1, 400); }); }
    else if (key === 'photo') { const o = cropping(); if (o) o.z = Geo.clamp((o.z || 1) * (d > 0 ? 1.15 : 1 / 1.15), 1, 8); }
    else if (key === 'count') { gen.count = Geo.clamp(gen.count + d, 1, 60); delete gen.rows; delete gen.cols; if (gen.arrange === 'grid') gen.arrange = 'auto'; build(); }
    else if (key === 'gap') { gen.gap = Geo.clamp(Math.round((gen.gap + d / 10) * 10) / 10, 0, 1); build(); }
    else if (key === 'sw') { restyle('sw', stepTo((p[0] || { ...style, ...gen.style }).sw, d, WIDTHS)); if (made) build(); }
    else if (key === 'scale') { const f = frame(); scale(p, d > 0 ? 1.1 : 1 / 1.1, { x: f.cx, y: f.cy }); }
    else if (key === 'w' || key === 'h') p.forEach(o => { o[key] = Math.max(5, Math.round(o[key] / 5) * 5 + 10 * d); });
    else if (key === 'rot') p.forEach(o => { o.rot = Math.round(o.rot / 5) * 5 + 5 * d; });
    done(); if ($('dlg').open) openDialog($('dlg').dataset.name);
  },
  place: k => {
    const W = doc.w, H = doc.h, m = Math.round(Math.min(W, H) * 0.06), a = { all: [0, 0, 1, 1], top: [0, 0, 1, .5], bottom: [0, .5, 1, .5], mid: [.25, .25, .5, .5], left: [0, 0, .5, 1], right: [.5, 0, .5, 1] }[k];
    area = { x: a[0] * W + m, y: a[1] * H + m, w: a[2] * W - 2 * m, h: a[3] * H - 2 * m }; corner = null; made = null; say('Area marked. Choose what to put in it.'); render();
  },
  make: shape => { gen = { shape, count: made && !FIRST[shape] && !FIRST[gen.shape] ? gen.count : FIRST[shape] || 1, arrange: gen.arrange === 'grid' ? 'auto' : gen.arrange, gap: gen.gap, stretch: gen.stretch, style: made ? gen.style : {} }; build(); say('Made it. Adjust it on the right, or press Undo.'); render(); },
  arrange: a => { gen.arrange = a; delete gen.rows; delete gen.cols; if (a === 'grid') gen.count = 9; build(); render(); },
  keep: () => { made = null; askText = ''; gen.style = {}; say('Kept. Choose something else to add here.'); render(); },
  done: () => { const ids = made; askText = ''; setTool('select'); sel = new Set(ids); say('Finished. It is selected, so you can move it or change it.'); render(); },
  clearArea: () => { area = made = null; render(); }, ask: () => ask($('ask').value),
  tidyArea: () => { Shapes.tidy(within(area)); made = null; done('Straightened, matched and lined up.'); }, pickArea: () => { const ids = spreadGroup(new Set(within(area).map(o => o.id))); setTool('select'); sel = ids; render(); },
  tidy: () => { Shapes.tidy(picked()); done('Straightened, matched and lined up.'); },
  all: () => { tool = 'select'; sel = new Set(doc.objs.filter(o => !o.lock).map(o => o.id)); if (!sel.size) say('Everything here is locked.'); render(); },
  next: d => { const free = doc.objs.filter(o => !o.lock), n = free.length; if (!n) return say('Everything here is locked.'); tool = 'select'; const i = free.findIndex(o => sel.has(o.id)); sel = new Set([free[i < 0 ? n - 1 : (i + +d + n) % n].id]); render(); },
  lock: () => { const p = picked(), one = p.length === 1; p.forEach(o => { o.lock = true; }); last = null; sel.clear(); done(one ? 'Locked. It cannot be picked or moved now.' : `${p.length} items locked.`); say($('say').textContent, [{ act: 'unlock:' + (one ? p[0].id : 'these'), label: 'Unlock' }]); justLocked = p.map(o => o.id); },
  unlock: id => { const ids = id === 'all' ? doc.objs.map(o => o.id) : id === 'these' ? justLocked : [+id], hit = doc.objs.filter(o => o.lock && ids.includes(o.id)); if (!hit.length) return; hit.forEach(o => { delete o.lock; }); tool = 'select'; sel = new Set(hit.map(o => o.id)); done(hit.length > 1 ? 'Unlocked.' : 'Unlocked and selected.'); },
  fx: k => { fx = k; render(); $('panel').scrollTop = 0; }, fxDone: () => { fx = null; calm = null; if (calmBack) { calmBack = false; return setTool('draw'); } render(); $('panel').scrollTop = 0; },
  calmAt: v => calmTo(+v), calmKeep: v => calmTo(null, v === '1'),
  calmLast: () => { const ids = last?.ids; if (!ids?.length) return; setTool('select'); sel = new Set(ids); fx = 'calm'; calmBack = true; calmTo(6); $('panel').scrollTop = 0; },
  equalTo: k => { equalTo = k; render(); },
  equal: what => { if (Shapes.equalize(picked(), what, equalTo)) return done({ all: 'Everything matches now. Undo puts it back.', x: 'The gaps are equal.', y: 'The gaps are equal.' }[what] || 'They match now.'); say(what === 'x' || what === 'y' ? 'Select three or more things to make the gaps equal.' : 'There are not two things here that can match that way.'); render(); },
  even: k => { const o = picked()[0]; if (!o) return; if (k === 'square') o.w = o.h = (o.w + o.h) / 2; else o.rot = Math.round(o.rot / 45) * 45; done(k === 'square' ? 'Width and height are the same.' : 'Straightened.'); },
  op: v => { picked().forEach(o => { if (+v) o.op = 1 - v / 100; else delete o.op; }); done(); },
  shade: k => { const s = Math.max(4, Math.round(Math.min(doc.w, doc.h) / 45)); picked().forEach(o => { if (k === 'none') delete o.sh; else o.sh = { k, c: o.sh?.c || (k === 'glow' ? '#FFC91F' : '#000000'), s: o.sh?.s || s }; }); done(); },
  blendTo: v => { blendTo(v); done(); }, blendDir: d => { if (sel.size) picked().forEach(o => { if (o.g2) o.gd = d; }); else doc.bgd = d; done(); },
  blendSwap: () => { if (sel.size) picked().forEach(o => { if (!o.g2 || o.g2 === 'clear') return; const k = o.k === 'text' ? 'stroke' : 'fill'; [o[k], o.g2] = [o.g2, o[k] === 'none' ? paintOf(o) : o[k]]; }); else if (doc.bg2) [doc.bg, doc.bg2] = [doc.bg2, doc.bg]; done(); },
  crop: () => { const o = picked()[0]; if (o?.k !== 'image') return; crop = o.id; say('Drag the photo to choose what shows.'); render(); },
  cropDone: () => { crop = null; say('Finished cropping. The whole photo is kept, so you can change this later.'); render(); }, cropMid: () => { Object.assign(cropping() || {}, { fx: 0.5, fy: 0.5 }); done(); },
  mask: k => { const o = cropping(); if (!o) return; if (k === 'none') delete o.mask; else o.mask = k; if (!['none', 'rounded'].includes(k)) o.w = o.h = Math.min(o.w, o.h); done(); },
  ratio: (a, b) => { const o = cropping(); if (!o) return; const want = a === 'photo' ? o.ar : a / b, area = o.w * o.h; o.w = Math.sqrt(area * want); o.h = o.w / want; if (a === 'photo') { o.z = 1; delete o.mask; } done(); },
  reshape: () => { bend = { id: picked()[0].id, n: 6, idx: null, on: 0 }; last = null; say('Drag any round point to bend the shape.'); render(); }, bendDone: () => { bend = null; say('Finished reshaping.'); render(); },
  point: d => { if (bending()) { bend.on = (bend.on + +d + bend.idx.length) % bend.idx.length; render(); } },
  corner: () => { const o = bending(); if (o) { Object.assign(o, Shapes.toggleCorner(o, bend.idx[bend.on])); delete o.r; done(); } },
  backup: async () => { try { const { blob, count } = await Library.backup({ settings: set }); download(blob, 'json', 'evenly-drawn-backup-' + new Date().toISOString().slice(0, 10)); store.set('backedUp', Date.now()); if ($('dlg').open) openDialog('designs'); say(`Backed up ${count.designs} designs and ${count.templates} templates to your downloads folder.`); } catch (e) { $('berr').textContent = 'The backup did not work. ' + e.message; } },
  delete: () => { const n = sel.size; if (!n) return; if (bending()) return say('Press Finish reshaping before deleting this.'); if (cropping()) return say('Press Finish cropping before deleting this.'); doc.objs = doc.objs.filter(o => !sel.has(o.id)); sel.clear(); done(n > 1 ? `Deleted ${n} items. Undo brings them back.` : 'Deleted. Undo brings it back.'); },
  copy: () => { const map = {}; const ids = picked().map(o => { const c = JSON.parse(JSON.stringify(o)); c.id = doc.next++; c.cx += 30; c.cy += 30; if (c.g) c.g = map[c.g] ||= doc.next++; doc.objs.push(c); return c.id; }); sel = new Set(ids); done('Duplicated.'); },
  nudge: (x, y) => { const s = set.snap ? 10 : 2, b = bending(), c = cropping(); if (c) { Object.assign(c, Shapes.slidePhoto(c, x * s, y * s)); return done(); } if (b) { bendTo(b, JSON.parse(JSON.stringify(b)), bend.on, x * s, y * s); return done(); } picked().forEach(o => { o.cx += x * s; o.cy += y * s; }); done(); },
  center: () => { const f = frame(); picked().forEach(o => { o.cx += doc.w / 2 - f.cx; o.cy += doc.h / 2 - f.cy; }); done('Centerd on the page.'); },
  align: k => {
    const p = picked(), u = Shapes.union(p);
    p.forEach(o => { const b = Shapes.bounds(o); if (k === 'l') o.cx += u.x - b.x; if (k === 'c') o.cx = u.cx; if (k === 'r') o.cx += u.x + u.w - b.x - b.w; if (k === 't') o.cy += u.y - b.y; if (k === 'm') o.cy = u.cy; if (k === 'b') o.cy += u.y + u.h - b.y - b.h; }); done('Lined up.');
  },
  spread: ax => { Shapes.equalize(picked(), ax); done('Evenly spaced.'); },
  front: () => { const p = picked(); doc.objs = [...doc.objs.filter(o => !sel.has(o.id)), ...p]; done('Moved to the front.'); }, back: () => { const p = picked(); doc.objs = [...p, ...doc.objs.filter(o => !sel.has(o.id))]; done('Moved to the back.'); },
  group: () => { const id = doc.next++; picked().forEach(o => { o.g = id; }); done('Grouped. They now move together.'); }, ungroup: () => { picked().forEach(o => { delete o.g; }); done('Ungrouped.'); },
  textMiddle: () => addText({ x: doc.w / 2, y: doc.h / 2 }),
  as: key => { // overrule the shape guess
    if (!last) return; last.pick = key; applyLast(); commit(); chips(); render();
  },
  scrap: () => { if (!last) return; doc.objs = doc.objs.filter(o => !last.ids.includes(o.id)); last = null; done('Removed.'); },
  open: () => $('file').click(),
  save: () => { download(new Blob([JSON.stringify(Shapes.pack(doc))], { type: 'application/json' }), 'evenly.json'); say('Saved a copy you can open again later.'); },
  dlg: n => { if (n === 'template') piece = false; dropping = null; wanted.clear(); openDialog(n); }, close: () => $('dlg').close(),
  new: (w, h) => openDoc(blank(+w, +h), 'New page. Your last design is in My designs.'),
  newCustom: () => { const w = Math.round(+$('cw').value), h = Math.round(+$('ch').value); if (!(w >= 50 && w <= 8000 && h >= 50 && h <= 8000)) { $('cerr').textContent = 'Width and height must be between 50 and 8000.'; return; } ACT.new(w, h); },
  xf: f => { out.f = f; openDialog('export'); }, xs: s => { out.s = +s; openDialog('export'); }, xc: () => { out.clear = !out.clear; openDialog('export'); }, export: doExport,
  mic: listen, useTrace: () => { Object.assign(set, traced); keepSettings(); $('dlg').close(); say('Settings matched to your hand.'); render(); }, reset: () => { Object.assign(set, DEFAULTS); keepSettings(); openDialog('steady'); render(); },
};
function keepSettings() { store.set('settings', set); renderChrome(); renderPanel(); }
function run(spec) { const [name, ...args] = spec.split(':'); ACT[name]?.(...args); }

/* ================= buttons that forgive shaky presses =================
   A press counts if the pointer is released near the button, even slightly outside
   it, and an unintended quick second press on the same button is ignored. */
let press = null, pressed = { key: '', t: -1e9 }, swallow = null;
const ident = b => b.dataset.act || b.textContent;
document.addEventListener('pointerdown', e => { const b = e.target.closest?.('button'); press = b && !b.disabled && e.button === 0 ? { b, id: e.pointerId } : null; b?.classList.add('held'); }, true);
const letGo = () => document.querySelectorAll('.held').forEach(b => b.classList.remove('held'));
document.addEventListener('pointercancel', () => { press = null; letGo(); }, true);
document.addEventListener('pointerup', e => {
  letGo(); if (!press || press.id !== e.pointerId) return;
  const { b } = press, r = b.getBoundingClientRect(), m = 26; press = null;
  if (!b.isConnected || e.clientX < r.left - m || e.clientX > r.right + m || e.clientY < r.top - m || e.clientY > r.bottom + m) return;
  swallow = performance.now(); // the browser's own click follows; it has been handled here
  // The same spot counts too: a new button may have appeared under the pointer.
  if ((pressed.key === ident(b) || Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 30) && performance.now() - pressed.t < set.repeat) return;
  pressed = { key: ident(b), t: performance.now(), x: e.clientX, y: e.clientY };
  b.click();
}, true);
document.addEventListener('click', e => {
  if (e.isTrusted && e.detail > 0 && swallow !== null && performance.now() - swallow < 120 && !e.target.closest('input,textarea,label')) { e.stopPropagation(); e.preventDefault(); swallow = null; return; }
  const b = e.target.closest('[data-act]'); if (b && !b.disabled) { e.preventDefault(); run(b.dataset.act); }
}, true);
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.dataset.form === 'ask') ask($('ask').value); });
document.addEventListener('input', e => {
  const key = e.target.dataset.in; if (!key) return;
  if (key === 'tname') return;
  if (key.startsWith('words:')) { const o = doc.objs.find(q => q.id === +key.slice(6)); if (o) { o.text = e.target.value; rewrap(o); renderStage(); } return; }
  if (key === 'color:brand' || key === 'color:swap') return; // taken once the choice is final
  if (key === 'name') { doc.name = e.target.value; }
  else if (key === 'ask') askText = e.target.value;
  else if (key === 'text') { const o = picked()[0]; if (o) { o.text = e.target.value; rewrap(o); renderStage(); } }
  else if (key.startsWith('color:')) { restyle(key.slice(6), e.target.value.toUpperCase()); renderStage(); }
});
document.addEventListener('change', e => { const key = e.target.dataset.in; if (!key || key === 'ask' || key === 'tname') return;
  if (key === 'color:brand') { const c = e.target.value.toUpperCase(); if (!set.brand.includes(c) && set.brand.length < 10) set.brand.push(c); keepSettings(); openDialog('brand'); return; }
  if (key === 'color:swap') { restyle('swap', e.target.value.toUpperCase()); }
  if (key.startsWith('color:') && tool === 'area' && made) build(); commit(); key === 'text' || key.startsWith('words:') ? renderChrome() : render(); });

/* ================= pointer work on the page ================= */
const canvas = $('canvas');
const local = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp }; };
const toPage = p => ({ x: (p.x - view.x) / view.z, y: (p.y - view.y) / view.z, t: p.t });
const boxOf = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
let lastUp = -1e9;

let lockedHit = null;
function pick(e) { // nearest sensible thing under a generous target
  let best = null; lockedHit = null;
  for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
    if (!el.classList?.contains('hit')) continue;
    const o = doc.objs.find(q => q.id === +el.dataset.id); if (!o) continue;
    if (o.lock) { lockedHit ||= o; continue; }
    if (!best || o.w * o.h < best.w * best.h) best = o;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(el.getScreenCTM().inverse());
    if ((o.fill !== 'none' || o.k === 'image') && el.isPointInFill(pt)) break; // nothing hidden behind a solid shape
  }
  return best;
}
canvas.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  if (e.pointerType === 'pen' && !set.penOnly && !penSeen) { penSeen = true; if (!store.get('penAsked')) { store.set('penAsked', true); set.penOnly = true; keepSettings(); say('Pen found. Now only the pen draws, and fingers move the page.', [{ act: 'flip:penOnly', label: 'Let fingers draw too' }]); } }
  if (e.pointerType === 'touch' && touchDown(e)) return;
  e.preventDefault(); if ($('stage').contains(document.activeElement) === false) document.activeElement?.blur?.();
  if (g) { if (g.latched && e.timeStamp - g.t0 > Math.max(set.repeat, 200)) { g.latched = false; g.id = e.pointerId; g.closing = true; } return; } // extra touches are ignored
  const at = aim(e), p = local(at), h = (at === e ? e.target : document.elementFromPoint(at.clientX, at.clientY))?.closest?.('[data-h]')?.dataset.h;
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  g = { id: e.pointerId, touch: e.pointerType === 'touch', t0: e.timeStamp, start: p, now: p, goal: p, moved: false, far: 0, ox: at.clientX - e.clientX, oy: at.clientY - e.clientY, ...begin(at, p, h) };
  if (g.steady) requestAnimationFrame(tick);
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch' && touchMove(e)) return;
  if (!g || (!g.latched && e.pointerId !== g.id)) return;
  const evs = e.getCoalescedEvents?.() || [], list = evs.length ? evs : [e];
  for (const q of list) { const p = local(q); p.x += g.ox; p.y += g.oy; g.far = Math.max(g.far, Geo.dist(p, g.start)); g.goal = p; if (g.raw && !g.closing) g.raw.push(toPage(p)); }
  if (g.far > set.slop) g.moved = true;
  if (g.raw && !g.closing) preview();
});
canvas.addEventListener('pointerup', e => {
  if (e.pointerType === 'touch' && touchUp(e)) return;
  if (!g || e.pointerId !== g.id) return;
  lastUp = e.timeStamp;
  if (set.noHold && !g.closing && !g.moved && g.latch) { g.latched = true; say('Started. Move, then click once more to finish.'); return; }
  finish();
});
canvas.addEventListener('pointercancel', e => { if (e.pointerType === 'touch' && touchUp(e)) return; if (g && e.pointerId === g.id) g.raw ? cancel() : finish(); });
function finish() { const q = g; g = null; guides = []; $('live').innerHTML = ''; q.end?.(q); renderStage(); }
function cancel() { g?.undo?.(); g = null; guides = []; $('live').innerHTML = ''; render(); }
/* Fingers: two pinch and move the page; a resting palm or stray touch does nothing. */
const touches = new Map(); let pinch = null, penSeen = false;
const isPalm = e => Math.max(e.width || 0, e.height || 0) > 70;
function touchDown(e) { // true when the touch is dealt with here
  if (g && !g.touch) return true; // the pen or mouse is busy: this is a resting hand
  if (isPalm(e)) return true;
  const p = local(e); touches.set(e.pointerId, p);
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  if (touches.size === 1) {
    if (set.penOnly) { pinch = { v: { ...view }, a: p, ids: [e.pointerId] }; return true; }
    return false; // one finger works like a mouse
  }
  if (touches.size > 2 || (g && (g.latched || (g.moved && e.timeStamp - g.t0 > 250)))) { touches.delete(e.pointerId); return true; } // mid-stroke: ignore
  if (g) cancel();
  startPinch(); return true;
}
function startPinch() { hideLens(); const ids = [...touches.keys()].slice(0, 2), [a, b] = ids.map(i => touches.get(i)); pinch = ids.length ? { v: { ...view }, a, b, ids } : null; }
function touchMove(e) {
  if (!touches.has(e.pointerId)) return !(g && (e.pointerId === g.id || g.latched));
  touches.set(e.pointerId, local(e)); if (!pinch) return false;
  const [a, b] = pinch.ids.map(i => touches.get(i)); if (!a) return true;
  const { v } = pinch; let k = 1, from = pinch.a, to = a;
  if (b && pinch.b) {
    const d0 = Geo.dist(pinch.a, pinch.b) || 1, r = Geo.dist(a, b) / d0, mid = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    if (!pinch.zoom && Math.abs(r - 1) > 0.08) pinch.zoom = r; // small shakes move the page but do not zoom it
    k = pinch.zoom ? Geo.clamp(v.z * r / pinch.zoom, 0.05, 12) / v.z : 1; from = mid(pinch.a, pinch.b); to = mid(a, b);
  } else if (!pinch.moved && Geo.dist(a, pinch.a) < set.slop) return true;
  pinch.moved = true; view = { z: v.z * k, x: to.x - (from.x - v.x) * k, y: to.y - (from.y - v.y) * k }; renderStage(); return true;
}
function touchUp(e) {
  const mine = touches.delete(e.pointerId); if (!pinch) return !mine && !(g && e.pointerId === g.id);
  if (pinch.b && touches.size) { pinch.ids = [-1]; } // lifting one finger must not jerk the page
  else if (!touches.size) pinch = null;
  renderChrome(); return true;
}
let frameT = 0;
function tick(t) { // dragging follows a calmed version of the pointer
  if (!g?.steady) { frameT = 0; return; }
  const dt = frameT ? Math.min(t - frameT, 50) : 16, k = 1 - Math.exp(-dt / (4 + set.smooth * 11)); frameT = t;
  g.now = { x: g.now.x + (g.goal.x - g.now.x) * k, y: g.now.y + (g.goal.y - g.now.y) * k };
  if (g.moved) { g.move?.(toPage(g.now)); }
  requestAnimationFrame(tick);
}

/* The magnifier shows the page around a calmed copy of the pointer. While it is on, presses
   land on its cross, not on the shaky pointer, so what is under the cross is what you get. */
let lens = null, lensT = 0;
function aim(e) {
  if (!set.lens || !lens || e.pointerType === 'touch') return e;
  const r = canvas.getBoundingClientRect(), x = lens.x + r.left, y = lens.y + r.top;
  return Math.hypot(x - e.clientX, y - e.clientY) > 60 ? e : { clientX: x, clientY: y, timeStamp: e.timeStamp, pointerType: e.pointerType, shiftKey: e.shiftKey, target: e.target };
}
function lensMove(e) {
  if (!set.lens) return;
  const p = local(e); if (g) { p.x += g.ox || 0; p.y += g.oy || 0; }
  if (!lens || Geo.dist(lens, p) > 260) { lens = { x: p.x, y: p.y, goal: p }; }
  lens.goal = p; if (!lensT) lensT = requestAnimationFrame(lensTick);
}
function lensTick(t) {
  const dt = lens?.t ? Math.min(t - lens.t, 50) : 16; lensT = 0;
  if (!lens || !set.lens) return hideLens();
  const to = g?.steady && g.moved ? g.now : lens.goal, k = g?.steady && g.moved ? 1 : 1 - Math.exp(-dt / (4 + set.smooth * 11));
  lens.x += (to.x - lens.x) * k; lens.y += (to.y - lens.y) * k; lens.t = t; drawLens();
  if (g || Geo.dist(lens, lens.goal) > 0.1) lensT = requestAnimationFrame(lensTick); else lens.t = 0;
}
function drawLens() {
  const box = $('lens'), W = canvas.clientWidth, H = canvas.clientHeight, size = box.offsetWidth || 190, up = lens.y - size - 34;
  const x = Geo.clamp(lens.x - size / 2, 4, W - size - 4), y = up >= 4 ? up : Math.min(lens.y + 34, H - size - 4), c = size / 2, m = set.power;
  const side = up < 4 && lens.y + 34 + size > H ? (lens.x > W / 2 ? lens.x - size - 34 : lens.x + 34) : x; // very short window: sit beside the pointer
  box.style.transform = `translate(${side}px,${y}px)`; box.classList.add('on');
  $('lensView').setAttribute('transform', `translate(${c} ${c}) scale(${m}) translate(${-lens.x} ${-lens.y})`);
  $('aim').style.transform = `translate(${lens.x}px,${lens.y}px)`; $('aim').classList.add('on');
}
function hideLens() { lens = null; $('lens').classList.remove('on'); $('aim').classList.remove('on'); }
canvas.addEventListener('pointerleave', () => { if (!g) hideLens(); });
for (const type of ['pointermove', 'pointerdown', 'pointerup']) canvas.addEventListener(type, e => {
  if (e.pointerType === 'touch') { if (type === 'pointerup') hideLens(); else if (g?.id === e.pointerId && !pinch) lensMove(e); return; }
  lensMove(e);
});

function begin(e, p, h) {
  const q = toPage(p);
  if (tool === 'hand') { const v = { ...view }; return { steady: true, latch: true, move: () => { view.x = v.x + g.now.x - p.x; view.y = v.y + g.now.y - p.y; renderStage(); } }; }
  if (tool === 'draw') return beginDraw(e, q);
  if (tool === 'text') return { end: () => addText(q) };
  if (h) return beginHandle(h, q);
  if (tool === 'area') {
    if (area && q.x > area.x && q.x < area.x + area.w && q.y > area.y && q.y < area.y + area.h && !corner) {
      const a = { ...area }; return { steady: true, latch: true, move: z => { area.x = grid(a.x + z.x - q.x); area.y = grid(a.y + z.y - q.y); if (made) { liveMake(); } renderStage(); }, end: r => { if (r.moved) areaMoved(); }, undo: () => { area = a; if (made) rebuild(); } };
    }
    const from = corner || q;
    return { steady: true, move: z => { if (!corner) { made = null; area = tidyArea(from, z); renderOver(); } },
      end: r => {
        if (corner) { const a = tidyArea(corner, q); corner = null; if (a.w < 20 || a.h < 20) { say('Those corners are too close together. Tap the first corner again.'); return render(); } area = a; }
        else if (!r.moved) { area = made = null; corner = { x: grid(q.x), y: grid(q.y) }; say('First corner set. Now tap the opposite corner.'); return render(); }
        else if (area && (area.w < 20 || area.h < 20)) { area = null; say('That area was too small. Try again.'); return render(); }
        made = null; say('Area marked. Choose what to put in it.'); render();
      } };
  }
  // select
  const c = cropping();
  if (c) { // anywhere on the page moves the photo; the frame stays put
    const from = { ...c };
    return { steady: true, latch: true, move: z => { Object.assign(c, Shapes.slidePhoto(from, z.x - q.x, z.y - q.y)); renderStage(); }, end: r => { if (r.moved) done('Photo moved inside its frame.'); }, undo: () => Object.assign(c, from) };
  }
  const b = bending();
  if (b) { // the nearest point is taken, so there is no need to hit it exactly
    const near = knobs().map((k, j) => ({ j, d: Math.hypot(k.x - p.x, k.y - p.y) })).sort((x, y) => x.d - y.d)[0];
    if (near.d > 48) return { end: r => { if (!r.moved) say('Tap closer to a round point, or press Finish reshaping.'); } };
    const j = bend.on = near.j, from = JSON.parse(JSON.stringify(b)), start = Shapes.pointOn(b, bend.idx[j]), tip = !Shapes.asPath(b).closed && (j === 0 || j === bend.idx.length - 1); renderOver();
    return { steady: true, latch: true, move: z => { let to = { x: start.x + z.x - q.x, y: start.y + z.y - q.y }; if (tip) to = joinPoint(to, [b.id]); bendTo(b, from, j, to.x - start.x, to.y - start.y); renderStage(); },
      end: r => { if (r.moved) done('Reshaped. Undo puts it back.'); else render(); }, undo: () => { for (const k of Object.keys(b)) delete b[k]; Object.assign(b, from); } };
  }
  const hit = pick(e), stuck = !hit && lockedHit;
  if (hit) {
    const was = sel.has(hit.id);
    if (!was) { if (!e.shiftKey) sel.clear(); spreadGroup(sel.add(hit.id)); render(); }
    const from = picked().map(o => ({ o, cx: o.cx, cy: o.cy })), u = Shapes.union(picked());
    return { steady: true, latch: was, hideKnobs: false, move: z => { g.hideKnobs = true; const d = snapMove(u, z.x - q.x, z.y - q.y); from.forEach(f => { f.o.cx = f.cx + d.x; f.o.cy = f.cy + d.y; }); renderStage(); },
      end: r => { if (r.moved) done('Moved.'); else if (was && e.shiftKey) { sel.delete(hit.id); render(); } }, undo: () => from.forEach(f => { f.o.cx = f.cx; f.o.cy = f.cy; }) };
  }
  return { steady: true, latch: true, marquee: null, move: z => { g.marquee = boxOf(q, z); renderOver(); },
    end: r => { if (!r.marquee && stuck) { sel.clear(); render(); return say(`That ${nameOf(stuck).replace(/^“.*/, 'text')} is locked.`, [{ act: 'unlock:' + stuck.id, label: 'Unlock' }]); } sel = r.marquee ? spreadGroup(new Set(within(r.marquee).map(o => o.id))) : new Set(); say(sel.size ? `${sel.size} selected.` : 'Nothing selected.'); render(); } };
}
const grid = v => set.snap ? Math.round(v / 10) * 10 : v;
function tidyArea(a, b) { // stay on the page, on the grid, and square when nearly square
  const cl = p => ({ x: Geo.clamp(grid(p.x), 0, doc.w), y: Geo.clamp(grid(p.y), 0, doc.h) }), r = boxOf(cl(a), cl(b));
  return r;
}
let makeWait = 0;
function liveMake() { makeWait ||= requestAnimationFrame(() => { makeWait = 0; if (made && area) { rebuild(); renderStage(); } }); }
function areaMoved() { cancelAnimationFrame(makeWait); makeWait = 0; if (made) rebuild(); commit(); render(); }
function snapMove(u, dx, dy) {
  guides = []; if (!set.snap) return { x: dx, y: dy };
  const others = [{ x: 0, y: 0, w: doc.w, h: doc.h, cx: doc.w / 2, cy: doc.h / 2 }, ...doc.objs.filter(o => !sel.has(o.id)).map(Shapes.bounds)], tol = 14 / view.z;
  const one = (pos, size, c, d, delta) => {
    let best = null;
    for (const mine of [pos, pos + size / 2, pos + size]) for (const o of others) for (const t of [o[c], o[c] + o[d] / 2, o[c] + o[d]]) { const off = t - mine - delta; if (Math.abs(off) < tol && (!best || Math.abs(off) < Math.abs(best.off))) best = { off, t }; }
    if (!best) return delta; guides.push({ [c]: best.t }); return delta + best.off;
  };
  return { x: one(u.x, u.w, 'x', 'w', dx), y: one(u.y, u.h, 'y', 'h', dy) };
}
function beginHandle(h, q) {
  const [kind, a, b] = h.split(':'), base = { steady: true, latch: true };
  if (kind === 'area') {
    const s = { ...area }, p0 = { x: s.x, y: s.y }, p1 = { x: s.x + s.w, y: s.y + s.h };
    return { ...base, move: z => {
      const dx = z.x - q.x, dy = z.y - q.y, m = { ...p0 }, n = { ...p1 };
      if (+a === 0) m.x += dx; if (+a === 1) n.x += dx; if (+b === 0) m.y += dy; if (+b === 1) n.y += dy;
      const r = tidyArea(m, n); if (r.w >= 20 && r.h >= 20) area = r; if (made) liveMake(); else renderOver();
    }, end: r => { if (r.moved) areaMoved(); }, undo: () => { area = s; if (made) rebuild(); } };
  }
  const objs = picked(), before = JSON.parse(JSON.stringify(objs)), f = { ...frame() }, undo = () => objs.forEach((o, i) => Object.assign(o, before[i])), end = r => { if (r.moved) done(); };
  if (kind === 'turn') { const o = objs[0], a0 = Geo.deg(Math.atan2(q.y - f.cy, q.x - f.cx)); return { ...base, end, undo, move: z => { const r = f.rot + Geo.deg(Math.atan2(z.y - f.cy, z.x - f.cx)) - a0; o.rot = set.snap ? Math.round(r / 15) * 15 : r; renderStage(); } }; }
  if (kind === 'end') {
    const o = objs[0], s = +a, v = turn(f.w / 2, 0, f.rot), fixed = { x: f.cx - s * v.x, y: f.cy - s * v.y }, free = { x: f.cx + s * v.x, y: f.cy + s * v.y };
    return { ...base, end, undo, move: z => {
      const p = joinPoint({ x: free.x + z.x - q.x, y: free.y + z.y - q.y }, [o.id]), l = s > 0 ? Geo.lineObj(fixed, p) : Geo.lineObj(p, fixed), r = !p.joined && set.snap ? Geo.snapAngle(l.rot, 45, 6) : l.rot;
      const u = turn(l.w / 2, 0, r); Object.assign(o, { w: Math.max(5, l.w), rot: r, cx: fixed.x + s * u.x, cy: fixed.y + s * u.y }); renderStage();
    } };
  }
  const sx = +a, sy = +b, v = turn(sx * f.w / 2, sy * f.h / 2, f.rot), anchor = { x: f.cx - v.x, y: f.cy - v.y };
  return { ...base, end, undo, move: z => {
    const d = turn(z.x - q.x, z.y - q.y, -f.rot); let w = Math.max(10, f.w + sx * d.x), h2 = Math.max(10, f.h + sy * d.y);
    if (objs.length > 1 || f.k === 'text' || (f.k === 'image' && !cropping())) { undo(); scale(objs, Math.max(0.05, (w / f.w + h2 / f.h) / 2), anchor); return renderStage(); }
    if (set.snap) { w = Math.round(w / 5) * 5; h2 = Math.round(h2 / 5) * 5; if (Math.abs(w - h2) < 0.07 * Math.max(w, h2)) h2 = w; }
    const u = turn(sx * w / 2, sy * h2 / 2, f.rot); Object.assign(objs[0], { w, h: h2, cx: anchor.x + u.x, cy: anchor.y + u.y }); renderStage();
  } };
}

/* ================= freehand drawing ================= */
const EAGER = { 1: 0.65, 2: 1, 3: 1.5 };
function beginDraw(e, q) {
  // Picking up where an accidental lift left off
  const tail = last?.raw[last.raw.length - 1], ids = last?.ids;
  if (tail && set.join && e.timeStamp - last.up < set.join && Geo.dist(tail, q) * view.z < 45 && ids.every(id => doc.objs.some(o => o.id === id))) {
    const whole = doc.objs, shift = tail.t + 16 - q.t, raw = last.raw.slice();
    doc.objs = doc.objs.filter(o => !ids.includes(o.id)); if (last.at === at && at > 0) { at--; hist.length = at + 1; } last = null; renderStage();
    raw.push({ ...q, t: q.t + shift });
    const proxy = { push: p => raw.push({ ...p, t: p.t + shift }), all: raw };
    return { raw: proxy, joined: true, latch: true, end: endDraw, undo: () => { doc.objs = whole; commit(); } };
  }
  const raw = [q]; return { raw: { push: p => raw.push(p), all: raw }, latch: true, end: endDraw };
}
let drawWait = 0;
function preview() {
  if (drawWait) return;
  drawWait = requestAnimationFrame(() => {
    drawWait = 0; if (!g?.raw || g.raw.all.length < 2) return;
    const pts = set.smooth ? Geo.steady(g.raw.all, set.smooth) : g.raw.all, d = 'M' + pts.map(p => p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join('L');
    const c = style.stroke === 'none' ? (style.fill === 'none' ? '#17212B' : style.fill) : style.stroke, path = `<path d="${d}" fill="none" stroke="${c}" stroke-width="${style.sw}" stroke-linecap="round" stroke-linejoin="round"`;
    $('live').innerHTML = path + '/>' + (mirror ? path + ` transform="translate(${doc.w} 0) scale(-1 1)"/>` : '');
  });
}
function endDraw(q) {
  const raw = q.raw.all, b = Geo.bbox(raw);
  if (raw.length < 2 || (!q.joined && Math.hypot(b.w, b.h) * view.z < Math.max(set.slop * 1.5, 6))) { say('Ignored a tiny mark. Draw something larger, or lower “Ignore small movements” in Steadiness.'); return; }
  last = { raw, ids: [], up: lastUp, pick: null };
  redoLast(); commit(); last.at = at; renderChrome();
}
/** Reads the last stroke again, with the current settings. */
function redoLast() {
  const r = Geo.recognize(last.raw, { strength: set.smooth, eager: EAGER[set.eager], zoom: view.z });
  last.options = r.options; const has = k => r.options.some(o => o.key === k);
  if (!last.pick || !has(last.pick)) last.pick = set.mode === 'shapes' ? r.best : set.smooth ? 'smooth' : 'raw';
  applyLast(); chips();
}
/** Puts the chosen reading of the last stroke on the page, in place of the one before. */
function applyLast() {
  const geom = { ...last.options.find(o => o.key === last.pick).obj }, old = doc.objs.find(o => o.id === last.ids[0]);
  if (Shapes.isLine(geom)) connect(geom, last.ids);
  const st = old ? { stroke: old.stroke, fill: old.fill, sw: old.sw, dash: old.dash, ...Object.fromEntries(['op', 'g2', 'gd', 'sh'].filter(k => old[k]).map(k => [k, old[k]])) } : style;
  let i = doc.objs.findIndex(o => last.ids.includes(o.id)); if (i < 0) i = doc.objs.length;
  doc.objs = doc.objs.filter(o => !last.ids.includes(o.id));
  const list = [geom]; if (last.twin ?? (last.twin = mirror)) list.push({ ...geom, cx: doc.w - geom.cx, rot: geom.k === 'arrow' || geom.k === 'line' ? 180 - geom.rot : -geom.rot, ...(geom.pts ? { pts: geom.pts.map(p => [-p[0], p[1], p[2]]) } : {}) });
  last.ids = list.map((o, n) => add(o, st, i + n).id);
}
function chips() {
  const cur = last.options.find(o => o.key === last.pick);
  say(last.pick === 'raw' ? 'Kept exactly as you drew it.' : `Made this: ${cur.label.toLowerCase()}. Not right? Pick another:`, [...last.options.filter(o => o.key !== 'raw').map(o => ({ act: 'as:' + o.key, label: o.label, on: o.key === last.pick })), { act: 'as:raw', label: 'As I drew it', on: last.pick === 'raw' }, ...(Shapes.canSmooth(cur.obj) ? [{ act: 'calmLast', label: 'Smooth more' }] : []), { act: 'scrap', label: 'Remove' }]);
}
function lineEnds(skip) {
  return doc.objs.filter(o => !skip.includes(o.id)).flatMap(o => {
    const at2 = (x, y) => { const p = turn(x, y, o.rot); return { x: o.cx + p.x, y: o.cy + p.y }; };
    if (Shapes.isLine(o)) return [at2(-o.w / 2, 0), at2(o.w / 2, 0)];
    if (o.k === 'rect') return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => at2(x * o.w / 2, y * o.h / 2));
    if (o.k === 'path' && !o.smooth && o.pts.length < 12) return o.pts.map(p => at2(p[0] * o.w, p[1] * o.h));
    return [];
  });
}
function joinPoint(p, skip) { // ends of lines click onto nearby ends and corners
  if (!set.snap) return p;
  let best = null; for (const e of lineEnds(skip)) { const d = Geo.dist(e, p) * view.z; if (d < 22 && (!best || d < best.d)) best = { d, e }; }
  return best ? { ...best.e, joined: true } : p;
}
function connect(o, skip) {
  const v = turn(o.w / 2, 0, o.rot), a = joinPoint({ x: o.cx - v.x, y: o.cy - v.y }, skip), b = joinPoint({ x: o.cx + v.x, y: o.cy + v.y }, skip);
  if ((a.joined || b.joined) && Geo.dist(a, b) > 10) Object.assign(o, Geo.lineObj(a, b), { k: o.k });
}

/* ================= zoom ================= */
function fit() {
  const r = $('stage').getBoundingClientRect(), z = Math.max(0.05, Math.min((r.width - 60) / doc.w, (r.height - 60) / doc.h));
  view = { z, x: (r.width - doc.w * z) / 2, y: (r.height - doc.h * z) / 2 };
}
function zoomAt(x, y, k) { const z = Geo.clamp(view.z * k, 0.05, 12); view.x = x - (x - view.x) * z / view.z; view.y = y - (y - view.y) * z / view.z; view.z = z; renderStage(); renderChrome(); }
canvas.addEventListener('wheel', e => { e.preventDefault(); if (g) return; const p = local(e); if (e.ctrlKey || e.metaKey) zoomAt(p.x, p.y, Math.exp(-Geo.clamp(e.deltaY, -60, 60) / 240)); else { view.x -= e.deltaX; view.y -= e.deltaY; renderStage(); } }, { passive: false });
let sized = 0; new ResizeObserver(() => { const w = $('stage').clientWidth; if (Math.abs(w - sized) > 1) { sized = w; fit(); render(); } }).observe($('stage'));

/* ================= keyboard ================= */
document.addEventListener('keydown', e => {
  if ($('dlg').open) return;
  if (e.key === 'Escape') { if (g) cancel(); else if (bending()) ACT.bendDone(); else if (cropping()) ACT.cropDone(); else if (fx) ACT.fxDone(); else if (corner || area) { corner = area = made = null; render(); } else { sel.clear(); render(); } return; }
  if (e.target.matches('input,textarea')) return;
  const k = e.key.toLowerCase(), go = f => { e.preventDefault(); f(); };
  if (e.ctrlKey || e.metaKey) {
    if (k === 'z') go(() => travel(e.shiftKey ? 1 : -1)); else if (k === 'y') go(ACT.redo); else if (k === 'd' && sel.size) go(ACT.copy); else if (k === 'a') go(ACT.all); else if (k === 's') go(ACT.save); else if (k === 'e') go(() => openDialog('export'));
    return;
  }
  if (e.altKey) return;
  const arrow = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }[k];
  if (arrow && sel.size) go(() => ACT.nudge(...arrow)); else if ((k === 'delete' || k === 'backspace') && sel.size && !e.repeat) go(ACT.delete);
  else if (k === ']' || k === '[') go(() => ACT.next(k === ']' ? 1 : -1)); else if (k === '+' || k === '=') go(() => ACT.zoom(1.25)); else if (k === '-') go(() => ACT.zoom(0.8));
  else if (k === 'g' && !e.repeat) go(() => ACT.flip('lens'));
  else if ({ d: 1, a: 1, s: 1, t: 1, m: 1 }[k] && !e.repeat) go(() => setTool({ d: 'draw', a: 'area', s: 'select', t: 'text', m: 'hand' }[k]));
});

/* ================= dialogs ================= */
const out = { f: 'svg', s: 2, clear: false, words: 'shapes' }; let piece = false, dropping = null; const wanted = new Set(); let traced = null;
function openDialog(name) {
  const d = $('dlg'), end = extra => `<div class="end">${extra || ''}${btn('close', 'Close')}</div>`;
  let h = '';
  if (name === 'new') h = `<h2>Start something new</h2><p class="hint">What you have open stays in My designs.</p>
    <h3>My templates</h3><div id="mine" class="cards"><p class="hint">Loading…</p></div>
    <h3>Ready-made</h3><div class="cards">${Templates.names.map((n, i) => { const t = Templates.build(i); return `<div class="card"><div class="pic">${Exporter.svg(t, { words: 'none' })}</div>${btn('ready:' + i, esc(n))}</div>`; }).join('')}</div>
    <h3>Blank page</h3><div class="grid3">${SIZES.map(([l, w, q]) => btn(`new:${w}:${q}`, `${l}<small>${w} × ${q}</small>`, 'class="tile"')).join('')}</div>
    <h3>My own size</h3><div class="row" style="align-items:center"><input type="number" id="cw" aria-label="Width in pixels" value="${doc.w}" style="width:8rem">×<input type="number" id="ch" aria-label="Height in pixels" value="${doc.h}" style="width:8rem">${btn('newCustom', 'Use this size', 'style="flex:0 1 auto"')}</div><p id="cerr" role="alert"></p>${end()}`;
  if (name === 'copy') {
    const list = SIZES.map((q, i) => [...q, i]).filter(([, w, q]) => w !== doc.w || q !== doc.h), has = doc.objs.length;
    h = `<h2>Make a copy</h2><p class="hint">Your original stays as it is in My designs.</p>${btn('dup', 'Copy at the same size', 'class="go wide"')}
    ${has ? `<h3>Or make it in other sizes</h3><p>Pick as many as you like. Everything is moved and scaled to fit, and you can adjust each one afterwards.</p><div class="cards">${list.map(([l, w, q, i]) => `<div class="card"><div class="pic">${Exporter.svg(inSize(w, q), { words: 'none' })}</div>${opt('size:' + i, `${l}<small>${w} × ${q}</small>`, wanted.has(i), 'tile')}</div>`).join('')}</div>
    <h3>My own size</h3><div class="row" style="align-items:center"><input type="number" id="cw" aria-label="Width in pixels" value="${doc.w}" style="width:8rem">×<input type="number" id="ch" aria-label="Height in pixels" value="${doc.h}" style="width:8rem">${btn('sizeOwn', 'Make this size', 'style="flex:0 1 auto"')}</div><p id="cerr" role="alert"></p>` : ''}${end(has ? btn('sizesGo', wanted.size > 1 ? `Make ${wanted.size} sizes` : 'Make this one', `class="go"${wanted.size ? '' : ' disabled'}`) : '')}`;
  }
  if (name === 'designs') h = `<h2>My designs</h2><p class="hint">Saved in this browser as you work. Clearing the browser’s data removes them, so back up now and then.</p><div class="row">${btn('open', 'Open a file')}${btn('save', 'Save this design')}</div><h3>Back up everything</h3><p>${backedUp()}</p>${btn('backup', 'Back up all designs and templates', 'class="go wide"')}<p class="hint" style="margin-top:.5rem">To bring a backup back, press Open a file and choose it. Nothing you have now is replaced.</p><p id="berr" role="alert"></p><h3>Saved here</h3><div id="mine" class="cards"><p class="hint">Loading…</p></div>${end()}`;
  if (name === 'template') h = `<h2>${piece ? 'Save what you selected as a template' : 'Save this design as a template'}</h2><p>Your template stays as it is. Each time you use it you get a fresh copy to change.</p><h3>Name</h3><input class="field" id="tname" data-in="tname" aria-label="Template name" maxlength="80" value="${esc(piece ? 'My piece' : doc.name)}"><p id="terr" role="alert" style="margin-top:.7rem"></p>${end(`<span id="tbtn">${btn('tplSave', 'Save template', 'class="go"')}</span>`)}`;
  if (name === 'brand') h = `<h2>My colors and font</h2><h3>My colors</h3>${set.brand.length ? `<div class="row">${set.brand.map(c => `<button style="flex:0 1 auto" data-act="brandDrop:${c}" aria-label="Remove ${c}"><span style="width:2rem;height:2rem;border-radius:.4rem;border:1px solid var(--soft);background:${c}"></span>Remove</button>`).join('')}</div>` : '<p class="hint">None yet. They will show under every color list.</p>'}
    ${set.brand.length < 10 ? '<label class="pickcolor">Add a color<input type="color" data-in="color:brand" value="#2447D6"></label>' : ''}<h3>Font for new words</h3><div class="grid3">${Object.entries(Shapes.FONT_NAMES).map(([k, l]) => btn('brandFont:' + k, l, `aria-pressed="${set.font === k}" style='font-family:${Shapes.FONTS[k]};font-weight:400'`)).join('')}</div>${end()}`;
  if (name === 'export') h = `<h2>Export your design</h2><div class="grid2">${[['svg', 'SVG', 'Stays sharp, edit in other design apps'], ['png', 'PNG', 'Pictures for web and social'], ['jpg', 'JPG', 'Smaller picture, no see-through'], ['pdf', 'PDF', 'Printing, stays sharp']].map(([k, l, t]) => opt('xf:' + k, `<b>${l}</b><span style="font-weight:400">${t}</span>`, out.f === k, 'tile')).join('')}</div>
    ${out.f === 'png' || out.f === 'jpg' ? `<h3>Size</h3><div class="grid3">${[1, 2, 4].map(s => opt('xs:' + s, `${doc.w * s} × ${doc.h * s}`, out.s === s)).join('')}</div>` : ''}
    ${out.f === 'svg' && doc.objs.some(o => o.k === 'text') ? `<h3>Words</h3><div class="grid2">${opt('words:shapes', '<b>As shapes</b><span style="font-weight:400">Look the same everywhere</span>', out.words === 'shapes', 'tile')}${opt('words:live', '<b>As text</b><span style="font-weight:400">Can be retyped, if the other app has the font</span>', out.words === 'live', 'tile')}</div>${out.words === 'shapes' && Exporter.leftAsText(doc) ? '<p style="margin-top:.7rem">Some words use Arial, Times, Courier or letters my fonts do not have. Those stay as text and may look different elsewhere.</p>' : ''}` : ''}
    ${out.f === 'png' || out.f === 'svg' ? `<h3>Background</h3><button class="switch" role="switch" data-act="xc" aria-checked="${out.clear}">See-through background</button>` : ''}<p id="xerr" role="alert"></p>${end(btn('export', 'Download ' + out.f.toUpperCase(), 'class="go"'))}`;
  if (name === 'steady') h = `<h2>Match the app to your hand</h2><p>Trace slowly along the gray line from left to right. I will suggest settings. Nothing is recorded or sent anywhere.</p><svg id="trace" aria-label="Tracing area"></svg><p id="traceSay" role="status" style="margin-top:.7rem">Take about 3 seconds.</p><div class="row">${btn('useTrace', 'Use suggested settings', 'id="useTrace" class="go" disabled')}</div>
    <h3>Or set them yourself</h3>${step('smooth', 'Smoothing (0 to 10)', set.smooth)}${step('eager', 'How readily to fix shapes', { 1: 'Low', 2: 'Mid', 3: 'High' }[set.eager])}${step('slop', 'Ignore small movements', set.slop)}${step('repeat', 'Ignore repeat presses (seconds)', set.repeat / 1000)}${step('join', 'Rejoin accidental lifts (seconds)', set.join / 1000)}${step('size', 'Button size', set.size)}
    ${step('power', 'Magnifier strength', set.power + '×')}${toggle('lens', 'Magnifier', set.lens)}${toggle('noHold', 'Click to start and stop, no holding', set.noHold)}${toggle('snap', 'Snap into line', set.snap)}${toggle('penOnly', 'Only the pen draws, fingers move the page', set.penOnly)}${end(btn('reset', 'Reset all'))}`;
  if (name === 'help') h = `<h2>How to use Evenly Drawn</h2><h3>Draw</h3><p>Sketch roughly. A shaky circle becomes a circle. If the guess is wrong, pick another reading under the page.</p><h3>Make in area</h3><p>Mark a box, then pick a shape or describe it: “5 lines”, “3 red circles in a row”, “3 by 4 grid of squares”, “thick blue border”.</p><h3>Templates</h3><p>Press Save as template to keep a design for reuse. Under New, each use starts a fresh copy. To change it quickly, press Select and edit the words and colors in the list on the right.</p><h3>Magnifier</h3><p>Shows a steadied, enlarged view beside the pointer. Presses land on its cross, not on the shaky pointer.</p><h3>Crop</h3><p>Select a picture and press Crop. The frame stays still while you move and zoom the photo inside it, and it can be a circle, star or other shape.</p><h3>Effects</h3><p>Select something and scroll to Effects for a shadow, a blend of two colors, or see-through. The page can be blended too, under Page color.</p><h3>Other sizes</h3><p>Press Make a copy to turn one design into a post, story, banner and more at once.</p><h3>Reshape and lock</h3><p>Select one shape and press Reshape to bend it with a few large points. Lock in place stops something being picked or moved by accident; words and colors can still be changed under Quick changes.</p><h3>Smooth</h3><p>After drawing, press Smooth more. Later, select anything and press Smooth under Clean up. It can be turned up, down or off, and corners can stay sharp or be rounded.</p><h3>Make equal</h3><p>Select several things and press Make equal to match their size, thickness, angle and gaps.</p><h3>Tidy up</h3><p>Select several things and press Tidy up. They are straightened, matched in size and lined up.</p>
    ${Speech ? '<h3>Speaking</h3><p>The Speak button uses your browser’s speech service. Some browsers, including Chrome, send the sound to their maker to turn it into words. Everything else stays on this computer.</p>' : ''}
    <h3>Keys</h3><dl><dt>D, A, S, T, M</dt><dd>Draw, Area, Select, Text, Move page</dd><dt>Ctrl+Z, Ctrl+Y</dt><dd>Undo, redo</dd><dt>Arrows</dt><dd>Move what is selected</dd><dt>[ and ]</dt><dd>Previous or next item</dd><dt>+ and −</dt><dd>Zoom</dd><dt>G</dt><dd>Magnifier on or off</dd><dt>Esc</dt><dd>Cancel</dd></dl>${end()}`;
  if (!h) return;
  d.dataset.name = name; keepFocus(d, h); if (!d.open) d.showModal();
  if (name === 'steady') setupTrace();
  if (name === 'new') fillCards('templates'); if (name === 'designs') fillCards('designs');
}

/* ================= other sizes ================= */
/** The open design laid out for another page size. */
function inSize(w, h) { const d = Shapes.reflow(doc, w, h); inSize.small = d.small; delete d.small; return d; }
async function makeSizes(list) {
  const base = doc.name.slice(0, 55), tiny = [], made = list.map(([label, w, h]) => { const d = inSize(w, h); d.name = `${base} - ${label}`; if (inSize.small) tiny.push(label); return d; });
  const note = tiny.length ? ` Some words are small in: ${tiny.join(', ')}.` : ' Check it and adjust anything you like.';
  if (made.length === 1) return openDoc(made[0], `Made “${list[0][0]}” as a new design.${note}`);
  try {
    for (const [i, d] of made.entries()) { await Library.put('designs', { id: d.id, t: Date.now() + i, doc: d }); known.add(d.id); }
    openDialog('designs'); say(`Made ${made.length} new sizes.`); $('berr').textContent = `Made ${made.length} new designs. They are first in the list below.${note}`;
  } catch (e) { $('cerr').textContent = 'The new sizes could not be saved. ' + e.message; }
}

/* ================= my designs and templates ================= */
async function fillCards(kind) {
  let html;
  try {
    const list = await Library.all(kind);
    for (const d of list) await Library.loadPictures(d.doc);
    html = list.map(({ id, doc: d }) => {
      const here = kind === 'designs' && id === doc.id, act = (a, l, x = '') => btn(`lib:${a}:${id}`, l, x);
      return `<div class="card"><div class="pic">${Exporter.svg(d, { words: 'none' })}</div><b>${esc(d.name)}</b>${kind === 'designs' ? (here ? '<span class="hint">Open now</span>' : act('open', 'Open')) + act('copy', 'Make a copy') : act('use', 'Start a copy', 'class="go"') + act('insert', 'Add to this page')}
        ${here ? '' : dropping === id ? `<span>Delete for good?</span><div class="row">${act('keep', 'Keep')}${act('drop', 'Delete', 'class="stop"')}</div>` : act('ask', 'Delete', 'class="stop"')}</div>`;
    }).join('') || `<p class="hint">${kind === 'designs' ? 'Nothing saved yet. Designs appear here as soon as you draw something.' : 'None yet. Press “Save as template” at the top to turn a design into one.'}</p>`;
  } catch (e) { html = `<p>${esc(e.message)}</p>`; }
  const box = $('mine'); if (box && $('dlg').dataset.name === (kind === 'designs' ? 'designs' : 'new')) keepFocus(box, html);
}
async function libraryAction(what, id) {
  const kind = $('dlg').dataset.name === 'designs' ? 'designs' : 'templates';
  if (what === 'ask' || what === 'keep') { dropping = what === 'ask' ? id : null; return fillCards(kind); }
  try {
    if (what === 'drop') { if (dropping !== id) return; await Library.del(kind, id); known.delete(id); dropping = null; return fillCards(kind); }
    const item = await Library.get(kind, id); if (!item) return fillCards(kind);
    await Library.loadPictures(item.doc);
    const d = Shapes.cleanDoc(item.doc);
    if (what === 'open') return openDoc(d, 'Opened.');
    if (what === 'insert') return insert(d);
    d.id = Shapes.newId(); if (what === 'copy') d.name = (d.name.replace(/ copy( \d+)?$/, '') + ' copy').slice(0, 80);
    openDoc(d, what === 'use' ? 'This is a fresh copy. Change the words and colors on the right. Your template stays as it was.' : 'This is a copy. The original has not changed.');
  } catch (e) { say('That did not work. ' + e.message); }
}
function insert(d) { // drop a template onto the open page as one movable piece
  if (!d.objs.length) return;
  const room = area || { x: doc.w * 0.1, y: doc.h * 0.1, w: doc.w * 0.8, h: doc.h * 0.8 }, k = area ? Math.min(room.w / d.w, room.h / d.h) : Math.min(1, room.w / d.w, room.h / d.h);
  const tag = doc.next++, objs = d.objs.map(o => { const { lock, ...free } = o, c = { ...free, ...(o.sh ? { sh: { ...o.sh, s: o.sh.s * k } } : {}), id: doc.next++, g: tag, sw: Math.max(0.5, o.sw * k) }; doc.objs.push(c); return c; });
  scale(objs, k, { x: 0, y: 0 }); objs.forEach(o => { o.cx += room.x + (room.w - d.w * k) / 2; o.cy += room.y + (room.h - d.h * k) / 2; });
  $('dlg').close(); setTool('select'); sel = new Set(objs.map(o => o.id)); done('Added as one group. Press Ungroup to change its parts.');
}
async function saveTemplate(how) {
  const name = $('tname').value.trim().slice(0, 80); if (!name) { $('terr').textContent = 'Please give it a name.'; return; }
  try {
    const same = (await Library.all('templates')).find(t => t.doc.name === name);
    if (same && how !== 'replace' && how !== 'both') { $('terr').textContent = `You already have a template called “${name}”.`; $('tbtn').innerHTML = btn('tplSave:replace', 'Replace the old one') + ' ' + btn('tplSave:both', 'Keep both', 'class="go"'); return; }
    let d = JSON.parse(JSON.stringify(doc));
    if (piece) {
      const objs = d.objs.filter(o => sel.has(o.id)), pad = Math.max(...objs.map(o => o.stroke === 'none' ? 0 : o.sw)) / 2 + 2, b = Shapes.union(objs);
      const w = Math.max(50, b.w + pad * 2), h = Math.max(50, b.h + pad * 2); objs.forEach(o => { o.cx += w / 2 - b.cx; o.cy += h / 2 - b.cy; });
      d = { ...d, w, h, bg: 'none', objs };
    }
    d.name = name; d.id = same && how === 'replace' ? same.id : Shapes.newId();
    await Library.put('templates', { id: d.id, t: Date.now(), doc: d });
    $('dlg').close(); say(`Saved the template “${name}”. Find it under New.`, [{ act: 'dlg:new', label: 'See my templates' }]);
  } catch (e) { $('terr').textContent = 'The template could not be saved. ' + e.message; }
}

/* ================= pictures ================= */
async function readPicture(file) { // any image the browser can show -> a sensibly sized PNG or JPG
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url; try { await img.decode(); } catch { throw new Error('That file is not a picture this browser can read.'); }
    const nw = img.naturalWidth || 800, nh = img.naturalHeight || 800, vector = file.type === 'image/svg+xml', k = vector ? 1600 / Math.max(nw, nh) : Math.min(1, 2400 / Math.max(nw, nh));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(nw * k)); c.height = Math.max(1, Math.round(nh * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const photo = /jpe?g|heic|heif/.test(file.type), src = c.toDataURL(photo ? 'image/jpeg' : 'image/png', 0.9);
    if (src.length < 100) throw new Error('That picture is too large for this browser.');
    return { src, w: c.width, h: c.height };
  } finally { URL.revokeObjectURL(url); }
}
async function addPicture(file, replaceId) {
  say('Adding your picture…');
  let p; try { p = await readPicture(file); } catch (e) { return say(e.message); }
  const id = Shapes.newId(); Shapes.assets.set(id, p.src);
  let kept = true; try { await Library.put('pictures', { id, t: Date.now(), src: p.src }); } catch { kept = false; }
  const old = replaceId && doc.objs.find(o => o.id === replaceId), framed = old && Shapes.isCropped(old), room = old ? Shapes.bounds({ ...old, rot: 0 }) : area || { x: doc.w * 0.1, y: doc.h * 0.1, w: doc.w * 0.8, h: doc.h * 0.8 };
  const k = Math.min(room.w / p.w, room.h / p.h), look = { img: id, ar: p.w / p.h, z: 1, fx: 0.5, fy: 0.5 }, size = framed ? {} : { w: p.w * k, h: p.h * k }; // a cropped picture keeps its frame
  let o = old; if (old) Object.assign(old, look, size); else o = add({ k: 'image', ...look, ...size, cx: room.x + room.w / 2, cy: room.y + room.h / 2, rot: 0, stroke: 'none', fill: 'none' });
  setTool('select'); sel = new Set([o.id]); done(kept ? (old ? 'Picture replaced.' : 'Picture added. Move or resize it like anything else.') : 'Picture added, but this browser could not store it. Use “Save this design” under My designs.');
  say($('say').textContent, [{ act: 'crop', label: 'Crop' }]);
}
$('pic').addEventListener('change', e => { const f = e.target.files[0], id = picFor; e.target.value = ''; picFor = null; if (f) addPicture(f, id); });
document.addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])].find(q => q.type.startsWith('image/')); if (f && !$('dlg').open) { e.preventDefault(); addPicture(f); } });
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { e.preventDefault(); const f = [...e.dataTransfer.files].find(q => q.type.startsWith('image/')); if (f && !$('dlg').open) addPicture(f); });
function backedUp() {
  const t = store.get('backedUp'); if (!t) return 'You have not made a backup yet.';
  const d = Math.floor((Date.now() - t) / 864e5); return `Last backup: ${d < 1 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'}.`;
}
function setupTrace() {
  const s = $('trace'), w = s.clientWidth, y = s.clientHeight / 2; let raw = null; traced = null;
  const base = `<line x1="40" y1="${y}" x2="${w - 40}" y2="${y}" stroke="#8A94A0" stroke-width="4" stroke-linecap="round"/><circle cx="40" cy="${y}" r="14" fill="#1E8E4E"/><circle cx="${w - 40}" cy="${y}" r="14" fill="#B3202C"/>`;
  s.innerHTML = base;
  const pt = e => { const r = s.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp }; };
  s.onpointerdown = e => { raw = [pt(e)]; s.setPointerCapture(e.pointerId); };
  s.onpointermove = e => { if (!raw) return; const evs = e.getCoalescedEvents?.() || []; (evs.length ? evs : [e]).forEach(q => raw.push(pt(q))); s.innerHTML = base + `<polyline points="${raw.map(p => p.x + ',' + p.y).join(' ')}" fill="none" stroke="#2447D6" stroke-width="3"/>`; };
  s.onpointerup = s.onpointercancel = () => {
    const m = raw && raw.length > 1 && Math.abs(raw[raw.length - 1].x - raw[0].x) > w * 0.3 && Geo.measureTremor(raw); raw = null;
    if (!m) { $('traceSay').textContent = 'That was too short or too quick to measure. Please trace the whole line slowly.'; return; }
    const a = m.size; traced = { smooth: Geo.clamp(Math.round(3 + a * 0.7), 3, 10), slop: Geo.clamp(Math.round((6 + a * 1.4) / 2) * 2, 6, 40), eager: a > 6 ? 3 : 2, repeat: a > 6 ? 400 : 250, join: a > 6 ? 700 : 500, size: a > 8 ? 2 : set.size };
    const calm = `Suggested: smoothing ${traced.smooth}, ignore movements under ${traced.slop}.`; $('traceSay').textContent = (a < 1.5 ? 'That was a steady line. ' : `Your line moved about ${Math.round(a)} pixels side to side. `) + calm; $('useTrace').disabled = false;
  };
}
function download(blob, ext, name = doc.name) {
  const a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url; a.download = `${name.trim().replace(/[^\p{L}\p{N} _-]+/gu, '').replace(/ +/g, '-') || 'design'}.${ext}`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function doExport() {
  try {
    const f = out.f, blob = f === 'svg' ? await Exporter.svgFile(doc, { clear: out.clear, words: out.words }) : f === 'pdf' ? await Exporter.pdf(doc) : await Exporter.raster(doc, { scale: out.s, type: f === 'png' ? 'image/png' : 'image/jpeg', clear: out.clear });
    download(blob, f); $('dlg').close(); say(`Exported ${f.toUpperCase()} to your downloads folder.`);
  } catch (err) { $('xerr').textContent = 'Export did not work. ' + (err.message || ''); }
}
async function restoreBackup(data) {
  try {
    const n = await Library.restore(data), s = data.extra?.settings;
    if (s && typeof s === 'object') {
      if (!store.get('settings')) for (const k of Object.keys(DEFAULTS)) if (typeof s[k] === typeof DEFAULTS[k] && !Array.isArray(s[k]) && (typeof s[k] !== 'number' || Number.isFinite(s[k])) && (k !== 'font' || Object.hasOwn(Shapes.FONTS, s[k]))) set[k] = s[k];
      if (Array.isArray(s.brand)) set.brand = [...new Set([...set.brand, ...s.brand.filter(c => /^#[0-9A-F]{6}$/.test(c))])].slice(0, 10);
      set.eager = Geo.clamp(Math.round(set.eager), 1, 3); set.size = Geo.clamp(Math.round(set.size), 1, 3); set.smooth = Geo.clamp(set.smooth, 0, 10); set.power = Geo.clamp(set.power, 2, 6); keepSettings();
    }
    (await Library.all('designs')).forEach(d => known.add(d.id)); render(); openDialog('designs');
    say(`Brought back ${n.designs} designs and ${n.templates} templates.${n.same ? ` ${n.same} were already here.` : ''}${n.bad ? ` ${n.bad} could not be read.` : ''}`); $('berr').textContent = $('say').textContent;
  } catch (e) { say('The backup could not be fully brought back. ' + e.message); if ($('berr')) $('berr').textContent = $('say').textContent; }
}
$('file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let data = null; try { data = JSON.parse(await f.text()); } catch { /* reported below */ }
  if (['evenly-drawn-backup', 'steady-draw-backup'].includes(data?.app)) return restoreBackup(data);
  let d; try { d = Shapes.unpack(data); }
  catch { if ($('dlg').open) $('dlg').close(); return say('That file is not a Evenly Drawn design. Look for one ending in .evenly.json.'); }
  let lost = false; for (const id of Shapes.picturesIn(d)) try { await Library.put('pictures', { id, t: Date.now(), src: Shapes.assets.get(id) }); } catch { lost = true; }
  openDoc(d, lost ? 'Opened, but this browser could not store its pictures. Keep the file.' : 'Opened.');
});
function listen(to) {
  if (ear) { ear.stop(); return; }
  ear = new Speech(); ear.lang = navigator.language || 'en-US'; ear.interimResults = false; say('Listening. Speak now.');
  let heard = false;
  ear.onresult = e => { heard = true; const t = e.results[0][0].transcript; if (to === 'ask') ask(t); else { const o = picked()[0]; if (o?.k === 'text') { o.text = o.text === 'Your text' ? t : o.text + ' ' + t; rewrap(o); done('Added what you said.'); } } };
  ear.onerror = e => { heard = true; say(e.error === 'not-allowed' ? 'The browser is not allowed to use the microphone.' : 'I could not hear that. Try again, or type it.'); };
  ear.onend = () => { ear = null; if (!heard) say('I did not hear anything. Try again, or type it.'); };
  try { ear.start(); } catch { ear = null; say('Speech is not available right now. Please type it.'); }
}

try { await Library.open(); await Library.loadPictures(doc); (await Library.all('designs')).forEach(d => known.add(d.id)); if (doc.objs.length) save(); Library.clean(doc).catch(() => {}); } catch { /* files still work */ }
fit(); setTool('draw');
if (doc.objs.length) say('Welcome back. Your last design is here.');
else if (!store.get('settings')) say('Welcome. Draw something, or match the app to your hand first.', [{ act: 'dlg:steady', label: 'Match to my hand' }]);
window.evenly = { get doc() { return doc; }, get sel() { return sel; }, get area() { return area; }, get view() { return view; } }; // for tests
})();
