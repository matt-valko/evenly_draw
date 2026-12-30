const assert = require('node:assert/strict');
const fs = require('node:fs');
const { suite } = require('./harness.js');

suite(
  'Reshaping, locking, and full backup',
  async ({ page, browser, url, step, tmp, watch, pause, click, objs, scr, drag, place }) => {
    await place('blue circle');
    await step('reshape: drag bends, undo restores', async () => {
      await click('Reshape');
      assert.equal(await page.locator('[data-h^="bend"]').count(), 6);
      const o = (await objs())[0];
      assert.equal(o.k, 'ellipse');
      const b = await page.locator('[data-h="bend:0"]').boundingBox();
      const x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      await drag(x + 30, y + 12, x + 110, y + 12);
      const n = (await objs())[0];
      assert.equal(n.k, 'path');
      assert.ok(n.w > o.w + 60, `${o.w} ${n.w}`);
      assert.equal(n.fill, o.fill);
      await click('Undo');
      assert.equal((await objs())[0].k, 'ellipse');
      assert.equal(await page.locator('[data-h^="bend"]').count(), 6);
    });
    await step('reshape: arrows, next, points, corner', async () => {
      await page.getByRole('button', { name: 'Next point' }).click();
      const a = await page.locator('[data-h="bend:1"]').boundingBox();
      await page.getByRole('button', { name: 'Move point down' }).click();
      const b = await page.locator('[data-h="bend:1"]').boundingBox();
      assert.ok(b.y > a.y + 3);
      await click('Sharp corner here');
      assert.ok((await objs())[0].pts.some(q => q[2]));
      await page.getByRole('button', { name: 'Points: more' }).click();
      assert.equal(await page.locator('[data-h^="bend"]').count(), 7);
      await page.keyboard.press('Delete');
      assert.equal((await objs()).length, 1);
      await click('Finish reshaping');
      assert.equal(await page.locator('[data-h^="bend"]').count(), 0);
    });
    await step('lock: cannot pick, move, delete', async () => {
      await click('Lock in place');
      const o = (await objs())[0];
      assert.ok(o.lock);
      await page.keyboard.press('Delete');
      const [x, y] = await scr(o.cx, o.cy);
      await drag(x, y, x + 100, y);
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Delete');
      const n = await objs();
      assert.equal(n.length, 1);
      assert.equal(n[0].cx, o.cx);
    });
    await step('lock: tap offers unlock; undo keeps it unselected', async () => {
      const o = (await objs())[0],
        [x, y] = await scr(o.cx, o.cy);
      await page.mouse.click(x, y);
      await page.locator('#chips').getByText('Unlock').click();
      assert.ok(!(await objs())[0].lock);
      assert.equal(await page.evaluate(() => evenly.sel.size), 1);
      await click('Undo');
      assert.ok((await objs())[0].lock);
      assert.equal(await page.evaluate(() => evenly.sel.size), 0);
    });
    await step('items above a locked one still pick', async () => {
      await place('star');
      await page.keyboard.press('Escape');
      const o = (await objs())[1],
        [x, y] = await scr(o.cx, o.cy);
      await page.mouse.click(x, y);
      assert.deepEqual(await page.evaluate(() => [...evenly.sel]), [o.id]);
    });
    let file;
    await step('back up everything', async () => {
      await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = c.height = 50;
        window.px = c.toDataURL().split(',')[1];
      });
      await page.setInputFiles('#pic', {
        name: 'a.png',
        mimeType: 'image/png',
        buffer: Buffer.from(await page.evaluate(() => px), 'base64'),
      });
      await page.waitForFunction(() => evenly.doc.objs.some(o => o.k === 'image'));
      await click('Save as template');
      await page.fill('#tname', 'T1');
      await click('Save template');
      await pause(150);
      await click('Make a copy');
      await click('Copy at the same size');
      await click('My designs');
      await page.getByText('Open now').waitFor();
      const [d] = await Promise.all([page.waitForEvent('download'), click('Back up all designs and templates')]);
      file = tmp('all.json');
      await d.saveAs(file);
      assert.match(d.suggestedFilename(), /^evenly-drawn-backup-\d{4}-\d\d-\d\d\.json$/);
      const j = JSON.parse(fs.readFileSync(file));
      assert.equal(j.designs.length, 2);
      assert.equal(j.templates.length, 1);
      assert.equal(Object.keys(j.pictures).length, 1);
    });
    await step('restoring here adds nothing', async () => {
      await page.setInputFiles('#file', file);
      await page.getByText('3 were already here').first().waitFor();
      assert.equal(await page.evaluate(async () => (await Library.all('designs')).length), 2);
    });
    await step('restore after changes keeps both versions', async () => {
      await click('Close');
      await click('Select');
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Delete');
      await page.setInputFiles('#file', file);
      await page.getByText('Brought back 1 designs').first().waitFor();
      const n = await page.evaluate(async () => (await Library.all('designs')).map(d => [d.doc.name, d.doc.objs.length]));
      assert.equal(n.length, 3);
      assert.ok(n.some(([a]) => a.includes('from backup')));
    });
    await step('restore into an empty browser', async () => {
      const c2 = await browser.newContext(),
        q = await c2.newPage();
      watch(q);
      await q.goto(url);
      await q.waitForFunction(() => window.evenly);
      await q.setInputFiles('#file', file);
      await q.getByText('Brought back 2 designs and 1 templates').first().waitFor();
      await q.locator('.card').first().getByRole('button', { name: 'Open', exact: true }).click();
      await q.waitForFunction(() => evenly.doc.objs.length === 3);
      assert.ok(await q.evaluate(() => Shapes.picturesIn(evenly.doc).every(i => Shapes.assets.has(i))));
      await c2.close();
    });
    await step('files and backups from when the app was called Steady Draw still open', async () => {
      const old = JSON.parse(fs.readFileSync(file));
      old.app = 'steady-draw-backup';
      old.designs = [
        { id: 'olddesign1', t: 1, doc: { ...old.designs[0].doc, app: 'steady-draw', id: 'olddesign1', name: 'From before' } },
      ];
      fs.writeFileSync(tmp('old-backup.json'), JSON.stringify(old));
      await page.setInputFiles('#file', tmp('old-backup.json'));
      await page.getByText('Brought back 1 designs').first().waitFor();
      await click('Close');
      const doc = {
        app: 'steady-draw',
        v: 2,
        name: 'Old file',
        w: 500,
        h: 400,
        objs: [{ k: 'rect', cx: 50, cy: 50, w: 40, h: 40 }],
      };
      fs.writeFileSync(tmp('old.steady.json'), JSON.stringify(doc));
      await page.setInputFiles('#file', tmp('old.steady.json'));
      await page.waitForFunction(() => evenly.doc.name === 'Old file');
      assert.equal((await objs()).length, 1);
    });
    await step('designs saved in this browser under the old name are still there', async () => {
      const keys = await page.evaluate(async () => [Object.keys(localStorage), (await indexedDB.databases()).map(d => d.name)]);
      assert.ok(keys[0].includes('steady-draw.doc'));
      assert.deepEqual(keys[1], ['steady-draw']);
    });
  },
);
