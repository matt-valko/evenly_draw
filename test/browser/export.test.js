// Exports the same designs as PNG, SVG and PDF, draws the SVG and PDF with separate
// programs, and compares them pixel by pixel with the PNG.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync, spawnSync } = require('node:child_process');
const { Resvg } = require('@resvg/resvg-js');
const { PNG } = require('pngjs');
const pixelmatch = require('pixelmatch');
const { suite } = require('./harness.js');

const hasPdftoppm = !spawnSync('pdftoppm', ['-v']).error;

/** Percentage of pixels that visibly differ between two PNG files. */
function difference(a, b) {
  const [p, q] = [a, b].map(x => PNG.sync.read(x));
  assert.deepEqual([q.width, q.height], [p.width, p.height], 'sizes differ');
  return (100 * pixelmatch(p.data, q.data, null, p.width, p.height, { threshold: 0.2 })) / (p.width * p.height);
}
const drawSVG = svg => new Resvg(svg.toString(), { font: { loadSystemFonts: false } }).render().asPng();

// Runs in the page. Returns designs that between them use every shape, picture frame and effect.
function sampleDesigns() {
  const picture = (id, type, paint) => {
    const c = document.createElement('canvas');
    c.width = 400;
    c.height = 200;
    paint(c.getContext('2d'));
    Shapes.assets.set(id, c.toDataURL(type));
  };
  picture('photo123', 'image/jpeg', x => {
    ['#D92D3A', '#1E8E4E', '#2447D6', '#FFC91F'].forEach((color, i) => {
      x.fillStyle = color;
      x.fillRect(i * 100, 0, 100, 200);
    });
  });
  picture('logo1234', 'image/png', x => {
    x.fillStyle = '#1E8E4E';
    x.fillRect(100, 20, 200, 160);
    x.clearRect(160, 60, 80, 80);
  });

  // Places items on a grid of four columns.
  const sheet = (items, more = {}) =>
    Shapes.cleanDoc({
      w: 900,
      h: 220 * Math.ceil(items.length / 4) + 20,
      ...more,
      objs: items.map((o, i) => ({
        cx: 120 + (i % 4) * 220,
        cy: 120 + Math.floor(i / 4) * 220,
        w: 130,
        h: 110,
        rot: 0,
        sw: 6,
        stroke: 'none',
        fill: '#2447D6',
        ...o,
      })),
    });
  const word = { k: 'text', text: 'Hey', font: 'modern', fs: 70, bold: true, fill: 'none', stroke: '#D92D3A' };
  const shadow = (k, c = '#000000') => ({ sh: { k, c, s: 20 } });
  const kinds = ['hline', 'arrow', 'wave', 'heart', 'bubble', 'rounded', 'star', 'rings'];
  return {
    ...Object.fromEntries(Templates.names.map((name, i) => [`template: ${name}`, Templates.build(i)])),
    shapes: sheet(
      kinds.map((shape, i) => ({
        ...Shapes.make({ shape, count: 1 }, { x: 0, y: 0, w: 160, h: 160 })[0],
        cx: 120 + (i % 4) * 220,
        cy: 120 + Math.floor(i / 4) * 220,
        stroke: '#17212B',
        fill: '#FFC91F',
        dash: i % 2 === 0,
        rot: 8,
      })),
    ),
    'cropped photos': sheet(
      [undefined, ...Shapes.MASKS].map((mask, i) => ({
        k: 'image',
        img: 'photo123',
        ar: 2,
        z: 1 + i / 5,
        fx: i / 7,
        mask,
        rot: i * 7,
      })),
      { bg: '#FFC91F' },
    ),
    effects: sheet(
      [
        { k: 'rect', ...shadow('soft') },
        { k: 'heart', ...shadow('crisp') },
        { k: 'ellipse', ...shadow('strong'), rot: 20 },
        { k: 'rect', r: 20, ...shadow('glow', '#F07818') },
        ...['down', 'across', 'corner', 'center'].map(gd => ({ k: 'rect', g2: '#FFC91F', gd, stroke: '#17212B', rot: 15 })),
        { k: 'ellipse', g2: 'clear', gd: 'center' },
        { ...word, g2: '#FFC91F', gd: 'across', ...shadow('soft') },
        { ...word, g2: 'clear' },
        { ...word, op: 0.4 },
        { k: 'image', img: 'logo1234', h: 65, ...shadow('strong') },
        { k: 'image', img: 'photo123', ar: 2, mask: 'star', ...shadow('soft') },
        { k: 'ellipse', op: 0.5, stroke: '#17212B', ...shadow('crisp') },
        { k: 'line', w: 130, h: 0, stroke: '#17212B', ...shadow('strong') },
      ],
      { bg: '#FFFFFF', bg2: '#BFE3F2', bgd: 'corner' },
    ),
  };
}

suite('Exports look the same in every format', async ({ page, context, step, tmp }) => {
  const files = await page.evaluate(async make => {
    const designs = new Function(`return (${make})()`)();
    const base64 = blob =>
      new Promise(done => {
        const r = new FileReader();
        r.onload = () => done(r.result.split(',')[1]);
        r.readAsDataURL(blob);
      });
    const out = {};
    for (const [name, d] of Object.entries(designs))
      out[name] = {
        w: d.w,
        h: d.h,
        png: await base64(await Exporter.raster(d, { scale: 1 })),
        svg: await base64(await Exporter.svgFile(d)),
        live: await base64(await Exporter.svgFile(d, { words: 'live' })),
        pdf: await base64(await Exporter.pdf(d)),
      };
    return out;
  }, sampleDesigns.toString());
  const bytes = (name, kind) => Buffer.from(files[name][kind], 'base64');
  const names = Object.keys(files);

  await step('the comparison notices a missing word', () => {
    const svg = bytes('template: Event poster', 'svg').toString();
    const paths = svg.match(/<path [^>]*\/>/g);
    const longest = paths.reduce((a, b) => (b.length > a.length ? b : a));
    assert.ok(difference(bytes('template: Event poster', 'png'), drawSVG(svg.replace(longest, ''))) > 0.3);
  });
  await step('SVG', () => {
    for (const name of names) {
      const d = difference(bytes(name, 'png'), drawSVG(bytes(name, 'svg')));
      assert.ok(d < 0.05, `${name}: ${d.toFixed(3)}% differs`);
    }
  });
  await step('SVG with words kept as text', async () => {
    const view = await context.newPage();
    for (const name of names) {
      fs.writeFileSync(tmp('live.svg'), bytes(name, 'live'));
      await view.setViewportSize({ width: files[name].w, height: files[name].h });
      await view.goto(`file://${tmp('live.svg')}`);
      await view.evaluate(() => document.fonts.ready);
      const d = difference(bytes(name, 'png'), await view.screenshot());
      assert.ok(d < 0.05, `${name}: ${d.toFixed(3)}% differs`);
    }
    await view.close();
  });
  if (!hasPdftoppm) return console.log('PDF comparison skipped: pdftoppm (Poppler) is not installed.');
  await step('PDF', () => {
    for (const name of names) {
      const { w, h } = files[name];
      fs.writeFileSync(tmp('a.pdf'), bytes(name, 'pdf'));
      execFileSync('pdftoppm', ['-scale-to-x', w, '-scale-to-y', h, '-png', '-singlefile', tmp('a.pdf'), tmp('a')]);
      const d = difference(bytes(name, 'png'), fs.readFileSync(tmp('a.png')));
      assert.ok(d < 0.3, `${name}: ${d.toFixed(3)}% differs`);
    }
  });
});
