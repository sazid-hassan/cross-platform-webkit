// Headless check of the Network panel, offline and dark mode, shortcuts and actions.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');
const { launch } = require('../src/browser');

(async () => {
  let loads = 0;
  let scripts = 0;
  const site = http.createServer((req, res) => {
    if (req.url === '/style.css') {
      res.setHeader('content-type', 'text/css');
      return res.end('h1 { color: rgb(1, 2, 3) }');
    }
    if (req.url === '/cached.js') {
      scripts++;
      res.setHeader('cache-control', 'max-age=3600');
      res.setHeader('content-type', 'text/javascript');
      return res.end('');
    }
    if (req.url !== '/') { res.statusCode = 404; return res.end('nope'); }
    loads++;
    res.setHeader('content-type', 'text/html');
    res.end('<link rel="stylesheet" href="/style.css"><title>Test shop</title><h1>shop</h1><img src="/missing.png"><script src="/cached.js"></script>');
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${site.address().port}`;
  const screenshots = fs.mkdtempSync(path.join(os.tmpdir(), 'webkit-shots-'));
  const historyFile = path.join(screenshots, 'data', 'history.json');
  const session = await launch({ url: `${base}/`, headless: true, screenshots, historyFile });
  const { page } = session;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  try {
    const client = new WebSocket(`ws://${new URL(session.devtoolsUrl).searchParams.get('ws')}`);
    await new Promise((resolve, reject) => client.once('open', resolve).once('error', reject));
    const events = [];
    const waiting = new Map();
    client.on('message', (data) => {
      const m = JSON.parse(data);
      if (m.id) waiting.get(m.id)?.(m); else events.push(m);
    });
    let id = 0;
    const call = (method, params = {}) => new Promise((resolve, reject) => {
      const n = ++id;
      const timer = setTimeout(() => reject(new Error(`timeout: ${method}`)), 5000);
      waiting.set(n, (m) => { clearTimeout(timer); resolve(m); });
      client.send(JSON.stringify({ id: n, method, params }));
    });
    const find = (method, url) => {
      const sent = events.find((e) =>
        e.method === 'Network.requestWillBeSent' && e.params.request.url === url);
      return sent && events.find((e) => e.method === method && e.params.requestId === sent.params.requestId);
    };

    // Requests made before DevTools connected are still listed.
    await call('Network.enable');
    await sleep(500);
    assert.strictEqual(find('Network.responseReceived', `${base}/`)?.params.type, 'Document');
    assert.strictEqual(find('Network.responseReceived', `${base}/missing.png`)?.params.response.status, 404);
    const css = find('Network.responseReceived', `${base}/style.css`);
    assert.ok(find('Network.loadingFinished', `${base}/style.css`), 'finished');
    const { result } = await call('Network.getResponseBody', { requestId: css.params.requestId });
    assert.ok(result.body.includes('rgb(1, 2, 3)'), 'response body');
    console.log('ok  Network lists documents, CSS, images and their bodies');

    await call('Network.emulateNetworkConditions', { offline: true });
    assert.strictEqual(await page.evaluate(() => fetch('/x').then(() => 'loaded', () => 'blocked')), 'blocked');
    await call('Network.emulateNetworkConditions', { offline: false });
    const dark = () => page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
    await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
    assert.strictEqual(await dark(), true);
    console.log('ok  offline and dark mode');

    const command = process.platform === 'darwin' ? 'Meta' : 'Control';
    const before = loads;
    await page.keyboard.press(`${command}+KeyR`);
    await sleep(1000);
    assert.strictEqual(loads, before + 1, 'reload shortcut reloads once');

    await page.keyboard.press(`${command}+Shift+KeyS`);
    await sleep(1500);
    assert.strictEqual(fs.readdirSync(screenshots).filter((f) => f.endsWith('.png')).length, 1, 'screenshot saved');

    await page.evaluate(() => { localStorage.setItem('cart', '1'); document.cookie = 'consent=yes'; });
    await page.keyboard.press(`${command}+Shift+Backspace`);
    await sleep(1500);
    assert.deepStrictEqual(
      await page.evaluate(() => [localStorage.getItem('cart'), document.cookie]), [null, '']);
    console.log('ok  reload, screenshot and clear-data shortcuts');
    client.close();

    // Toolbar: hover the trash icon, then pick from the menu above it.
    const size = await page.evaluate(() => ({ height: innerHeight }));
    const host = await page.locator('webkit-qa-toolbar').count();
    assert.strictEqual(host, 1, 'toolbar');
    const bottom = size.height - 12;
    const iconX = (index) => 12 + 5 + 15 + index * 32;
    const pick = async (row) => {
      await page.mouse.move(iconX(4), bottom - 20);
      await sleep(200);
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
      await page.mouse.click(iconX(4) + 20, bottom - 120 + row * 24);
      await sleep(1500);
    };
    await page.evaluate(() => { document.cookie = 'consent=yes'; localStorage.setItem('cart', '1'); });
    await pick(0);
    assert.deepStrictEqual(
      await page.evaluate(() => [localStorage.getItem('cart'), document.cookie]), ['1', ''], 'cookies only');
    const cached = scripts;
    await page.reload();
    await sleep(500);
    const beforeClear = scripts;
    await pick(1);
    assert.ok(scripts > beforeClear, `cache cleared (${cached}, ${beforeClear}, ${scripts})`);
    console.log('ok  toolbar clears cookies and cache');

    await page.mouse.click(iconX(3), bottom - 20); // History
    await sleep(1500);
    assert.strictEqual(page.url(), session.historyUrl);
    assert.ok((await page.textContent('ul')).includes('Test shop'), 'history lists the page');
    assert.ok(fs.readFileSync(historyFile, 'utf8').includes(`${base}/`), 'history saved');
    await page.click('text=Clear history');
    await sleep(500);
    assert.strictEqual(fs.readFileSync(historyFile, 'utf8'), '[]');
    console.log('ok  history page, saved to disk, can be cleared');
  } finally {
    await session.browser.close();
    site.close();
    fs.rmSync(screenshots, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
