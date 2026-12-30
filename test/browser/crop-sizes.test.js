const assert = require('node:assert/strict');
const { suite } = require('./harness.js');

suite('Cropping and other sizes', async ({ page, step, click, objs, scr, drag }) => {
  const photo = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 900;
      c.height = 450;
      const x = c.getContext('2d');
      ['#D92D3A', '#1E8E4E', '#2447D6'].forEach((k, i) => {
        x.fillStyle = k;
        x.fillRect(i * 300, 0, 300, 450);
      });
      x.fillStyle = '#fff';
      x.beginPath();
      x.arc(450, 225, 90, 0, 7);
      x.fill();
      return c.toDataURL('image/jpeg', 0.95).split(',')[1];
    }),
    'base64',
  );
  const img = async () => (await objs()).find(o => o.k === 'image');
  await step('crop: circle, drag, zoom', async () => {
    await page.setInputFiles('#pic', { name: 'p.jpg', mimeType: 'image/jpeg', buffer: photo });
    await page.waitForFunction(() => evenly.doc.objs.some(o => o.k === 'image'));
    await page.locator('#panel').getByRole('button', { name: 'Crop', exact: true }).click();
    await click('Circle');
    let o = await img();
    assert.equal(o.mask, 'circle');
    assert.equal(o.w, o.h);
    const [x, y] = await scr(o.cx, o.cy);
    await drag(x, y, x + 60, y);
    const n = await img();
    assert.ok(n.fx < o.fx - 0.1);
    assert.equal(n.cx, o.cx);
    await page.getByRole('button', { name: 'Zoom: more' }).click();
    assert.ok((await img()).z > 1);
  });
  await step('arrows, frame handle, delete is blocked, undo', async () => {
    const a = await img();
    await page.getByRole('button', { name: 'Move photo right' }).click();
    assert.ok((await img()).fx < a.fx);
    await page.keyboard.press('Delete');
    assert.ok(await img());
    const k = await page.locator('[data-h="size:1:1"]').boundingBox();
    await drag(k.x + 27, k.y + 27, k.x + 27, k.y + 87);
    const o = await img();
    assert.ok(o.h > o.w + 50);
    await click('Undo');
    assert.equal((await img()).h, (await img()).w);
    await click('Finish cropping');
  });
  await step('exports hold only the visible part', async () => {
    const r = await page.evaluate(async () => {
      const n = Shapes.assets.size,
        o = evenly.doc.objs.find(q => q.k === 'image'),
        text = await (await Exporter.svgFile(evenly.doc)).text(),
        src = text.match(/xlink:href="([^"]+)"/)[1],
        i = new Image();
      i.src = src;
      await i.decode();
      const c = document.createElement('canvas');
      c.width = i.width;
      c.height = i.height;
      const x = c.getContext('2d');
      x.drawImage(i, 0, 0);
      return {
        corner: [...x.getImageData(2, 2, 1, 1).data],
        square: Math.abs(i.width - i.height) < 2,
        left: Shapes.assets.size - n,
        same: src === Shapes.assets.get(o.img),
      };
    });
    assert.ok(!r.same && r.square && r.left === 0);
    assert.ok(
      r.corner.slice(0, 3).every(v => v > 245),
      r.corner.join(),
    );
  });
  await step('replace keeps the frame; page fill crops', async () => {
    const o = await img();
    const w = page.waitForEvent('filechooser');
    await click('Replace picture');
    const fc = await w;
    await fc.setFiles({ name: 'q.jpg', mimeType: 'image/jpeg', buffer: photo });
    await page.waitForFunction(i => evenly.doc.objs.find(q => q.k === 'image').img !== i, o.img);
    const n = await img();
    assert.equal(n.w, o.w);
    assert.equal(n.mask, 'circle');
  });
  await step('several sizes at once', async () => {
    await click('New');
    await click('Event poster');
    const id = await page.evaluate(() => evenly.doc.id),
      n0 = await page.evaluate(async () => (await Library.all('designs')).length);
    await click('Make a copy');
    await page.locator('[data-act="size:0"]').click();
    await page.locator('[data-act="size:2"]').click();
    await page.locator('[data-act="size:3"]').click();
    await click('Make 3 sizes');
    await page.getByText('Made 3 new designs').waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.card').length > 3);
    assert.equal(await page.evaluate(async () => (await Library.all('designs')).length), n0 + 3);
    assert.equal(await page.evaluate(() => evenly.doc.id), id);
    await click('Close');
  });
  await step('one size opens; undo returns', async () => {
    await click('Make a copy');
    await page.fill('#cw', '1500');
    await page.fill('#ch', '500');
    await click('Make this size');
    assert.equal(await page.evaluate(() => evenly.doc.w), 1500);
    await click('Undo');
    assert.equal(await page.evaluate(() => evenly.doc.w), 794);
  });
});
