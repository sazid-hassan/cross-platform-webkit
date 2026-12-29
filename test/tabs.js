// Headless check of tabs: shortcuts, link menu, toolbar list, and isolation.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { launch } = require('../src/browser');

(async () => {
  const site = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(`<title>Page ${req.url}</title><p><a href="/linked">a link</a></p>`);
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${site.address().port}`;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'webkit-tabs-'));
  const session = await launch({
    url: `${base}/one`, headless: true, historyFile: path.join(folder, 'history.json'),
  });
  const { page, context } = session;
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
    await fresh.keyboard.press(`${command}+KeyW`).catch(() => {}); // the tab closes mid-press
    await sleep(800);
    assert.strictEqual(context.pages().length, 1, 'close tab shortcut');
    console.log('ok  new tab, address box, close tab');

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
