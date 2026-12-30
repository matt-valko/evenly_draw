const assert = require('node:assert/strict');
const { suite } = require('./harness.js');

suite(
  'Touch, pen and palm',
  async ({ page, context, step, pause, click, objs }) => {
    const cdp = await context.newCDPSession(page);
    const touch = (type, pts) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: pts.map(([x, y, id, r = 5]) => ({ x, y, id, radiusX: r, radiusY: r })),
      });
    const V = () => page.evaluate(() => ({ ...evenly.view }));
    await step('one finger draws', async () => {
      await touch('touchStart', [[400, 300, 1]]);
      for (let i = 1; i < 30; i++) {
        await touch('touchMove', [[400 + i * 10, 300, 1]]);
        await pause(8);
      }
      await touch('touchEnd', []);
      assert.equal((await objs()).length, 1);
    });
    await step('two fingers pinch, no mark', async () => {
      await pause(600);
      const v = await V();
      await touch('touchStart', [[500, 400, 1]]);
      await touch('touchStart', [
        [500, 400, 1],
        [600, 400, 2],
      ]);
      for (let i = 1; i < 15; i++)
        await touch('touchMove', [
          [500 - i * 5, 400, 1],
          [600 + i * 5, 400, 2],
        ]);
      await touch('touchEnd', [[430, 400, 1]]);
      await touch('touchMove', [[300, 300, 1]]);
      await touch('touchEnd', []);
      const w = await V();
      assert.ok(w.z > v.z * 1.5, `${v.z} ${w.z}`);
      assert.equal((await objs()).length, 1);
      await click('Fit');
    });
    await step('resting palm ignored', async () => {
      await touch('touchStart', [[500, 500, 1, 60]]);
      for (let i = 0; i < 9; i++) await touch('touchMove', [[500 + i * 10, 500, 1, 60]]);
      await touch('touchEnd', []);
      assert.equal((await objs()).length, 1);
    });
    await step('second touch mid-stroke does not spoil it', async () => {
      await touch('touchStart', [[400, 500, 1]]);
      for (let i = 1; i < 30; i++) {
        await touch('touchMove', [[400 + i * 5, 500, 1]]);
        await pause(12);
      }
      await touch('touchStart', [
        [545, 500, 1],
        [700, 640, 2],
      ]);
      for (let i = 30; i < 50; i++) {
        await touch('touchMove', [
          [400 + i * 5, 500, 1],
          [700, 640, 2],
        ]);
        await pause(8);
      }
      await touch('touchEnd', [[700, 640, 2]]);
      await touch('touchEnd', []);
      const o = await objs();
      assert.equal(o.length, 2);
      assert.ok(o[1].w * (await V()).z > 200, o[1].w + '');
    });
    await step('pen draws, then fingers only move the page', async () => {
      await pause(600);
      const pen = (type, x, y, buttons) =>
        cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1, pointerType: 'pen' });
      await pen('mousePressed', 400, 600, 1);
      for (let i = 1; i < 30; i++) {
        await pen('mouseMoved', 400 + i * 8, 600, 1);
        await pause(8);
      }
      await pen('mouseReleased', 632, 600, 0);
      assert.equal((await objs()).length, 3);
      await pause(600);
      const v = await V();
      await touch('touchStart', [[500, 300, 1]]);
      for (let i = 1; i < 10; i++) await touch('touchMove', [[500, 300 + i * 10, 1]]);
      await touch('touchEnd', []);
      assert.equal((await objs()).length, 3);
      assert.ok((await V()).y > v.y + 50);
    });
  },
  { hasTouch: true },
);
