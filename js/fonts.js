// Bundled fonts: shows them on the page and turns words into outlines for export,
// so a design looks the same in every app, even where the font is not installed.
const Fonts = (() => {
  const isNode = typeof module !== 'undefined';
  const data = isNode ? require('./fontdata.js') : FontData, ot = isNode ? require('./opentype.js') : opentype;
  const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer, parsed = {};
  const weight = o => o.bold && data[o.font]?.bold ? 'bold' : 'regular';

  /** Makes the bundled fonts available to the page. */
  async function load() {
    await Promise.allSettled(Object.values(data).flatMap(f => ['regular', 'bold'].filter(w => f[w]).map(async w => {
      const face = new FontFace(f.family, bytes(f[w]), { weight: w === 'bold' ? '700' : f.bold ? '400' : '400 700' });
      document.fonts.add(await face.load());
    })));
  }
  function face(o) {
    if (!data[o.font]) return null;
    const w = weight(o); return parsed[o.font + w] ||= ot.parse(bytes(data[o.font][w]));
  }
  /** Outline commands around the middle of the text box, or null when a letter is not in the font. */
  function outline(o) {
    const f = face(o), rows = o.text.split('\n');
    if (!f || !rows.every(r => [...r].every(c => f.charToGlyphIndex(c) > 0))) return null;
    const how = { kerning: true, features: { liga: false, rlig: false } }, out = [];
    rows.forEach((r, i) => {
      if (!r.trim()) return;
      const w = f.getAdvanceWidth(r, o.fs, how), x = o.al === 'l' ? -o.w / 2 : o.al === 'r' ? o.w / 2 - w : -w / 2;
      let px = 0, py = 0;
      for (const c of f.getPath(r, x, -o.h / 2 + o.fs * (1.2 * i + 0.95), o.fs, how).commands) {
        if (c.type === 'Z') out.push(['Z']);
        else if (c.type === 'Q') out.push(['C', px + (c.x1 - px) * 2 / 3, py + (c.y1 - py) * 2 / 3, c.x + (c.x1 - c.x) * 2 / 3, c.y + (c.y1 - c.y) * 2 / 3, c.x, c.y]);
        else if (c.type === 'C') out.push(['C', c.x1, c.y1, c.x2, c.y2, c.x, c.y]);
        else out.push([c.type, c.x, c.y]);
        if (c.type !== 'Z') { px = c.x; py = c.y; }
      }
    });
    return out;
  }
  /** @font-face rules for the fonts a design uses, for SVG files that keep words editable. */
  function css(objs) {
    const used = new Set(objs.filter(o => o.k === 'text' && data[o.font]).map(o => o.font + ':' + weight(o)));
    return [...used].map(u => { const [f, w] = u.split(':'); return `@font-face{font-family:"${data[f].family}";font-weight:${w === 'bold' ? 700 : data[f].bold ? 400 : '400 700'};src:url(data:font/ttf;base64,${data[f][w]}) format("truetype")}`; }).join('');
  }
  return { data, load, outline, css };
})();
if (typeof module !== 'undefined') module.exports = Fonts;
