const assert = require('node:assert/strict');
const { suite } = require('./harness.js');

suite('Shadows, blends and see-through', async ({ page, step, click, objs, place }) => {
  const o0 = async () => (await objs())[0];
  await place('red square');
  await step('shadow', async () => {
    await click('Shadow');
    await click('Soft');
    assert.equal((await o0()).sh.k, 'soft');
    await page.getByRole('button', { name: 'Size: more' }).click();
    assert.ok((await o0()).sh.s > 24);
    await page.locator('[data-act="color:shc:#2447D6"]').click();
    assert.equal((await o0()).sh.c, '#2447D6');
    await click('Finish');
  });
  await step('blend, direction, swap', async () => {
    await click('Blend');
    await page.locator('[data-act="color:g2:#FFC91F"]').click();
    await click('From the center');
    let o = await o0();
    assert.deepEqual([o.g2, o.gd], ['#FFC91F', 'center']);
    await click('Swap the colors');
    o = await o0();
    assert.deepEqual([o.g2, o.fill], ['#D92D3A', '#FFC91F']);
    await click('Fade away to nothing');
    assert.equal((await o0()).g2, 'clear');
    await click('Finish');
  });
  await step('see-through, undo', async () => {
    await click('See-through');
    await click('Half');
    await page.getByRole('button', { name: 'See-through: more' }).click();
    assert.ok(Math.abs((await o0()).op - 0.4) < 1e-9);
    await click('Undo');
    assert.equal((await o0()).op, 0.5);
    await click('Solid');
    assert.equal((await o0()).op, undefined);
    await page.keyboard.press('Escape');
  });
  await step('page blend; survives reload', async () => {
    await page.keyboard.press('Escape');
    await click('Blend the page into a second color');
    await page.locator('[data-act="color:g2:#7A3FC4"]').click();
    await click('Finish');
    await page.reload();
    await page.waitForFunction(() => window.steady);
    const d = await page.evaluate(() => steady.doc);
    assert.equal(d.bg2, '#7A3FC4');
    assert.equal(d.objs[0].g2, 'clear');
    assert.ok(d.objs[0].sh);
  });
});
