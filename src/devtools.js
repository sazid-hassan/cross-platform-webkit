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
// Loading chii turns TLS certificate checks off for this whole process (its
// unused proxy route does that), so put the setting back.
const tls = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
const chii = require('chii/server');
if (tls === undefined) delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
else process.env.NODE_TLS_REJECT_UNAUTHORIZED = tls;
const { knownNodes } = require('./known-nodes');
const { networkPanel } = require('./network');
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

// Select the element at a point: send DevTools the levels of the tree it is
// missing (resending one it already has leaves its view stale), then select it.
const reveal = ({ x, y, known }) => {
  const target = document.elementFromPoint(x, y);
  if (!target) return;
  const dom = window.chobitsu.domain('DOM');
  const id = (node) => dom.getDOMNodeId({ node }).nodeId;
  const path = [target];
  while (path[0].parentElement) path.unshift(path[0].parentElement);
  const has = new Set(known);
  const missing = path.findIndex((node) => !has.has(id(node)));
  if (missing > 0) {
    for (const parent of path.slice(missing - 1, -1)) dom.requestChildNodes({ nodeId: id(parent) });
  }
  // Sent from here so they cannot overtake the tree messages above. The same
  // pair DevTools' own element picker produces: hover, then click.
  const emit = (method, params) => window.__wkToDevtools(JSON.stringify({ method, params }));
  emit('Overlay.nodeHighlightRequested', { nodeId: id(target) });
  emit('Overlay.inspectNodeRequested', { backendNodeId: id(target) });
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
    const parsed = JSON.parse(message);
    if (parsed.id >= REPLAY_ID) return;
    if (parsed.method?.startsWith('Network.')) return; // network.js reports these
    tab.nodes.read(parsed);
    if (tab.socket.readyState === WebSocket.OPEN) tab.socket.send(message);
  });
  await context.addInitScript({ content: agent });

  // Shortcut or "Inspect Element": show this tab's DevTools, then select the element.
  await context.exposeBinding('__wkInspect', async ({ page }, point) => {
    const tab = tabs.get(page);
    if (!tab) return;
    const url = await tab.url;
    if (!windows.isOpen(url)) tab.expectDevtools(); // a new window has to connect first
    await windows.open(url);
    if (!point) return;
    await tab.ready;
    await page.evaluate(reveal, { ...point, known: [...tab.nodes.ids] }).catch(() => {}); // page is navigating or closed
  });

  function attach(page) {
    const id = randomUUID();
    const query = new URLSearchParams({ url: page.url(), title: 'WebKit tab' });
    const socket = new WebSocket(`ws://${host}/target/${id}?${query}`);
    // "*.enable" calls, replayed after each navigation so open panels keep working.
    const enabled = new Map();
    // ready resolves once the DevTools window has asked for the document.
    let resolveReady;
    const tab = { socket, nodes: knownNodes() };
    tab.expectDevtools = () => { tab.ready = new Promise((resolve) => { resolveReady = resolve; }); };
    tab.expectDevtools();
    tabs.set(page, tab);
    const network = networkPanel(page,
      (message) => socket.readyState === WebSocket.OPEN && socket.send(message));

    socket.on('message', (data) => {
      const message = data.toString();
      const parsed = JSON.parse(message);
      if (network.handle(parsed)) return;
      const { method, params } = parsed;
      if (method && method.endsWith('.enable')) enabled.set(method, params);
      send(page, message).then(() => method === 'DOM.getDocument' && setTimeout(resolveReady, 500));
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
