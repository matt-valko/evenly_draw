// Design -> SVG, PNG, JPG, PDF. Everything happens on this computer.
const Exporter = (() => {
  const S = typeof Shapes !== 'undefined' ? Shapes : require('./shapes.js');
  const F = typeof Fonts !== 'undefined' ? Fonts : require('./fonts.js');
  /** Escapes markup and drops characters that would make the file invalid XML. */
  const esc = t => t.replace(/[^\x09\x0a\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
  const ink = o => o.fill !== 'none' ? o.fill : o.stroke !== 'none' ? o.stroke : '#17212B'; // text color
  let clips = 0;
  const n2 = v => Math.round(v * 100) / 100;
  const dashOf = o => [o.sw * 2.5, o.sw * 2.2];

  /** The two ends of a blend, in the space of a w by h box around (0,0). */
  function blendLine(dir, w, h) {
    if (dir === 'center') return { r: Math.max(w, h) / 2 };
    return dir === 'across' ? { x1: -w / 2, y1: 0, x2: w / 2, y2: 0 } : dir === 'corner' ? { x1: -w / 2, y1: -h / 2, x2: w / 2, y2: h / 2 } : { x1: 0, y1: -h / 2, x2: 0, y2: h / 2 };
  }
  function blendSVG(id, from, to, dir, w, h, move = '') {
    const l = blendLine(dir, w, h), stops = `<stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to === 'clear' ? from : to}"${to === 'clear' ? ' stop-opacity="0"' : ''}/>`;
    return l.r ? `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${n2(l.r)}"${move}>${stops}</radialGradient>`
      : `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n2(l.x1)}" y1="${n2(l.y1)}" x2="${n2(l.x2)}" y2="${n2(l.y2)}"${move}>${stops}</linearGradient>`;
  }
  const blends = o => o.g2 && S.canBlend(o) && (o.k === 'text' || o.fill !== 'none');
  const seesThrough = o => o.k === 'image' && !!S.assets.get(o.img)?.startsWith('data:image/png'); // a logo casts the shadow of its own outline
  /** An object without its shadow. tint: draw the plain silhouette in one color, for shadows. */
  function bodySVG(o, shapesForText, tint) {
    const tf = `transform="translate(${n2(o.cx)} ${n2(o.cy)})${o.rot ? ` rotate(${n2(o.rot)})` : ''}"`;
    if (o.k === 'image') {
      if (tint) return `<path ${tf} d="${S.toD(S.outline(o))}" fill="${tint}"/>`;
      const src = S.assets.get(o.img), at = b => `x="${n2(b.x)}" y="${n2(b.y)}" width="${n2(b.w)}" height="${n2(b.h)}"`, frame = { x: -o.w / 2, y: -o.h / 2, w: o.w, h: o.h };
      if (!src) return `<rect ${tf} ${at(frame)} fill="#C3CBD3"/>`;
      const pic = (more, b) => `<image ${more} ${at(b)} preserveAspectRatio="none" xlink:href="${src}"/>`;
      if (!S.isCropped(o)) return pic(tf, frame);
      const id = 'crop' + ++clips; // unique even when several designs share one page
      return `<g ${tf}><clipPath id="${id}"><path d="${S.toD(S.outline(o))}"/></clipPath>${pic(`clip-path="url(#${id})"`, S.photoBox(o))}</g>`;
    }
    let defs = '', paint = tint || (o.k === 'text' ? ink(o) : o.fill);
    if (!tint && blends(o)) { const id = 'blend' + ++clips; defs = `<defs>${blendSVG(id, paint, o.g2, o.gd, o.w, o.h)}</defs>`; paint = `url(#${id})`; }
    if (o.k === 'text') {
      const words = shapesForText && F.outline(o);
      if (words) return `${defs}<path ${tf} d="${S.toD(words)}" fill="${paint}"/>`;
      const x = n2(o.al === 'l' ? -o.w / 2 : o.al === 'r' ? o.w / 2 : 0), anchor = { l: 'start', r: 'end' }[o.al] || 'middle';
      const rows = S.lines(o.text).map((l, i) => `<tspan x="${x}" y="${n2(-o.h / 2 + o.fs * (1.2 * i + 0.95))}">${esc(l) || ' '}</tspan>`).join('');
      return `${defs}<text ${tf} text-anchor="${anchor}" font-family="${esc(S.FONTS[o.font])}" font-size="${n2(o.fs)}"${o.bold ? ' font-weight="bold"' : ''} fill="${paint}" style="font-variant-ligatures:none" xml:space="preserve">${rows}</text>`;
    }
    return `${defs}<path ${tf} d="${S.toD(S.outline(o))}" fill="${S.isOpen(o) || o.fill === 'none' ? 'none' : paint}" stroke="${tint && o.stroke !== 'none' ? tint : o.stroke}" stroke-width="${n2(o.sw)}" stroke-linecap="round" stroke-linejoin="round"${o.dash ? ` stroke-dasharray="${dashOf(o).map(n2).join(' ')}"` : ''}/>`;
  }
  function shadowArea(o, sh) { // the part of the page a shadow can reach
    const b = S.bounds(o), m = o.sw + sh.blur * 3 + 4 + (o.k === 'text' ? o.fs * 0.4 : 0);
    return { x: Math.min(b.x, b.x + sh.x) - m, y: Math.min(b.y, b.y + sh.y) - m, w: b.w + Math.abs(sh.x) + m * 2, h: b.h + Math.abs(sh.y) + m * 2 };
  }
  /** An object's shadow. only: leave the object itself out, for pictures of shadows in a PDF. */
  function shadowSVG(o, sh, shapesForText, only) {
    const a = shadowArea(o, sh), id = 'shade' + ++clips, area = `filterUnits="userSpaceOnUse" x="${n2(a.x)}" y="${n2(a.y)}" width="${n2(a.w)}" height="${n2(a.h)}" color-interpolation-filters="sRGB"`;
    if (seesThrough(o)) return `<defs><filter id="${id}" ${area}><feGaussianBlur in="SourceAlpha" stdDeviation="${n2(sh.blur)}"/><feOffset dx="${n2(sh.x)}" dy="${n2(sh.y)}" result="b"/><feFlood flood-color="${sh.c}" flood-opacity="${sh.op}"/><feComposite in2="b" operator="in"${only ? '' : ' result="s"'}/>${only ? '' : '<feMerge><feMergeNode in="s"/><feMergeNode in="SourceGraphic"/></feMerge>'}</filter></defs><g filter="url(#${id})">${bodySVG(o, shapesForText)}</g>`;
    const cast = bodySVG({ ...o, cx: o.cx + sh.x, cy: o.cy + sh.y }, shapesForText, sh.c);
    // A crisp shadow is a plain copy, which every design app understands.
    return sh.blur ? `<defs><filter id="${id}" ${area}><feGaussianBlur stdDeviation="${n2(sh.blur)}"/></filter></defs><g opacity="${sh.op}" filter="url(#${id})">${cast}</g>` : cast;
  }
  /**
   * One object as SVG markup, with its effects. The screen uses this too.
   * @param {Shape} o
   * @param {boolean} [shapesForText] draw words as outlines
   */
  function objSVG(o, shapesForText = false) {
    const sh = S.shadowOf(o), see = o.op && o.op < 1;
    const inner = !sh ? bodySVG(o, shapesForText) : shadowSVG(o, sh, shapesForText) + (seesThrough(o) ? '' : bodySVG(o, shapesForText));
    return sh || see || blends(o) ? `<g${see ? ` opacity="${n2(o.op)}"` : ''}>${inner}</g>` : inner;
  }
  function pageSVG(doc, more = '') { // the page itself, plain or blended
    if (!doc.bg2 || doc.bg === 'none') return `<rect width="${doc.w}" height="${doc.h}" fill="${doc.bg}"${more}/>`;
    const id = 'page' + ++clips;
    return `<g><defs>${blendSVG(id, doc.bg, doc.bg2, doc.bgd, doc.w, doc.h, ` gradientTransform="translate(${doc.w / 2} ${doc.h / 2})"`)}</defs><rect width="${doc.w}" height="${doc.h}" fill="url(#${id})"${more}/></g>`;
  }
  /**
   * A whole design as SVG text.
   * @param {Doc} doc
   * @param {{clear?: boolean, words?: 'shapes'|'live'|'none'}} [opts] clear: leave the page color out.
   *   words: 'shapes' look the same everywhere, 'live' can still be edited as text, 'none' is text without its fonts, for previews
   */
  function svg(doc, { clear = false, words = 'shapes' } = {}) {
    const bg = clear || doc.bg === 'none' ? '' : pageSVG(doc);
    const css = words === 'live' ? F.css(doc.objs) : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${doc.w}" height="${doc.h}" viewBox="0 0 ${doc.w} ${doc.h}">\n${[`<title>${esc(doc.name || '')}</title>`, css && `<style>${css}</style>`, bg, ...doc.objs.map(o => objSVG(o, words === 'shapes'))].filter(Boolean).join('\n')}\n</svg>\n`;
  }
  /**
   * Runs work(doc) with cropped pictures cut down to what shows, so files are smaller and
   * nobody can recover the hidden part from an exported design.
   */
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
  /**
   * A checked SVG file.
   * @returns {Promise<Blob>}
   */
  const svgFile = (doc, opts) => withCutPictures(doc, d => checkedSVG(d, opts));
  function checkedSVG(doc, opts) { // checked before it is handed over
    const text = svg(doc, opts), root = new DOMParser().parseFromString(text, 'image/svg+xml');
    if (root.querySelector('parsererror') || root.documentElement.nodeName !== 'svg') throw new Error('The SVG did not pass its check.');
    if (doc.objs.some(o => o.k === 'image' && !S.assets.has(o.img))) throw new Error('A picture in this design is missing. Replace or delete it first.');
    return new Blob([text], { type: 'image/svg+xml' });
  }
  /** True when some words have to stay as text because no bundled font covers them. */
  const leftAsText = doc => doc.objs.some(o => o.k === 'text' && o.text.trim() && !F.outline(o));

  /**
   * A picture of the design. scale 2 doubles the page size in pixels.
   * @returns {Promise<Blob>}
   */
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

  /**
   * The drawing commands of a PDF page.
   * pics: names of placed pictures. shades: per object, a ready-made picture of its blurred shadow.
   * res collects what the drawing refers to: blends, settings and see-through groups.
   */
  function pdfPage(doc, pics = {}, shades = new Map(), res = { shading: [], state: [], forms: [] }) {
    const P = a => a.map(f3).join(' '), draw = cmds => cmds.map(k => k[0] === 'Z' ? 'h' : P(k.slice(1)) + ' ' + { M: 'm', L: 'l', C: 'c' }[k[0]]).join('\n');
    const state = d => 'Gs' + (res.state.push(d) - 1), form = (box, space, data) => res.forms.push({ box: P(box), space, data }) - 1;
    const shading = (space, c0, c1, l) => 'Sh' + (res.shading.push(`<< /ShadingType ${l.r ? 3 : 2} /ColorSpace /${space} /Coords [${l.r ? P([0, 0, 0, 0, 0, l.r]) : P([l.x1, l.y1, l.x2, l.y2])}] /Extend [true true] /Function << /FunctionType 2 /Domain [0 1] /C0 [${c0}] /C1 [${c1}] /N 1 >> >>`) - 1);
    // Paints a blend over everything inside the current clip.
    function blend(from, to, dir, w, h) {
      const l = blendLine(dir, w, h), sh = `/${shading('DeviceRGB', rgb(from), rgb(to === 'clear' ? from : to), l)} sh`; if (to !== 'clear') return sh;
      const m = Math.max(w, h) * 2 + 50, mask = form([-m, -m, m, m], 'DeviceGray', `/${shading('DeviceGray', '1', '0', l)} sh`);
      return `/${state(`<< /Type /ExtGState /SMask << /Type /Mask /S /Luminosity /G FORM${mask} >> >>`)} gs ${sh}`;
    }
    function body(o, tint) {
      const t = o.rot * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), out = [`q ${P([c, s, -s, c, o.cx, o.cy])} cm`], mix = !tint && blends(o);
      const end = () => { out.push('Q'); return out.join('\n'); };
      if (o.k === 'image') {
        const b = S.photoBox(o); if (tint) { out.push(`${rgb(tint)} rg ${draw(S.outline(o))} f`); return end(); }
        if (S.isCropped(o)) out.push(draw(S.outline(o)) + ' W n');
        if (pics[o.img]) out.push(`${P([b.w, 0, 0, -b.h, b.x, b.y + b.h])} cm /${pics[o.img]} Do`);
        return end();
      }
      if (o.k === 'text') {
        const words = F.outline(o), color = tint || ink(o);
        if (words) { out.push(mix ? `${draw(words)} W n ${blend(color, o.g2, o.gd, o.w, o.h)}` : `${rgb(color)} rg ${draw(words)} f`); return end(); }
        const names = Object.keys(PDF_FONTS), font = 'F' + (names.indexOf(o.font) * 2 + (o.bold ? 1 : 0)), probe = { ...o, mw: 0 };
        out.push(`${rgb(color)} rg BT /${font} ${f3(o.fs)} Tf${mix ? ' 7 Tr' : ''}`); // 7: use the words as a clip
        S.lines(o.text).forEach((l, i) => {
          probe.text = l; const w = S.measure(probe).w, str = l.replace(/[\\()]/g, '\\$&');
          out.push(`1 0 0 -1 ${P([o.al === 'l' ? -o.w / 2 : o.al === 'r' ? o.w / 2 - w : -w / 2, -o.h / 2 + o.fs * (1.2 * i + 0.95)])} Tm (${str}) Tj`);
        });
        out.push('ET'); if (mix) out.push(blend(color, o.g2, o.gd, o.w, o.h)); return end();
      }
      const fill = !S.isOpen(o) && o.fill !== 'none', stroke = o.stroke !== 'none', path = draw(S.outline(o));
      if (mix) out.push(`q ${path} W n ${blend(o.fill, o.g2, o.gd, o.w, o.h)} Q`);
      else if (fill) out.push(rgb(tint || o.fill) + ' rg');
      if (stroke) out.push(`${rgb(tint || o.stroke)} RG ${f3(o.sw)} w ${o.dash ? `[${P(dashOf(o))}] 0 d` : ''}`);
      out.push(path, fill && !mix && stroke ? 'B' : fill && !mix ? 'f' : stroke ? 'S' : 'n'); return end();
    }
    const out = [`${f3(0.75)} 0 0 -0.75 0 ${f3(doc.h * 0.75)} cm 1 J 1 j`];
    if (doc.bg !== 'none') out.push(doc.bg2 ? `q 0 0 ${doc.w} ${doc.h} re W n 1 0 0 1 ${P([doc.w / 2, doc.h / 2])} cm ${blend(doc.bg, doc.bg2, doc.bgd, doc.w, doc.h)} Q` : `${rgb(doc.bg)} rg 0 0 ${doc.w} ${doc.h} re f`);
    for (const o of doc.objs) {
      const sh = S.shadowOf(o), ready = shades.get(o), parts = [];
      if (ready) parts.push(`q ${P([ready.w, 0, 0, -ready.h, ready.x, ready.y + ready.h])} cm /${ready.name} Do Q`);
      else if (sh && !sh.blur) parts.push(body({ ...o, cx: o.cx + sh.x, cy: o.cy + sh.y }, sh.c));
      parts.push(body(o));
      if (o.op && o.op < 1) { // faded as one piece, so overlapping parts do not show through each other
        const f = form([0, 0, doc.w, doc.h], 'DeviceRGB', '1 J 1 j ' + parts.join('\n')); out.push(`q /${state(`<< /Type /ExtGState /ca ${f3(o.op)} /CA ${f3(o.op)} >>`)} gs /Fm${f} Do Q`);
      } else out.push(...parts);
    }
    return out.join('\n');
  }
  /**
   * Builds the PDF file as single-byte characters around the drawing commands.
   * images: [{name, w, h, data, filter, mask?}]
   */
  function assemble(doc, content, images = [], res = { shading: [], state: [], forms: [] }) {
    const fonts = Object.values(PDF_FONTS).flat(), extra = [], first = 5 + fonts.length, refs = [];
    const stream = (dict, data) => `<< ${dict} /Length ${data.length} >>\nstream\n${data}\nendstream`;
    for (const m of images) {
      const dict = (filter, space) => `/Type /XObject /Subtype /Image /Width ${m.w} /Height ${m.h} /ColorSpace /${space} /BitsPerComponent 8 /Filter /${filter}`;
      let soft = '';
      if (m.mask) { extra.push(stream(dict('FlateDecode', 'DeviceGray'), m.mask)); soft = ` /SMask ${first + extra.length - 1} 0 R`; }
      extra.push(stream(dict(m.filter, 'DeviceRGB') + soft, m.data)); refs.push(`/${m.name} ${first + extra.length - 1} 0 R`);
    }
    // One shared list of resources, used by the page and by every group in it.
    const shAt = first + extra.length, gsAt = shAt + res.shading.length, fmAt = gsAt + res.state.length, resAt = fmAt + res.forms.length, list = (n, a, from) => a.map((_, i) => `/${n}${i} ${from + i} 0 R`).join(' ');
    extra.push(...res.shading, ...res.state.map(d => d.replace(/FORM(\d+)/, (_, i) => `${fmAt + +i} 0 R`)),
      ...res.forms.map(f => stream(`/Type /XObject /Subtype /Form /BBox [${f.box}] /Group << /S /Transparency /CS /${f.space} >> /Resources ${resAt} 0 R`, f.data)),
      `<< /Font << ${fonts.map((_, i) => `/F${i} ${5 + i} 0 R`).join(' ')} >> /XObject << ${refs.join(' ')} ${list('Fm', res.forms, fmAt)} >> /Shading << ${list('Sh', res.shading, shAt)} >> /ExtGState << ${list('Gs', res.state, gsAt)} >> >>`);
    const objs = [
      '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f3(doc.w * 0.75)} ${f3(doc.h * 0.75)}] /Contents 4 0 R /Resources ${resAt} 0 R /Group << /S /Transparency /CS /DeviceRGB >> >>`,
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
  /**
   * A one-page PDF with real shapes and words.
   * @returns {Promise<Blob>}
   */
  const pdf = doc => withCutPictures(doc, makePDF);
  async function makePDF(doc) {
    if (canVector(doc)) {
      const names = {}, pics = [];
      for (const id of S.picturesIn(doc)) if (S.assets.has(id)) { names[id] = 'Im' + pics.length; pics.push(await pdfPicture(S.assets.get(id), names[id])); }
      const shades = new Map(), res = { shading: [], state: [], forms: [] };
      for (const o of doc.objs) { // PDF has no blur, so soft shadows are placed as small see-through pictures
        const sh = S.shadowOf(o); if (!sh || (!sh.blur && !seesThrough(o))) continue;
        const a = shadowArea(o, sh), k = Math.min(3, 2400 / Math.max(a.w, a.h), sh.blur ? Math.max(1, 12 / sh.blur) : 3), name = 'Im' + pics.length;
        const text = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${n2(a.w)}" height="${n2(a.h)}" viewBox="${[a.x, a.y, a.w, a.h].map(n2).join(' ')}">${shadowSVG(o, sh, true, true)}</svg>`;
        const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' })), img = new Image(), c = document.createElement('canvas');
        try { img.src = url; await img.decode(); c.width = Math.ceil(a.w * k); c.height = Math.ceil(a.h * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); } finally { URL.revokeObjectURL(url); }
        pics.push(await pdfPicture(c.toDataURL('image/png'), name)); shades.set(o, { ...a, name });
      }
      const content = pdfPage(doc, names, shades, res);
      return new Blob([assemble(doc, content, pics, res)], { type: 'application/pdf' });
    }
    // Letters no available PDF font covers: place a sharp picture of the page instead.
    const scale = Math.min(3, 8000 / Math.max(doc.w, doc.h)), bytes = new Uint8Array(await (await raster(doc, { scale, type: 'image/jpeg' })).arrayBuffer());
    return new Blob([assemble(doc, `${f3(doc.w * 0.75)} 0 0 ${f3(doc.h * 0.75)} 0 0 cm /Im0 Do`, [{ name: 'Im0', w: Math.round(doc.w * scale), h: Math.round(doc.h * scale), data: chars(bytes), filter: 'DCTDecode' }])], { type: 'application/pdf' });
  }
  return { pageSVG, objSVG, svg, svgFile, leftAsText, raster, pdf, pdfPage, assemble, canVector };
})();
if (typeof module !== 'undefined') module.exports = Exporter;
