// Shared set-up for the browser tests: starts the app on a free port, opens it in
// Chromium and offers helpers that behave like an unsteady hand.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer().on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

/** Starts server.js and resolves once it says that it is running. */
async function startServer() {
  const port = await freePort();
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port) } });
  await new Promise((resolve, reject) => {
    child.stdout.once('data', resolve);
    child.stderr.once('data', d => reject(new Error(String(d))));
    child.once('error', reject);
  });
  return { url: `http://localhost:${port}`, stop: () => child.kill() };
}

/**
 * Runs one group of browser steps. The steps share a page and run in order, so a
 * step can build on what the one before it left on the page. The group also fails
 * if the app logs an error.
 *
 * @param {string} name
 * @param {(tools: object) => Promise<void>} body
 * @param {object} [options] extra Playwright context options, such as { hasTouch: true }
 */
function suite(name, body, options = {}) {
  test(name, { timeout: 90_000 }, async ctx => {
    const server = await startServer();
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'evenly-drawn-'));
    let browser;
    try {
      browser = await chromium.launch();
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...options });
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      const errors = [];
      const watch = q => {
        q.on('pageerror', e => errors.push(e.message));
        q.on('console', m => m.type() === 'error' && errors.push(m.text()));
      };
      watch(page);
      await page.goto(server.url);
      await page.waitForFunction(() => window.evenly);

      const step = (title, run) => ctx.test(title, run);
      const tmp = file => path.join(folder, file);
      await body({ page, context, browser, url: server.url, step, tmp, watch, ...helpers(page) });
      assert.deepEqual(errors, [], 'the app logged errors');
    } finally {
      await browser?.close();
      server.stop();
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });
}

function helpers(page) {
  const pause = ms => page.waitForTimeout(ms);
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const objs = () => page.evaluate(() => evenly.doc.objs);

  /** Page coordinates to screen coordinates. */
  const scr = (x, y) =>
    page.evaluate(
      ([x, y]) => {
        const r = canvas.getBoundingClientRect();
        const v = evenly.view;
        return [r.left + v.x + x * v.z, r.top + v.y + y * v.z];
      },
      [x, y],
    );

  /** Draws through the points (page coordinates) with a shake of `amp` pixels at about 6 Hz. */
  async function shaky(pts, amp = 5, n = 110) {
    const at = [0];
    for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const start = Date.now();
    for (let i = 0; i <= n; i++) {
      const d = (at.at(-1) * i) / n;
      let j = 1;
      while (j < at.length - 1 && at[j] < d) j++;
      const f = (d - at[j - 1]) / (at[j] - at[j - 1] || 1);
      const T = (Date.now() - start) / 1000;
      const [x, y] = await scr(pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * f, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * f);
      await page.mouse.move(x + amp * Math.sin(T * 38), y + amp * Math.cos(T * 34 + 1));
      if (!i) await page.mouse.down();
      await pause(12);
    }
    await page.mouse.up();
  }

  /** Points around a circle. */
  const ring = (cx, cy, r) =>
    Array.from({ length: 61 }, (_, i) => [cx + r * Math.cos((i / 60) * 2 * Math.PI), cy + r * Math.sin((i / 60) * 2 * Math.PI)]);

  /** A steady drag in screen coordinates. Waits for the smoothed pointer to catch up. */
  async function drag(x1, y1, x2, y2) {
    await page.mouse.move(x1, y1);
    await pause(30);
    await page.mouse.down();
    await page.mouse.move(x2, y2, { steps: 8 });
    await pause(700);
    await page.mouse.up();
  }

  /** Makes something in the middle of the page from a typed request, and leaves it selected. */
  async function place(request) {
    await click('Make in area');
    await click('Middle');
    await page.fill('#ask', request);
    await click('Make it');
    await click('Finish');
  }
  return { pause, click, objs, scr, shaky, ring, drag, place };
}

module.exports = { suite };
