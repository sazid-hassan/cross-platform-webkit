// Headless check of tabs: shortcuts, link menu, toolbar list, and isolation.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { launch } = require('../src/browser');

(async () => {
  let pings = 0;
  const site = http.createServer((req, res) => {
    if (req.url === '/ping') pings++;
    if (req.url === '/slow') return setTimeout(() => res.end(), 2500);
    res.setHeader('content-type', 'text/html');
    res.end(`<title>Page ${req.url}</title><p><a href="/linked">a link</a></p>`);
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${site.address().port}`;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'webkit-tabs-'));
  const session = await launch({
    url: `${base}/one`, headless: true, historyFile: path.join(folder, 'history.json'),
    statusTargets: [['Local', `${base}/ping`], ['Closed', 'http://127.0.0.1:1/'], ['Slow', `${base}/slow`]],
  });
  const { page, context } = session;
  assert.strictEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED, undefined, 'certificate checks stay on');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const command = process.platform === 'darwin' ? 'Meta' : 'Control';

  try {
    await page.keyboard.press(`${command}+KeyT`);
    await sleep(1500);
    assert.strictEqual(context.pages().length, 2, 'new tab shortcut');
    const fresh = context.pages()[1];
    assert.strictEqual(await fresh.title(), 'New Tab');
    await fresh.fill('input[name=url]', `${base}/typed`);
    await fresh.press('input[name=url]', 'Enter');
    await sleep(1000);
    assert.strictEqual(fresh.url(), `${base}/typed`, 'address box');
    // An unreachable address says so, and offers to try again.
    const closed = http.createServer();
    await new Promise((r) => closed.listen(0, '127.0.0.1', r));
    const dead = `http://127.0.0.1:${closed.address().port}/`;
    await new Promise((r) => closed.close(r));
    await fresh.goto(dead).catch(() => {});
    await sleep(1500);
    assert.strictEqual(await fresh.title(), 'Cannot open page');
    assert.strictEqual(await fresh.locator('a').getAttribute('href'), dead);
    console.log('ok  unreachable address shows an error page');

    await fresh.keyboard.press(`${command}+KeyW`).catch(() => {}); // the tab closes mid-press
    await sleep(800);
    assert.strictEqual(context.pages().length, 1, 'close tab shortcut');
    console.log('ok  new tab, address box, close tab');

    // The start page, checked against local servers instead of the internet.
    const home = await context.newPage();
    await home.goto(session.historyUrl + '?new');
    // While a slow server is still pending, the sweep must carry on to the next.
    const row = (name) => home.locator('.server', { hasText: name }).textContent();
    await home.waitForFunction(() => document.getElementById('servers').textContent.includes('Slowpinging'),
      null, { timeout: 8000 });
    const before = pings;
    await home.waitForTimeout(1500);
    assert.ok((await row('Slow')).includes('pinging'), 'slow server still pending');
    assert.ok(pings > before, 'next server pinged meanwhile');
    await home.waitForFunction(
      () => document.getElementById('online').textContent.includes('2 of 3'), null, { timeout: 8000 });
    // The radar must show both a success (green) and a failure (red) dot.
    await home.waitForTimeout(2200);
    const colours = await home.evaluate(() => {
      const c = document.getElementById('radar');
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let green = 0, red = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if (g > 150 && r < 130 && b < 165) green++;
        if (r > 150 && g < 110) red++;
      }
      return { green, red };
    });
    assert.ok(colours.green > 10 && colours.red > 10, JSON.stringify(colours));
    const shown = await home.textContent('body');
    assert.match(shown, /Safari equivalent \d+\.\d+/);
    assert.match(shown, /2 of 3 servers reachable/);
    if (process.env.SHOTS) await home.screenshot({ path: path.join(process.env.SHOTS, 'home.png'), fullPage: true });
    await home.close();
    console.log('ok  start page shows version and connection status');

    const link = await page.locator('a').boundingBox();
    const [x, y] = [Math.round(link.x + 5), Math.round(link.y + 5)];
    await page.mouse.click(x, y, { button: 'right' });
    await page.mouse.click(x + 30, y + 16); // first row: Open Link in New Tab
    await sleep(1500);
    assert.strictEqual(context.pages()[1]?.url(), `${base}/linked`, 'link in new tab');
    console.log('ok  open link in new tab');

    // Toolbar list: 2 tabs and "New tab", stacked above the seventh button.
    const bottom = await page.evaluate(() => innerHeight) - 12;
    const icon = 12 + 5 + 15 + 6 * 32;
    await page.mouse.move(icon, bottom - 20);
    await sleep(500);
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'tabs.png') });
    const lastRow = bottom - 72;
    await page.mouse.click(icon + 20, lastRow);
    await sleep(1500);
    assert.strictEqual(context.pages().length, 3, 'toolbar new tab');
    console.log('ok  toolbar tab list');

    // A site calling the binding itself gets nothing and changes nothing.
    assert.strictEqual(await page.evaluate(() => window.__wkTabs('guess', 'list')), null);
    await page.evaluate(() => window.__wkTabs('guess', 'close'));
    assert.strictEqual(context.pages().length, 3);
    console.log('ok  sites cannot read or close tabs');
  } finally {
    await session.browser.close();
    site.close();
    fs.rmSync(folder, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
