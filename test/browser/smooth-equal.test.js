const assert = require('node:assert/strict');
const { suite } = require('./harness.js');

suite('Smooth and Make equal', async ({ page, step, pause, click, objs, shaky, place }) => {
  const rough = o => {
    let t = 0;
    const q = o.pts,
      n = q.length,
      P = i => [q[(i + n) % n][0] * o.w, q[(i + n) % n][1] * o.h];
    for (let i = 1; i < n - 1; i++) {
      const a = P(i - 1),
        b = P(i),
        c = P(i + 1),
        d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
      t += Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
    }
    return t;
  };
  await step('draw, keep as drawn, Smooth more, down again, back to Draw', async () => {
    const S = Array.from({ length: 60 }, (_, i) => [250 + i * 10, 500 + 180 * Math.sin((i / 59) * 6.283)]);
    await click('Draw');
    await shaky(S, 6);
    await pause(700);
    await click('As I drew it');
    const raw = (await objs())[0],
      r0 = rough(raw);
    await click('Smooth more');
    let o = (await objs())[0];
    assert.ok(rough(o) < r0 / 3);
    assert.equal(o.id, raw.id);
    await click('Off');
    assert.deepEqual((await objs())[0], raw);
    await click('A lot');
    await page.getByRole('button', { name: 'Smoothing: less' }).click();
    assert.ok(rough((await objs())[0]) < r0 / 3);
    await click('Undo');
    await click('Undo');
    await click('Undo');
    await click('Finish');
    assert.ok(
      await page.evaluate(() => document.querySelector('[data-act="tool:draw"]').getAttribute('aria-pressed') === 'true'),
    );
    await click('New');
    await page.keyboard.press('Escape');
  });
  await step('round a star from Clean up', async () => {
    await page.evaluate(() => {
      steady.doc.objs.length = 0;
    });
    await place('yellow star');
    await click('Smooth');
    await click('Keep sharp');
    await page.getByText('only its corners').waitFor();
    await click('Round them');
    await click('Medium');
    const o = (await objs())[0];
    assert.ok(o.smooth && o.pts.length > 20);
    await page.reload();
    await page.waitForFunction(() => window.steady);
    assert.equal((await objs())[0].pts.length, o.pts.length);
  });
  await step('make everything equal', async () => {
    await page.evaluate(() => {
      const c = ['#D92D3A', '#1E8E4E', '#2447D6', '#7A3FC4'];
      steady.doc.objs.splice(0);
      [
        [180, 420, 120],
        [390, 470, 190],
        [640, 400, 150],
        [880, 450, 90],
      ].forEach(([cx, cy, w], i) =>
        steady.doc.objs.push({
          id: 900 + i,
          k: 'rect',
          cx,
          cy,
          w,
          h: w * 0.9,
          rot: [4, -7, 3, 5][i],
          stroke: '#17212B',
          fill: c[i],
          sw: 2 + i * 4,
          dash: false,
        }),
      );
    });
    await click('Select');
    await click('Select all');
    await click('Make equal');
    await click('Everything');
    const o = await objs();
    assert.equal(new Set(o.map(q => q.w.toFixed(3) + q.sw + q.rot + q.cy.toFixed(3))).size, 1);
    const g = [1, 2, 3].map(i => o[i].cx - o[i - 1].cx);
    assert.ok(Math.max(...g) - Math.min(...g) < 0.01);
    await click('Undo');
  });
  await step('one shape: same width and height', async () => {
    await page.evaluate(() => {
      steady.doc.objs.splice(1);
    });
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await click('Next item');
    await click('Make equal');
    await click('Same width and height');
    await click('Straighten');
    const o = (await objs())[0];
    assert.equal(o.w, o.h);
    assert.equal(o.rot, 0);
  });
});
