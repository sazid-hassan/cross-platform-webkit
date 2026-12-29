// Headless end-to-end check: a strict-CSP page, DevTools protocol, navigation, Apple Pay stub.
const assert = require('assert');
const http = require('http');
const WebSocket = require('ws');
const { launch } = require('../src/browser');

const INSPECT_ROW = 172; // "Inspect Element", the last row of the right-click menu

(async () => {
  const site = http.createServer((req, res) => {
    res.setHeader('content-security-policy', "default-src 'self'");
    if (req.url === '/boom.js') {
      res.setHeader('content-type', 'text/javascript');
      return res.end("setTimeout(() => { throw new Error('uncaught-boom'); }); Promise.reject(new Error('rejected-boom'));");
    }
    res.setHeader('content-type', 'text/html');
    res.end(`<title>${req.url}</title><h1 id="t">page ${req.url}</h1><apple-pay-button></apple-pay-button>`);
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${site.address().port}`;
  const session = await launch({ url: `${base}/one`, headless: true,
    historyFile: require('path').join(require('os').tmpdir(), `wk-smoke-${process.pid}.json`) });


  try {
    const wsParam = new URL(session.devtoolsUrl).searchParams.get('ws');
    const client = new WebSocket(`ws://${wsParam}`);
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
      waiting.set(n, (m) => { clearTimeout(timer); resolve(m.result); });
      client.send(JSON.stringify({ id: n, method, params }));
    });
    const evaluate = async (expression) => (await call('Runtime.evaluate', { expression })).result.value;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const logged = (text) => events.some((e) =>
      e.method === 'Runtime.consoleAPICalled' && JSON.stringify(e.params).includes(text));

    await call('Runtime.enable');
    assert.strictEqual(await evaluate('document.querySelector("#t").textContent'), 'page /one');
    const { root } = await call('DOM.getDocument');
    const body = root.children.find((n) => n.nodeName === 'HTML').children.find((n) => n.nodeName === 'BODY');
    await call('DOM.requestChildNodes', { nodeId: body.nodeId, depth: -1 });
    assert.ok(JSON.stringify(events).includes('apple-pay-button'), 'Elements tree');
    assert.strictEqual(await evaluate('ApplePaySession.canMakePayments()'), true);
    console.log('ok  evaluate, DOM tree, Apple Pay stub under strict CSP');

    await session.page.goto(`${base}/two`);
    await sleep(500);
    await session.page.evaluate(() => console.log('after-navigation'));
    await sleep(500);
    assert.strictEqual(await evaluate('document.title'), '/two');
    assert.ok(logged('after-navigation'), 'console after navigation');
    console.log('ok  console and evaluate survive navigation');

    await session.page.addScriptTag({ url: '/boom.js' }); // a site script, not injected code
    await sleep(500);
    for (const text of ['uncaught-boom', 'rejected-boom']) {
      assert.ok(JSON.stringify(events).includes(`Error: ${text}`), text);
      console.log(`ok  ${text} reaches DevTools`);
    }
    client.close();

    // Nothing opens until asked; then the shortcut and the menu each open DevTools.
    assert.strictEqual(session.windows.pages.size, 0, 'DevTools closed at start');
    await session.page.keyboard.press(process.platform === 'darwin' ? 'Meta+Alt+KeyI' : 'F12');
    await sleep(3000);
    assert.strictEqual(session.windows.pages.size, 1, 'shortcut opens DevTools');
    const inspector = await [...session.windows.pages.values()][0];
    console.log('ok  keyboard shortcut opens DevTools');

    const box = await session.page.locator('#t').boundingBox();
    const x = Math.round(box.x + 20);
    const y = Math.round(box.y + box.height / 2);
    await session.page.mouse.click(x, y, { button: 'right' });
    assert.strictEqual(await session.page.locator('webkit-qa-menu').count(), 1, 'context menu');
    await session.page.mouse.click(x + 30, y + INSPECT_ROW);
    await sleep(2500);
    assert.strictEqual(await session.page.locator('webkit-qa-menu').count(), 0, 'menu closes');
    if (process.env.SHOT) await inspector.screenshot({ path: process.env.SHOT });
    console.log('ok  right-click menu');

    // The selection must keep following: script-added elements and a reopened window.
    const inspect = async (selector) => {
      const b = await session.page.locator(selector).boundingBox();
      const [left, top] = [Math.round(b.x + 5), Math.round(b.y + b.height / 2)];
      await session.page.mouse.click(left, top, { button: 'right' });
      await session.page.mouse.click(left + 30, top + INSPECT_ROW);
      await sleep(2500);
      const [devtools] = [...session.windows.pages.values()];
      return (await devtools).locator('li.selected').first().textContent();
    };
    await session.page.evaluate(() => document.body.insertAdjacentHTML('beforeend',
      '<div><div><div><span id="late">added-later</span></div></div></div>'));
    await sleep(500);
    assert.ok((await inspect('#late')).includes('added-later'), 'script-added element');
    assert.ok((await inspect('#t')).includes('h1'), 'back to an earlier element');
    await (await [...session.windows.pages.values()][0]).close();
    assert.ok((await inspect('#late')).includes('added-later'), 'reopened DevTools');
    console.log('ok  selection follows added elements and a reopened window');
  } finally {
    await session.browser.close();
    site.close();
    require('fs').rmSync(require('path').join(require('os').tmpdir(), `wk-smoke-${process.pid}.json`), { force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
