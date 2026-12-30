const assert = require('node:assert/strict');
const { suite } = require('./harness.js');

suite('Magnifier', async ({ page, step, pause, click, objs, scr, drag, place }) => {
  const lensAt = () =>
    page.evaluate(() => {
      const m = document.getElementById('aim').getBoundingClientRect();
      return [m.left, m.top, document.getElementById('lens').classList.contains('on')];
    });
  await place('4 stars in a row');
  await page.keyboard.press('Escape');
  await click('Magnifier');
  await step('magnifier steadies the pointer', async () => {
    const xs = [],
      raw = [];
    const t0 = Date.now();
    for (let i = 0; i < 130; i++) {
      const T = (Date.now() - t0) / 1000,
        dx = 12 * Math.sin(T * 38);
      await page.mouse.move(610 + dx, 420);
      await pause(8);
      if (i > 50) {
        xs.push((await lensAt())[0]);
        raw.push(610 + dx);
      }
    }
    const r = a => Math.max(...a) - Math.min(...a);
    assert.ok(r(xs) < r(raw) * 0.5);
    assert.ok((await lensAt())[2]);
  });
  await step('press lands on the cross', async () => {
    const o = (await objs())[1],
      [x, y] = await scr(o.cx, o.cy);
    await page.mouse.move(x, y);
    await pause(900);
    await page.mouse.move(x + 40, y + 45);
    const [ax, ay] = await lensAt();
    await page.mouse.down();
    await page.mouse.up();
    assert.ok(Math.hypot(ax - x, ay - y) < 30, `${ax - x} ${ay - y}`);
    assert.ok(await page.evaluate(id => evenly.sel.has(id), o.id));
  });
  await step('drag with magnifier moves by the drag distance', async () => {
    await click('Ungroup');
    await page.keyboard.press('Escape');
    const o = (await objs())[0],
      [x, y] = await scr(o.cx, o.cy);
    await page.mouse.move(x, y);
    await pause(800);
    await page.mouse.down();
    await page.mouse.move(x, y - 150, { steps: 10 });
    await pause(900);
    await page.mouse.up();
    const n = (await objs())[0],
      z = await page.evaluate(() => evenly.view.z);
    assert.ok(Math.abs((o.cy - n.cy) * z - 150) < 14, `${(o.cy - n.cy) * z}`);
  });
  await step('drawing with magnifier; edges; off', async () => {
    await click('Draw');
    await page.mouse.move(400, 250);
    await pause(500);
    await page.mouse.down();
    for (let i = 0; i < 40; i++) {
      await page.mouse.move(400 + i * 8, 250);
      await pause(8);
    }
    await page.mouse.up();
    const o = (await objs()).at(-1);
    assert.equal(o.k, 'line');
    await page.mouse.move(135, 85);
    await pause(900);
    assert.equal((await lensAt())[2], true);
    assert.ok((await page.locator('#top').boundingBox()).height < 90);
    await page.keyboard.press('g');
    assert.equal((await lensAt())[2], false);
  });
  await step('header fits on one row on a small laptop', async () => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await pause(200);
    assert.ok((await page.locator('#top').boundingBox()).height < 90);
  });
});
