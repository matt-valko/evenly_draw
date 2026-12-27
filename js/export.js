// Design -> SVG, PNG, JPG, PDF. Everything happens on this computer.
const Exporter = (() => {
  const S = typeof Shapes !== 'undefined' ? Shapes : require('./shapes.js');
  const esc = t => t.replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]).replace(/[\x00-\x08\x0b-\x1f]/g, '');
  const n2 = v => Math.round(v * 100) / 100;
  const dashOf = o => [o.sw * 2.5, o.sw * 2.2];

  function objSVG(o) {
    const tf = `transform="translate(${n2(o.cx)} ${n2(o.cy)})${o.rot ? ` rotate(${n2(o.rot)})` : ''}"`;
    if (o.k === 'text') {
      const rows = S.lines(o.text).map((l, i) => `<tspan x="0" y="${n2(-o.h / 2 + o.fs * (1.2 * i + 0.95))}">${esc(l) || ' '}</tspan>`).join('');
      return `<text ${tf} text-anchor="middle" font-family="${esc(S.FONTS[o.font])}" font-size="${n2(o.fs)}"${o.bold ? ' font-weight="bold"' : ''} fill="${o.fill === 'none' ? o.stroke : o.fill}" xml:space="preserve">${rows}</text>`;
    }
    const open = S.isLine(o) || o.k === 'wave' || (o.k === 'path' && !o.closed);
    return `<path ${tf} d="${S.toD(S.outline(o))}" fill="${open ? 'none' : o.fill}" stroke="${o.stroke}" stroke-width="${n2(o.sw)}" stroke-linecap="round" stroke-linejoin="round"${o.dash ? ` stroke-dasharray="${dashOf(o).map(n2).join(' ')}"` : ''}/>`;
  }
  function svg(doc, clear) {
    const bg = clear || doc.bg === 'none' ? '' : `<rect width="${doc.w}" height="${doc.h}" fill="${doc.bg}"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${doc.w}" height="${doc.h}" viewBox="0 0 ${doc.w} ${doc.h}">\n${[bg, ...doc.objs.map(objSVG)].filter(Boolean).join('\n')}\n</svg>\n`;
  }

  async function raster(doc, { scale = 2, type = 'image/png', clear = false } = {}) {
    const url = URL.createObjectURL(new Blob([svg(doc, clear)], { type: 'image/svg+xml' }));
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
  const canVector = doc => doc.objs.every(o => o.k !== 'text' || latin(o.text));
  const PDF_FONTS = { sans: ['Helvetica', 'Helvetica-Bold'], serif: ['Times-Roman', 'Times-Bold'], mono: ['Courier', 'Courier-Bold'] };
  const rgb = c => [1, 3, 5].map(i => n2(parseInt(c.slice(i, i + 2), 16) / 255)).join(' ');
  const f3 = v => String(Math.round(v * 1e4) / 1e4);

  function pdfPage(doc) {
    const out = [`${f3(0.75)} 0 0 -0.75 0 ${f3(doc.h * 0.75)} cm 1 J 1 j`], P = a => a.map(f3).join(' ');
    if (doc.bg !== 'none') out.push(`${rgb(doc.bg)} rg 0 0 ${doc.w} ${doc.h} re f`);
    for (const o of doc.objs) {
      const t = o.rot * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
      out.push(`q ${P([c, s, -s, c, o.cx, o.cy])} cm`);
      if (o.k === 'text') {
        const names = Object.keys(PDF_FONTS), font = 'F' + (names.indexOf(o.font) * 2 + (o.bold ? 1 : 0));
        const probe = { ...o };
        out.push(`${rgb(o.fill === 'none' ? (o.stroke === 'none' ? '#000000' : o.stroke) : o.fill)} rg BT /${font} ${f3(o.fs)} Tf`);
        S.lines(o.text).forEach((l, i) => {
          probe.text = l; const w = S.measure(probe).w;
          const str = l.replace(/[\\()]/g, '\\$&');
          out.push(`1 0 0 -1 ${P([-w / 2, -o.h / 2 + o.fs * (1.2 * i + 0.95)])} Tm (${str}) Tj`);
        });
        out.push('ET Q'); continue;
      }
      const open = S.isLine(o) || o.k === 'wave' || (o.k === 'path' && !o.closed), fill = !open && o.fill !== 'none', stroke = o.stroke !== 'none';
      if (fill) out.push(rgb(o.fill) + ' rg');
      if (stroke) out.push(`${rgb(o.stroke)} RG ${f3(o.sw)} w ${o.dash ? `[${P(dashOf(o))}] 0 d` : ''}`);
      out.push(S.outline(o).map(k => k[0] === 'Z' ? 'h' : P(k.slice(1)) + ' ' + { M: 'm', L: 'l', C: 'c' }[k[0]]).join('\n'));
      out.push((fill && stroke ? 'B' : fill ? 'f' : stroke ? 'S' : 'n') + ' Q');
    }
    return out.join('\n');
  }
  // Builds the file as a string of single-byte characters.
  function assemble(doc, content, image) {
    const fonts = Object.values(PDF_FONTS).flat(), objs = [
      '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f3(doc.w * 0.75)} ${f3(doc.h * 0.75)}] /Contents 4 0 R /Resources << /Font << ${fonts.map((_, i) => `/F${i} ${5 + i} 0 R`).join(' ')} >> ${image ? '/XObject << /Im 11 0 R >>' : ''} >> >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      ...fonts.map(f => `<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`)];
    if (image) objs.push(`<< /Type /XObject /Subtype /Image /Width ${image.w} /Height ${image.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.data.length} >>\nstream\n${image.data}\nendstream`);
    let s = '%PDF-1.4\n'; const at = [];
    objs.forEach((o, i) => { at.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const x = s.length;
    s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
    return Uint8Array.from(s, c => c.charCodeAt(0) & 255);
  }
  async function pdf(doc) {
    if (canVector(doc)) return new Blob([assemble(doc, pdfPage(doc))], { type: 'application/pdf' });
    // The built-in PDF fonts only cover Western European letters; otherwise place a sharp picture.
    const scale = Math.min(3, 8000 / Math.max(doc.w, doc.h)), bytes = new Uint8Array(await (await raster(doc, { scale, type: 'image/jpeg' })).arrayBuffer());
    let data = ''; for (let i = 0; i < bytes.length; i += 8192) data += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return new Blob([assemble(doc, `${f3(doc.w * 0.75)} 0 0 ${f3(doc.h * 0.75)} 0 0 cm /Im Do`, { w: Math.round(doc.w * scale), h: Math.round(doc.h * scale), data })], { type: 'application/pdf' });
  }
  return { objSVG, svg, raster, pdf, pdfPage, assemble, canVector };
})();
if (typeof module !== 'undefined') module.exports = Exporter;
