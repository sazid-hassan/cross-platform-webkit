// Headless check of the Shopify menu against a stand-in storefront.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { launch } = require('../src/browser');

(async () => {
  const requests = [];
  const site = http.createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    const send = (body) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(body));
    };
    if (req.url === '/products/tee.js') {
      return send({ title: 'Test Tee', variants: [{ id: 111, title: 'Small', price: 1999, available: false }] });
    }
    if (req.url === '/cart.js' || req.url === '/cart/clear.js') return send({ item_count: 0 });
    res.setHeader('content-type', 'text/html');
    res.end(`<h1>Tee</h1>
      <!-- BEGIN app block: shopify://apps/judge-me-reviews/blocks/badge/abc -->
      <script async src="//127.0.0.1:1/extensions/019a0000-0000-0000-0000-000000000000/bundle-builder-42/assets/a.js"></script>
      <script>function asyncLoad() { var urls = ["https:\\/\\/static.klaviyo.com\\/k.js?shop=demo", "https:\\/\\/unknown-app.invalid\\/x.js?shop=demo"]; }</script>
      <script>
      window.Shopify = { shop: 'demo.myshopify.com', theme: { id: 42, name: 'Dawn', role: 'main' }, routes: { root: '/' } };
    </script>`);
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${site.address().port}`;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'webkit-shopify-'));
  const session = await launch({
    url: `${base}/products/tee`, headless: true, historyFile: path.join(folder, 'history.json'),
  });
  const { page } = session;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  try {
    const bottom = await page.evaluate(() => innerHeight) - 12;
    const icon = 12 + 5 + 15 + 5 * 32; // sixth toolbar button
    const ROWS = 10; // entries on a product page
    const pick = async (row) => {
      await page.mouse.move(400, 100);
      await page.mouse.move(icon, bottom - 20);
      await sleep(200);
      await page.mouse.click(icon + 20, bottom - 72 - (ROWS - 1 - row) * 24);
      await sleep(1000);
    };
    const panel = () => page.locator('webkit-qa-panel pre').textContent();
    const shot = (name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, name) });

    await page.mouse.move(icon, bottom - 20);
    await sleep(200);
    await shot('shopify-menu.png');
    await pick(0);
    assert.ok((await panel()).includes('"title": "Test Tee"'), 'product JSON');
    await shot('shopify-json.png');
    await pick(1);
    assert.ok((await panel()).includes(`${base}/cart/111:1`), 'variant cart link');
    await pick(2);
    assert.ok((await panel()).includes('"item_count": 0'), 'cart JSON');
    await pick(4);
    assert.match(await panel(), /Theme ID\s+42/);
    console.log('ok  product JSON, variants, cart and theme info');

    await pick(5);
    const apps = await panel();
    for (const name of ['judge-me-reviews', 'bundle-builder ', 'Klaviyo', 'unknown-app.invalid']) {
      assert.ok(apps.includes(name), `detects ${name}`);
    }
    await shot('apps.png');
    console.log('ok  detects apps');

    await pick(3);
    assert.ok(requests.includes('POST /cart/clear.js'), 'empty cart');
    await pick(6);
    await page.locator('webkit-qa-panel input').fill('777');
    await page.locator('webkit-qa-panel input').press('Enter');
    await sleep(1000);
    assert.ok(page.url().endsWith('preview_theme_id=777'), 'theme preview');
    console.log('ok  empty cart and theme preview');

    // A draft theme's preview bar must not cover the toolbar.
    const gap = () => page.evaluate(() =>
      innerHeight - document.querySelector('webkit-qa-toolbar').getBoundingClientRect().bottom);
    await page.evaluate(() => {
      const bar = document.createElement('div');
      bar.id = 'PBarNextFrameWrapper';
      bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:60px;background:#000;z-index:2147483647';
      document.body.append(bar);
    });
    await sleep(800);
    assert.strictEqual(await gap(), 72, 'toolbar above the preview bar');
    await shot('preview-bar.png');
    await page.evaluate(() => document.getElementById('PBarNextFrameWrapper').remove());
    await sleep(800);
    assert.strictEqual(await gap(), 12, 'toolbar back down');
    console.log('ok  toolbar stays clear of the preview bar');
  } finally {
    await session.browser.close();
    site.close();
    fs.rmSync(folder, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
