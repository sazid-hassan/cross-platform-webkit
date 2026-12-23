// Chrome DevTools for a WebKit page.
//
//   DevTools UI  <--ws-->  chii server  <--ws-->  this process  <-->  chobitsu in the page
//
// The page talks to Node through a Playwright binding, not a socket, so a
// store's CSP and HTTPS mixed-content rules cannot block the debugger.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { randomUUID } = require('crypto');
const WebSocket = require('ws');
const chii = require('chii/server');
require('chii/server/lib/util').log = () => {}; // keep the terminal quiet

const REPLAY_ID = 1e9; // ids at or above this are ours; their replies are dropped

// WebKit's error.stack omits the message (V8's includes it) and chobitsu shows
// only the stack, so patch the message back in. chobitsu is pinned for this.
const chobitsu = fs.readFileSync(
  path.join(path.dirname(require.resolve('chobitsu')), 'chobitsu.js'), 'utf8')
  .replace('"error"===o?A.stack:',
    '"error"===o?(String(A.stack).includes(A.message)?A.stack:A.name+": "+A.message+"\\n"+A.stack):');

// WebKit runs init scripts before <html> exists and chobitsu needs it, so wait
// for the element. Hide AMD/CommonJS globals so the bundle attaches to window.
const agent = `if (window === window.top) {
  const start = () => {
    (function () { var module, exports, define; ${chobitsu}
    }).call(window);
    chobitsu.setOnMessage((message) => window.__wkToDevtools(message));
    window.__wkFromDevtools = (message) => chobitsu.sendRawMessage(message);
    // chobitsu reports uncaught errors but not rejected promises.
    addEventListener('unhandledrejection', (e) =>
      console.error('Uncaught (in promise)', e.reason));
  };
  if (document.documentElement) start();
  else new MutationObserver((_, observer) => {
    if (!document.documentElement) return;
    observer.disconnect();
    start();
  }).observe(document, { childList: true });
}`;

// Select the element at a point by driving chobitsu's own element picker. The
// events go to <html>, so the site's click handlers do not fire.
const pick = ({ x, y, id }) => {
  const call = (n, method, params) =>
    window.__wkFromDevtools(JSON.stringify({ id: id + n, method, params }));
  call(0, 'Overlay.setInspectMode', { mode: 'searchForNode', highlightConfig: {} });
  for (const type of ['mousemove', 'click']) {
    document.documentElement.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }));
  }
  call(1, 'Overlay.setInspectMode', { mode: 'none' });
};

async function startDevtools(context, windows) {
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${server.address().port}`;
  await chii.start({ server, domain: host });

  const tabs = new Map();
  const send = (page, message) =>
    page.evaluate((m) => window.__wkFromDevtools && window.__wkFromDevtools(m), message)
      .catch(() => {}); // page is navigating or closed

  await context.exposeBinding('__wkToDevtools', ({ page, frame }, message) => {
    const tab = tabs.get(page);
    if (!tab || frame !== page.mainFrame()) return;
    if (JSON.parse(message).id >= REPLAY_ID) return;
    if (tab.socket.readyState === WebSocket.OPEN) tab.socket.send(message);
  });
  await context.addInitScript({ content: agent });

  // Shortcut or "Inspect Element": show this tab's DevTools, then select the element.
  await context.exposeBinding('__wkInspect', async ({ page }, point) => {
    const tab = tabs.get(page);
    if (!tab) return;
    await windows.open(await tab.url);
    if (!point) return;
    await tab.ready;
    await page.evaluate(pick, { ...point, id: REPLAY_ID * 2 }).catch(() => {});
  });

  function attach(page) {
    const id = randomUUID();
    const query = new URLSearchParams({ url: page.url(), title: 'WebKit tab' });
    const socket = new WebSocket(`ws://${host}/target/${id}?${query}`);
    // "*.enable" calls, replayed after each navigation so open panels keep working.
    const enabled = new Map();
    // ready resolves once a DevTools window has asked for the document.
    let ready;
    const tab = { socket, ready: new Promise((resolve) => { ready = resolve; }) };
    tabs.set(page, tab);

    socket.on('message', (data) => {
      const message = data.toString();
      const { method } = JSON.parse(message);
      if (method && method.endsWith('.enable')) enabled.set(method, JSON.parse(message).params);
      send(page, message).then(() => method === 'DOM.getDocument' && setTimeout(ready, 500));
    });

    page.on('domcontentloaded', async () => {
      let n = 0;
      for (const [method, params] of enabled) {
        await send(page, JSON.stringify({ id: REPLAY_ID + n++, method, params }));
      }
      if (enabled.size && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ method: 'DOM.documentUpdated', params: {} }));
      }
    });
    page.on('close', () => { socket.close(); tabs.delete(page); });

    tab.url = new Promise((resolve, reject) => {
      socket.once('error', reject);
      socket.once('open', () => resolve(
        `http://${host}/front_end/chii_app.html?ws=` +
        encodeURIComponent(`${host}/client/${randomUUID()}?target=${id}`)));
    });
    return tab.url;
  }

  return { attach, listUrl: `http://${host}/`, close: () => { server.close(); server.closeAllConnections(); } };
}

module.exports = { startDevtools };
