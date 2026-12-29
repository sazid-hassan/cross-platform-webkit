// Browsing history, kept across runs, and the browser's own pages. They are
// served on localhost under a random path, so tested sites cannot read it.
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { randomUUID } = require('crypto');
const { status, namesOf, DEV_PORT } = require('./home');
const { renderHome, renderHistory, renderError } = require('./pages');

const LIMIT = 500;
const DEFAULT_FILE = path.join(os.homedir(), '.webkit-engine', 'history.json');

async function startHistory(context, file = DEFAULT_FILE, { version, device, targets } = {}) {
  let entries = [];
  try { entries = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* none yet */ }

  const save = () => {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(entries), { mode: 0o600 });
    } catch (error) {
      console.warn(`Could not save history: ${error.message}`);
    }
  };

  const address = `/history/${randomUUID()}`;
  const server = http.createServer((req, res) => {
    const failed = new URL(req.url, 'http://localhost');
    if (failed.pathname === `${address}/failed`) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'referrer-policy': 'no-referrer' });
      return res.end(renderError(failed.searchParams.get('url') || '', failed.searchParams.get('reason') || ''));
    }
    if (failed.pathname === `${address}/status`) {
      return status(Number(failed.searchParams.get('turn')) >>> 0, targets).then((result) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(result));
      });
    }
    if (req.url === `${address}?new`) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'referrer-policy': 'no-referrer' });
      return res.end(renderHome({ address, version, device, entries, devPort: DEV_PORT, servers: namesOf(targets) }));
    }
    if (req.url !== address) { res.statusCode = 404; return res.end(); }
    if (req.method === 'POST') {
      entries = [];
      save();
      res.writeHead(303, { location: address });
      return res.end();
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'referrer-policy': 'no-referrer' });
    res.end(renderHistory({ address, entries }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;

  // Say why a page did not load, instead of staying silently on the previous one.
  function reportFailure(page, request) {
    const reason = request.failure()?.errorText || 'The page could not be loaded.';
    const url = request.url();
    if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
    if (/cancel|abort|interrupted/i.test(reason) || !/^https?:/.test(url) || url.startsWith(origin)) return;
    const query = new URLSearchParams({ url, reason });
    setTimeout(() => page.goto(`${origin}${address}/failed?${query}`).catch(() => {}), 100);
  }

  function watch(page) {
    page.on('requestfailed', (request) => reportFailure(page, request));
    let current;
    page.on('framenavigated', (frame) => {
      const url = frame.url();
      if (frame !== page.mainFrame() || !/^https?:/.test(url) || url.startsWith(origin)) return;
      current = { url, title: '', time: Date.now() };
      entries = [current, ...entries.filter((e, i) => i > 0 || e.url !== url)].slice(0, LIMIT);
      save();
    });
    page.on('load', async () => {
      const entry = current;
      const title = await page.title().catch(() => '');
      if (entry && title && entry.url === page.url()) { entry.title = title; save(); }
    });
  }
  context.pages().forEach(watch);
  context.on('page', watch);

  return { url: origin + address, newTabUrl: `${origin}${address}?new`, close: () => { server.close(); server.closeAllConnections(); } };
}

module.exports = { startHistory };
