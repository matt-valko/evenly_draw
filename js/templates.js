// Ready-made starting points. Each entry builds a fresh, fully editable design.
const Templates = (() => {
  const S = typeof Shapes !== 'undefined' ? Shapes : require('./shapes.js');
  const box = (x, y, w, h, fill, more = {}) => ({ k: 'rect', cx: x + w / 2, cy: y + h / 2, w, h, rot: 0, fill, stroke: 'none', sw: 4, ...more });
  const oval = (cx, cy, w, h, fill, more = {}) => ({ k: 'ellipse', cx, cy, w, h, rot: 0, fill, stroke: 'none', sw: 4, ...more });
  const G = typeof Geo !== 'undefined' ? Geo : require('./geometry.js');
  const line = (x1, y1, x2, y2, stroke, sw = 4) => ({ ...G.lineObj({ x: x1, y: y1 }, { x: x2, y: y2 }), stroke, sw, fill: 'none' });
  // x is the left edge, middle or right edge, depending on al. mw is the room the words may use.
  const text = (t, x, y, fs, font, color, mw, { bold = false, al = 'l' } = {}) => {
    const o = S.measure({ k: 'text', text: t, cx: x, cy: y, rot: 0, fs, fs0: fs, mw, font, bold, fill: 'none', stroke: color, sw: 4, ...(al === 'c' ? {} : { al }) });
    if (al === 'l') o.cx = x + o.w / 2; if (al === 'r') o.cx = x - o.w / 2;
    return o;
  };
  const shapes = (shape, x, y, w, h, style, more = {}) => S.make({ shape, count: 1, ...more }, { x, y, w, h }).map(o => ({ sw: 4, stroke: 'none', fill: 'none', ...o, ...style }));


  const LIST = [
    ['Event poster', 794, 1123, '#1F2A5C', () => [
      ...shapes('rays', 197, 90, 400, 400, { stroke: '#FF8A5B', sw: 14 }, { count: 20 }), oval(397, 290, 200, 200, '#FFC94D'),
      text('Summer\nMusic Night', 397, 640, 112, 'tall', '#FFFFFF', 680, { bold: true, al: 'c' }), box(297, 800, 200, 10, '#FF8A5B'),
      text('Saturday, July 18 at 7 pm', 397, 870, 42, 'modern', '#FFC94D', 680, { bold: true, al: 'c' }), text('Riverside Park, Main Stage\nFree entry. Bring a chair.', 397, 970, 32, 'modern', '#FFFFFF', 680, { al: 'c' })]],
    ['Sale post', 1080, 1080, '#E4432F', () => [
      oval(900, 130, 540, 540, '#F6B52E'), text('This weekend only', 80, 420, 50, 'modern', '#FFFFFF', 600, { bold: true }), text('30% off', 80, 600, 260, 'tall', '#FFFFFF', 920, { bold: true }),
      text('Everything in the shop', 80, 790, 58, 'modern', '#FFFFFF', 920), box(80, 890, 400, 100, '#17212B', { r: 50 }), text('Shop now', 280, 940, 44, 'modern', '#FFFFFF', 340, { bold: true, al: 'c' })]],
    ['Quote post', 1080, 1080, '#DCE9E2', () => [
      ...shapes('bubble', 90, 110, 900, 720, { fill: '#17453B' }), text('Slow is smooth.\nSmooth is\nbeautiful.', 540, 380, 118, 'elegant', '#FFFFFF', 780, { al: 'c' }), text('Your name here', 540, 940, 46, 'modern', '#17453B', 800, { bold: true, al: 'c' })]],
    ['Business card', 1050, 600, '#FFFFFF', () => [
      box(0, 0, 300, 600, '#0F5C63'), ...shapes('hexagon', 70, 220, 160, 160, { stroke: '#FFC94D', sw: 14 }), text('Alex Morgan', 370, 190, 76, 'modern', '#0F5C63', 620, { bold: true }), text('Graphic designer', 370, 270, 38, 'modern', '#4A5866', 620),
      line(370, 330, 470, 330, '#FFC94D', 8), text('555 0100\nhello@example.com\nexample.com', 370, 440, 34, 'clear', '#17212B', 620)]],
    ['Thank-you card', 1050, 750, '#F9D9DF', () => [
      { ...box(45, 45, 960, 660, 'none'), stroke: '#A8324E', sw: 6 }, ...shapes('heart', 455, 110, 140, 130, { fill: '#A8324E' }), text('Thank you', 525, 380, 170, 'script', '#A8324E', 860, { al: 'c' }), text('for being so kind', 525, 570, 64, 'hand', '#5B1A2B', 860, { bold: true, al: 'c' })]],
    ['Tall story', 1080, 1920, '#2B1B4D', () => [
      oval(540, 620, 760, 760, '#7A3FC4'), oval(540, 620, 520, 520, '#E8559A'), ...shapes('star', 400, 480, 280, 280, { fill: '#FFFFFF' }), text('Big news', 540, 1220, 200, 'modern', '#FFFFFF', 940, { bold: true, al: 'c' }),
      text('Tell people what is happening\nand when.', 540, 1420, 60, 'modern', '#F3D9FF', 900, { al: 'c' }), box(290, 1590, 500, 130, '#FFFFFF', { r: 65 }), text('Learn more', 540, 1655, 56, 'modern', '#2B1B4D', 420, { bold: true, al: 'c' })]],
    ['Wide banner', 1600, 500, '#BFE3F2', () => [
      ...shapes('wave', -50, 330, 1700, 200, { stroke: '#2447D6', sw: 24 }, { count: 2 }), oval(1330, 190, 230, 230, '#FFC91F'), text('Welcome aboard', 90, 150, 130, 'tall', '#17212B', 1050, { bold: true }), text('Say what you do in one short line', 90, 265, 48, 'modern', '#17212B', 1050)]],
    ['Round logo', 1000, 1000, '#FFFFFF', () => [
      oval(500, 500, 880, 880, '#1E5B3A'), { ...oval(500, 500, 790, 790, 'none'), stroke: '#F3E3B3', sw: 10 }, ...shapes('diamond', 420, 180, 160, 160, { fill: '#F3E3B3' }), text('Oak & Fern', 500, 500, 150, 'elegant', '#FFFFFF', 660, { al: 'c' }), text('GARDEN STUDIO', 500, 640, 50, 'modern', '#F3E3B3', 520, { bold: true, al: 'c' })]],
  ];
  const build = i => { const [name, w, h, bg, objs] = LIST[i]; return S.cleanDoc({ name, w, h, bg, objs: objs() }); };
  return { names: LIST.map(l => l[0]), build };
})();
if (typeof module !== 'undefined') module.exports = Templates;
