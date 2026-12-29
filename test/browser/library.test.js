const assert = require('node:assert/strict');
const { suite } = require('./harness.js');

suite('Templates, designs, pictures and brand colors', async ({ page, step, tmp, pause, click, objs }) => {
  const png = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 600;
      c.height = 300;
      const x = c.getContext('2d');
      x.fillStyle = '#1E8E4E';
      x.beginPath();
      x.arc(300, 150, 140, 0, 7);
      x.fill();
      return c.toDataURL().split(',')[1];
    }),
    'base64',
  );
  const jpg = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 400;
      c.height = 400;
      const x = c.getContext('2d');
      x.fillStyle = '#F07818';
      x.fillRect(0, 0, 400, 400);
      x.fillStyle = '#2447D6';
      x.fillRect(0, 0, 200, 200);
      return c.toDataURL('image/jpeg').split(',')[1];
    }),
    'base64',
  );
  const doc = () => page.evaluate(() => steady.doc);
  await step('start from ready-made', async () => {
    await click('New');
    await click('Event poster');
    const d = await doc();
    assert.equal(d.name, 'Event poster');
  });
  await step('quick word change shrinks to fit', async () => {
    const o0 = (await objs()).find(o => o.text?.startsWith('Summer'));
    await page.getByLabel('Words 1', { exact: true }).fill('A much longer headline than before\nMusic Night');
    const o = (await objs()).find(o => o.id === o0.id);
    assert.ok(o.fs < o0.fs && o.w <= 681, `${o.fs} ${o.w}`);
    await page.getByLabel('Words 2', { exact: true }).focus();
  });
  await step('change color everywhere', async () => {
    await page.locator('[data-act="swap:#FFC94D"]').click();
    await page.locator('[data-act="color:swap:#E8559A"]').click();
    const s = JSON.stringify(await objs());
    assert.ok(!s.includes('#FFC94D') && s.includes('#E8559A'));
  });
  await step('add transparent picture and a photo', async () => {
    await page.setInputFiles('#pic', { name: 'a.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => steady.doc.objs.some(o => o.k === 'image'));
    await page.keyboard.press('Escape');
    await page.setInputFiles('#pic', { name: 'b.jpg', mimeType: 'image/jpeg', buffer: jpg });
    await page.waitForFunction(() => steady.doc.objs.filter(o => o.k === 'image').length === 2);
    for (let i = 0; i < 6; i++) {
      await pause(270);
      await page.getByRole('button', { name: 'Size: less' }).click();
    }
  });

  await step('save as template; same name asks', async () => {
    await click('Save as template');
    await page.fill('#tname', 'Gig');
    await click('Save template');
    await pause(200);
    await click('Save as template');
    await page.fill('#tname', 'Gig');
    await click('Save template');
    await pause(150);
    assert.ok(await page.getByRole('button', { name: 'Replace the old one' }).isVisible());
    await click('Replace the old one');
    await pause(200);
  });
  let tid;
  await step('copy of template is independent', async () => {
    await click('New');
    await page.getByRole('button', { name: 'Start a copy' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Start a copy' }).count(), 1);
    const before = await page.evaluate(async () =>
      JSON.stringify(
        await new Promise(r => {
          const q = indexedDB.open('steady-draw');
          q.onsuccess = () => {
            const g = q.result.transaction('templates').objectStore('templates').getAll();
            g.onsuccess = () => r(g.result);
          };
        }),
      ),
    );
    await click('Start a copy');
    await pause(200);
    await page.getByLabel('Words 1', { exact: true }).fill('Changed!');
    await page.getByLabel('Words 2', { exact: true }).focus();
    await pause(200);
    const after = await page.evaluate(async () =>
      JSON.stringify(
        await new Promise(r => {
          const q = indexedDB.open('steady-draw');
          q.onsuccess = () => {
            const g = q.result.transaction('templates').objectStore('templates').getAll();
            g.onsuccess = () => r(g.result);
          };
        }),
      ),
    );
    assert.equal(before, after);
    assert.ok(JSON.stringify(await objs()).includes('Changed!'));
  });
  await step('survives reload with pictures', async () => {
    await page.reload();
    await page.waitForFunction(() => window.steady);
    assert.equal(await page.evaluate(() => Shapes.picturesIn(steady.doc).every(i => Shapes.assets.has(i))), true);
  });
  await step('make a copy, then designs list has all', async () => {
    const id = (await doc()).id;
    await click('Make a copy');
    await click('Copy at the same size');
    assert.notEqual((await doc()).id, id);
    await click('My designs');
    await page.getByText('Open now').waitFor();
    assert.equal(await page.locator('.card').count(), 3);
  });
  await step('delete needs a second, separate press', async () => {
    const b0 = page.getByRole('button', { name: 'Delete', exact: true }).first();
    await b0.dblclick();
    await pause(100);
    assert.equal(await page.locator('.card').count(), 3);
    await pause(300);
    await page.locator('[data-act^="lib:drop"]').click();
    await pause(200);
    assert.equal(await page.locator('.card').count(), 2);
    await click('Close');
  });
  await step('save selection, add to page', async () => {
    await click('Select');
    await click('Next item');
    await click('Save this as a template');
    await page.fill('#tname', 'Bit');
    await click('Save template');
    await pause(200);
    const n = (await objs()).length;
    await click('New');
    await page.locator('.card', { hasText: 'Bit' }).getByRole('button', { name: 'Add to this page' }).click();
    await pause(200);
    assert.equal((await objs()).length, n + 1);
  });
  await step('brand color and font', async () => {
    await click('Draw');
    await page.locator('[data-in="color:stroke"]').fill('#ab12cd');
    await page.locator('[data-in="color:stroke"]').dispatchEvent('change');
    await page.locator('[data-act="brandAdd:#AB12CD"]').first().click();
    await page.locator('[data-act="dlg:brand"]').first().click();
    await click('Script');
    await click('Close');
    await click('Text');
    await click('Put text in the middle');
    const o = (await objs()).at(-1);
    assert.equal(o.font, 'script');
    assert.equal(o.stroke, '#AB12CD');
  });
  await step('file round trip keeps pictures', async () => {
    const n = (await objs()).filter(o => o.k === 'image').length;
    await click('My designs');
    const [d] = await Promise.all([page.waitForEvent('download'), click('Save this design')]);
    await d.saveAs(tmp('r.steady.json'));
    await page.setInputFiles('#file', tmp('r.steady.json'));
    await pause(400);
    assert.equal((await objs()).filter(o => o.k === 'image').length, n);
  });
  await step('download SVG', async () => {
    await click('Export');
    const [d] = await Promise.all([page.waitForEvent('download'), click('Download SVG')]);
    await d.saveAs(tmp('real.svg'));
  });
});
