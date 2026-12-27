// Design -> SVG, PNG, JPG, PDF. Everything happens on this computer.
const Exporter = (() => {
  const S = typeof Shapes !== 'undefined' ? Shapes : require('./shapes.js');
  const F = typeof Fonts !== 'undefined' ? Fonts : require('./fonts.js');
  // Escapes markup and drops characters that would make the file invalid XML.
  const esc = t => t.replace(/[^\x09\x0a\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
  const ink = o => o.fill !== 'none' ? o.fill : o.stroke !== 'none' ? o.stroke : '#17212B'; // text color
  let clips = 0;
  const n2 = v => Math.round(v * 100) / 100;
  const dashOf = o => [o.sw * 2.5, o.sw * 2.2];

  function objSVG(o, shapesForText = false) {
    const tf = `transform="translate(${n2(o.cx)} ${n2(o.cy)})${o.rot ? ` rotate(${n2(o.rot)})` : ''}"`;
    if (o.k === 'image') {
      const src = S.assets.get(o.img), at = b => `x="${n2(b.x)}" y="${n2(b.y)}" width="${n2(b.w)}" height="${n2(b.h)}"`, frame = { x: -o.w / 2, y: -o.h / 2, w: o.w, h: o.h };
      if (!src) return `<rect ${tf} ${at(frame)} fill="#C3CBD3"/>`;
      const pic = (more, b) => `<image ${more} ${at(b)} preserveAspectRatio="none" xlink:href="${src}"/>`;
      if (!S.isCropped(o)) return pic(tf, frame);
      const id = 'crop' + ++clips; // unique even when several designs share one page
      return `<g ${tf}><clipPath id="${id}"><path d="${S.toD(S.outline(o))}"/></clipPath>${pic(`clip-path="url(#${id})"`, S.photoBox(o))}</g>`;
    }
    if (o.k === 'text') {
      const words = shapesForText && F.outline(o);
      if (words) return `<path ${tf} d="${S.toD(words)}" fill="${ink(o)}"/>`;
      const x = n2(o.al === 'l' ? -o.w / 2 : o.al === 'r' ? o.w / 2 : 0), anchor = { l: 'start', r: 'end' }[o.al] || 'middle';
      const rows = S.lines(o.text).map((l, i) => `<tspan x="${x}" y="${n2(-o.h / 2 + o.fs * (1.2 * i + 0.95))}">${esc(l) || ' '}</tspan>`).join('');
      return `<text ${tf} text-anchor="${anchor}" font-family="${esc(S.FONTS[o.font])}" font-size="${n2(o.fs)}"${o.bold ? ' font-weight="bold"' : ''} fill="${ink(o)}" style="font-variant-ligatures:none" xml:space="preserve">${rows}</text>`;
    }
    const open = S.isLine(o) || o.k === 'wave' || (o.k === 'path' && !o.closed);
    return `<path ${tf} d="${S.toD(S.outline(o))}" fill="${open ? 'none' : o.fill}" stroke="${o.stroke}" stroke-width="${n2(o.sw)}" stroke-linecap="round" stroke-linejoin="round"${o.dash ? ` stroke-dasharray="${dashOf(o).map(n2).join(' ')}"` : ''}/>`;
  }
  /* words: 'shapes' (look the same everywhere) or 'live' (still editable as text). */
  function svg(doc, { clear = false, words = 'shapes' } = {}) {
    const bg = clear || doc.bg === 'none' ? '' : `<rect width="${doc.w}" height="${doc.h}" fill="${doc.bg}"/>`;
    const css = words === 'live' ? F.css(doc.objs) : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${doc.w}" height="${doc.h}" viewBox="0 0 ${doc.w} ${doc.h}">\n${[`<title>${esc(doc.name || '')}</title>`, css && `<style>${css}</style>`, bg, ...doc.objs.map(o => objSVG(o, words === 'shapes'))].filter(Boolean).join('\n')}\n</svg>\n`;
  }
  /* Cropped pictures are cut down to what shows, so files are smaller and nobody
     can recover the hidden part from an exported design. */
  async function withCutPictures(doc, work) {
    const made = [];
    try {
      const objs = [];
      for (const o of doc.objs) {
        if (o.k !== 'image' || !S.isCropped(o) || !S.assets.has(o.img)) { objs.push(o); continue; }
        const src = S.assets.get(o.img), img = new Image(); img.src = src; await img.decode();
        const b = S.photoBox(o), per = img.naturalWidth / b.w, k = Math.min(per, 4000 / Math.max(o.w, o.h)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(o.w * k)); c.height = Math.max(1, Math.round(o.h * k));
        const x = c.getContext('2d'), kx = c.width / o.w, ky = c.height / o.h, photo = src.startsWith('data:image/jpeg');
        x.setTransform(kx, 0, 0, ky, c.width / 2, c.height / 2);
        if (o.mask) { const p = new Path2D(S.toD(S.outline(o))); x.fill(p); x.lineWidth = 6 / kx; x.stroke(p); x.globalCompositeOperation = 'source-in'; } // a hair wider than the frame, so edges stay clean
        x.drawImage(img, b.x, b.y, b.w, b.h);
        if (photo) { x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#FFFFFF'; x.fillRect(-o.w, -o.h, o.w * 2, o.h * 2); }
        const id = S.newId(); S.assets.set(id, c.toDataURL(photo ? 'image/jpeg' : 'image/png', 0.93)); made.push(id);
        objs.push({ ...o, img: id, ar: o.w / o.h, z: 1, fx: 0.5, fy: 0.5 });
      }
      return await work({ ...doc, objs });
    } finally { made.forEach(id => S.assets.delete(id)); }
  }
  const svgFile = (doc, opts) => withCutPictures(doc, d => checkedSVG(d, opts));
  function checkedSVG(doc, opts) { // checked before it is handed over
    const text = svg(doc, opts), root = new DOMParser().parseFromString(text, 'image/svg+xml');
    if (root.querySelector('parsererror') || root.documentElement.nodeName !== 'svg') throw new Error('The SVG did not pass its check.');
    if (doc.objs.some(o => o.k === 'image' && !S.assets.has(o.img))) throw new Error('A picture in this design is missing. Replace or delete it first.');
    return new Blob([text], { type: 'image/svg+xml' });
  }
  // Text that has to stay as text because no bundled font covers it.
  const leftAsText = doc => doc.objs.some(o => o.k === 'text' && o.text.trim() && !F.outline(o));

  async function raster(doc, { scale = 2, type = 'image/png', clear = false } = {}) {
    const url = URL.createObjectURL(new Blob([svg(doc, { clear })], { type: 'image/svg+xml' }));
    try {
      const img = new Image(); img.src = url; await img.decode();
      const c = document.createElement('canvas'); c.width = Math.round(doc.w * scale); c.height = Math.round(doc.h * scale);
      const x = c.getContext('2d');
      if (type === 'image/jpeg') { x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, c.width, c.height); }
      x.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, type, 0.94));
      if (!blob) throw new Error('This picture is too large for the browser. Choose a smaller size.');
      return blob;
    } finally { URL.revokeObjectURL(url); }
  }

  /* ---------- PDF: real vector shapes and text, not a picture ---------- */
  const latin = t => /^[\x20-\x7e\n\xa0-\xff]*$/.test(t);
  const canVector = doc => doc.objs.every(o => o.k !== 'text' || latin(o.text) || F.outline(o));
  const PDF_FONTS = { sans: ['Helvetica', 'Helvetica-Bold'], serif: ['Times-Roman', 'Times-Bold'], mono: ['Courier', 'Courier-Bold'] };
  const rgb = c => [1, 3, 5].map(i => n2(parseInt(c.slice(i, i + 2), 16) / 255)).join(' ');
  const f3 = v => String(Math.round(v * 1e4) / 1e4);

  function pdfPage(doc, pics = {}) {
    const out = [`${f3(0.75)} 0 0 -0.75 0 ${f3(doc.h * 0.75)} cm 1 J 1 j`], P = a => a.map(f3).join(' ');
    if (doc.bg !== 'none') out.push(`${rgb(doc.bg)} rg 0 0 ${doc.w} ${doc.h} re f`);
    for (const o of doc.objs) {
      const t = o.rot * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
      out.push(`q ${P([c, s, -s, c, o.cx, o.cy])} cm`);
      const draw = cmds => cmds.map(k => k[0] === 'Z' ? 'h' : P(k.slice(1)) + ' ' + { M: 'm', L: 'l', C: 'c' }[k[0]]).join('\n');
      if (o.k === 'image') { { const b = S.photoBox(o); if (S.isCropped(o)) out.push(draw(S.outline(o)) + ' W n'); if (pics[o.img]) out.push(`${P([b.w, 0, 0, -b.h, b.x, b.y + b.h])} cm /${pics[o.img]} Do`); } out.push('Q'); continue; }
      const words = o.k === 'text' && F.outline(o);
      if (words) { out.push(`${rgb(ink(o))} rg ${draw(words)} f Q`); continue; }
      if (o.k === 'text') {
        const names = Object.keys(PDF_FONTS), font = 'F' + (names.indexOf(o.font) * 2 + (o.bold ? 1 : 0));
        const probe = { ...o, mw: 0 };
        out.push(`${rgb(ink(o))} rg BT /${font} ${f3(o.fs)} Tf`);
        S.lines(o.text).forEach((l, i) => {
          probe.text = l; const w = S.measure(probe).w;
          const str = l.replace(/[\\()]/g, '\\$&');
          out.push(`1 0 0 -1 ${P([o.al === 'l' ? -o.w / 2 : o.al === 'r' ? o.w / 2 - w : -w / 2, -o.h / 2 + o.fs * (1.2 * i + 0.95)])} Tm (${str}) Tj`);
        });
        out.push('ET Q'); continue;
      }
      const open = S.isLine(o) || o.k === 'wave' || (o.k === 'path' && !o.closed), fill = !open && o.fill !== 'none', stroke = o.stroke !== 'none';
      if (fill) out.push(rgb(o.fill) + ' rg');
      if (stroke) out.push(`${rgb(o.stroke)} RG ${f3(o.sw)} w ${o.dash ? `[${P(dashOf(o))}] 0 d` : ''}`);
      out.push(draw(S.outline(o)));
      out.push((fill && stroke ? 'B' : fill ? 'f' : stroke ? 'S' : 'n') + ' Q');
    }
    return out.join('\n');
  }
  // Builds the file as a string of single-byte characters. images: [{name, w, h, data, filter, mask?}]
  function assemble(doc, content, images = []) {
    const fonts = Object.values(PDF_FONTS).flat(), extra = [], first = 5 + fonts.length, refs = [];
    const stream = (dict, data) => `<< ${dict} /Length ${data.length} >>\nstream\n${data}\nendstream`;
    for (const m of images) {
      const dict = (filter, space) => `/Type /XObject /Subtype /Image /Width ${m.w} /Height ${m.h} /ColorSpace /${space} /BitsPerComponent 8 /Filter /${filter}`;
      let soft = '';
      if (m.mask) { extra.push(stream(dict('FlateDecode', 'DeviceGray'), m.mask)); soft = ` /SMask ${first + extra.length - 1} 0 R`; }
      extra.push(stream(dict(m.filter, 'DeviceRGB') + soft, m.data)); refs.push(`/${m.name} ${first + extra.length - 1} 0 R`);
    }
    const objs = [
      '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f3(doc.w * 0.75)} ${f3(doc.h * 0.75)}] /Contents 4 0 R /Resources << /Font << ${fonts.map((_, i) => `/F${i} ${5 + i} 0 R`).join(' ')} >> /XObject << ${refs.join(' ')} >> >> >>`,
      stream('', content), ...fonts.map(f => `<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`), ...extra];
    let s = '%PDF-1.4\n'; const at = [];
    objs.forEach((o, i) => { at.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const x = s.length;
    s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
    const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function chars(bytes) { const out = []; for (let i = 0; i < bytes.length; i += 8192) out.push(String.fromCharCode(...bytes.subarray(i, i + 8192))); return out.join(''); }
  const deflate = async bytes => chars(new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()));
  async function pdfPicture(src, name) {
    const img = new Image(); img.src = src; await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    if (src.startsWith('data:image/jpeg')) return { name, w, h, data: atob(src.split(',')[1]), filter: 'DCTDecode' };
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const px = x.getImageData(0, 0, w, h).data, rgbs = new Uint8Array(w * h * 3), a = new Uint8Array(w * h); let see = false;
    for (let i = 0; i < a.length; i++) { rgbs[i * 3] = px[i * 4]; rgbs[i * 3 + 1] = px[i * 4 + 1]; rgbs[i * 3 + 2] = px[i * 4 + 2]; a[i] = px[i * 4 + 3]; if (a[i] < 255) see = true; }
    return { name, w, h, data: await deflate(rgbs), filter: 'FlateDecode', ...(see ? { mask: await deflate(a) } : {}) };
  }
  const pdf = doc => withCutPictures(doc, makePDF);
  async function makePDF(doc) {
    if (canVector(doc)) {
      const names = {}, pics = [];
      for (const id of S.picturesIn(doc)) if (S.assets.has(id)) { names[id] = 'Im' + pics.length; pics.push(await pdfPicture(S.assets.get(id), names[id])); }
      return new Blob([assemble(doc, pdfPage(doc, names), pics)], { type: 'application/pdf' });
    }
    // Letters no available PDF font covers: place a sharp picture of the page instead.
    const scale = Math.min(3, 8000 / Math.max(doc.w, doc.h)), bytes = new Uint8Array(await (await raster(doc, { scale, type: 'image/jpeg' })).arrayBuffer());
    return new Blob([assemble(doc, `${f3(doc.w * 0.75)} 0 0 ${f3(doc.h * 0.75)} 0 0 cm /Im0 Do`, [{ name: 'Im0', w: Math.round(doc.w * scale), h: Math.round(doc.h * scale), data: chars(bytes), filter: 'DCTDecode' }])], { type: 'application/pdf' });
  }
  return { objSVG, svg, svgFile, leftAsText, raster, pdf, pdfPage, assemble, canVector };
})();
if (typeof module !== 'undefined') module.exports = Exporter;
