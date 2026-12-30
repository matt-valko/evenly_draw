const assert = require('node:assert/strict');
const { suite } = require('./harness.js');

suite('Drawing, making in an area, selecting and resizing', async ({ page, step, pause, click, objs, scr, shaky, ring }) => {
  await step('shaky circle becomes circle', async () => {
    await shaky(ring(280, 280, 150));
    const o = await objs();
    assert.equal(o.length, 1);
    assert.equal(o[0].k, 'ellipse');
    assert.equal(o[0].w, o[0].h);
  });
  await step('shaky box becomes rect', async () => {
    await pause(600);
    await shaky([
      [560, 150],
      [920, 160],
      [915, 400],
      [555, 395],
      [560, 150],
    ]);
    const o = await objs();
    assert.equal(o[1].k, 'rect');
    assert.equal(Math.abs(o[1].rot % 90), 0);
  });
  await step('shaky triangle', async () => {
    await pause(600);
    await shaky([
      [250, 560],
      [420, 860],
      [90, 850],
      [250, 560],
    ]);
    const o = await objs();
    assert.equal(o[2].k, 'path');
    assert.equal(o[2].pts.length, 3);
  });

  await step('chip overrules guess, undo returns', async () => {
    await click('As I drew it');
    assert.ok((await objs())[2].pts.length > 50);
    await click('Undo');
    assert.equal((await objs())[2].pts.length, 3);
  });
  await step('tiny mark ignored', async () => {
    const [x, y] = await scr(700, 700);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 4, y + 3);
    await page.mouse.up();
    assert.equal((await objs()).length, 3);
  });
  await step('accidental lift is joined', async () => {
    await page.waitForTimeout(700);
    await shaky(
      [
        [600, 560],
        [780, 560],
      ],
      3,
    );
    await shaky(
      [
        [785, 560],
        [980, 565],
      ],
      3,
    );
    const o = await objs();
    assert.equal(o.length, 4);
    assert.ok(o[3].w > 340, 'w ' + o[3].w);
  });
  await step('press released just outside a button counts once', async () => {
    const r = await page.getByRole('button', { name: 'Undo', exact: true }).boundingBox();
    await page.mouse.move(r.x + 10, r.y + 10);
    await page.mouse.down();
    await page.mouse.move(r.x + 10, r.y + r.height + 12);
    await page.mouse.up();
    const n = (await objs()).length;
    assert.equal(n, 3);
  });
  await step('fast double press counts once', async () => {
    await pause(400);
    const r = await page.getByRole('button', { name: 'Undo', exact: true }).boundingBox();
    const n = await objs();
    await page.mouse.dblclick(r.x + 10, r.y + 10);
    assert.equal((await objs()).length, 2);
  });
  await step('area by two taps + command', async () => {
    await click('Make in area');
    let [x, y] = await scr(100, 500);
    await page.mouse.click(x, y);
    [x, y] = await scr(980, 760);
    await pause(300);
    await page.mouse.click(x, y);
    const a = await page.evaluate(() => evenly.area);
    assert.deepEqual(
      [a.x, a.y, a.w, a.h].map(v => Math.abs(v)),
      [100, 500, 880, 260],
    );
    await page.fill('#ask', 'three red stars in a row');
    await click('Make it');
    const o = await objs();
    assert.equal(o.length, 5);
    assert.equal(o[4].fill, '#D92D3A');
  });
  await step('adjust count replaces rather than adds', async () => {
    await page.getByRole('button', { name: 'How many: more' }).click();
    assert.equal((await objs()).length, 6);
  });
  await step('drag area corner re-flows', async () => {
    const w0 = (await objs()).at(-1).cx;
    const [x, y] = await scr(980, 760);
    await page.mouse.move(x, y);
    await page.mouse.down();
    const [x2, y2] = await scr(780, 760);
    await page.mouse.move(x2, y2, { steps: 8 });
    await pause(700);
    await page.mouse.up();
    const o = await objs();
    assert.equal(o.length, 6);
    assert.ok(o.at(-1).cx < w0 - 80, `${w0} ${o.at(-1).cx}`);
  });

  await step('drag-made area + tile', async () => {
    await click('Finish');
    await click('Make in area');
    await pause(100);
    let [x, y] = await scr(110, 850);
    await page.mouse.move(x, y);
    await page.mouse.down();
    [x, y] = await scr(970, 1000);
    await page.mouse.move(x, y, { steps: 8 });
    await pause(700);
    await page.mouse.up();
    await click('Wave');
    const o = await objs();
    assert.equal(o.at(-1).k, 'wave');
    await click('Finish');
  });
  await step('select, move with snapping, nudge', async () => {
    await click('Select');
    await page.keyboard.press('Escape');
    const o = (await objs())[0];
    let [x, y] = await scr(o.cx - o.w / 2 + 12, o.cy);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await pause(30);
    await page.mouse.move(x + 60, y + 3, { steps: 6 });
    await pause(700);
    await page.mouse.up();
    const n = (await objs())[0];
    assert.ok(n.cx > o.cx + 60, `${o.cx} ${n.cx}`);
    await click('Move up');
    assert.ok(Math.abs((await objs())[0].cy - n.cy + 10) < 0.01);
  });
  await step('resize handle', async () => {
    const o = (await objs())[0];
    let [x, y] = await scr(o.cx + o.w / 2, o.cy + o.h / 2);
    x += 20;
    y += 20;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 40, y + 40, { steps: 6 });
    await pause(700);
    await page.mouse.up();
    const n = (await objs())[0];
    assert.ok(n.w > o.w + 40 && n.w === n.h, `${o.w} ${n.w} ${n.h}`);
  });
});
