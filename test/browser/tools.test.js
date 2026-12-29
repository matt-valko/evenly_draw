const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { suite } = require('./harness.js');

suite(
  'Text, drawing without holding, mirror, files and steadiness',
  async ({ page, context, step, tmp, watch, pause, click, objs, scr, shaky, ring }) => {
    await step('text', async () => {
      await click('Text');
      await click('Put text in the middle');
      await page.fill('#textbox', 'Hello <b>\n(world) é');
      await click('Bold');
      const o = (await objs()).at(-1);
      assert.equal(o.text, 'Hello <b>\n(world) é');
      assert.ok(o.bold);
    });
    await step('draw without holding', async () => {
      await click('Draw');
      await page.getByRole('switch', { name: 'Draw without holding' }).click();
      const n = (await objs()).length;
      let [x, y] = await scr(100, 470);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.up();
      for (let i = 1; i < 40; i++) {
        await page.mouse.move(x + i * 8, y + (i % 2));
        await pause(12);
      }
      await page.mouse.down();
      await page.mouse.up();
      const o = await objs();
      assert.equal(o.length, n + 1);
      assert.equal(o.at(-1).k, 'line');
      await page.getByRole('switch', { name: 'Draw without holding' }).click();
    });
    await step('mirror', async () => {
      await pause(700);
      await page.getByRole('switch', { name: 'Mirror left and right' }).click();
      const n = (await objs()).length;
      await shaky(ring(150, 960, 70), 2);
      const o = await objs();
      assert.equal(o.length, n + 2);
      assert.ok(Math.abs(o.at(-1).cx + o.at(-2).cx - 1080) < 0.01);
    });
    for (const f of ['PNG', 'JPG', 'SVG', 'PDF'])
      await step('export ' + f, async () => {
        await click('Export');
        await page.locator(`[data-act="xf:${f.toLowerCase()}"]`).click();
        const [d] = await Promise.all([page.waitForEvent('download'), click('Download ' + f)]);
        await d.saveAs(tmp(`out.${f.toLowerCase()}`));
        await pause(300);
      });
    await step('save, new, open', async () => {
      const n = (await objs()).length;
      const [d] = await Promise.all([
        page.waitForEvent('download'),
        (async () => {
          await click('My designs');
          await click('Save this design');
        })(),
      ]);
      await d.saveAs(tmp('s.steady.json'));
      await click('Close');
      await click('New');
      await page.locator('[data-act="new:794:1123"]').click();
      assert.equal((await objs()).length, 0);
      await page.setInputFiles('#file', tmp('s.steady.json'));
      await pause(200);
      assert.equal((await objs()).length, n);
      await page.reload();
      await page.waitForFunction(() => window.steady);
      assert.equal((await objs()).length, n);
    });
    await step('steadiness trace', async () => {
      await click('Steadiness');
      const r = await page.locator('#trace').boundingBox();
      const y = r.y + r.height / 2;
      await page.mouse.move(r.x + 40, y);
      await page.mouse.down();
      const t0 = Date.now();
      for (let i = 0; i < 150; i++) {
        await page.mouse.move(r.x + 40 + (i * (r.width - 80)) / 150, y + 7 * Math.sin(((Date.now() - t0) / 1000) * 35));
        await pause(12);
      }
      await page.mouse.up();
      await click('Use suggested settings');
    });
    await step('tidy + select all', async () => {
      await click('Select');
      await click('Select all');
      await click('Tidy up');
    });

    await step('opens straight from disk', async () => {
      const q = await context.newPage();
      watch(q);
      await q.goto(pathToFileURL(path.join(__dirname, '..', '..', 'index.html')).href);
      assert.ok(await q.getByRole('button', { name: 'Draw', exact: true }).isVisible());
    });
  },
);
