// Browsing history, kept across runs, and the page that lists it. The page is
// served on localhost under a random path, so tested sites cannot read it.
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { randomUUID } = require('crypto');

const LIMIT = 500;
const DEFAULT_FILE = path.join(os.homedir(), '.webkit-engine', 'history.json');

const escape = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function startHistory(context, file = DEFAULT_FILE) {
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
  const render = (newTab) => `<!doctype html><meta charset="utf-8"><title>${newTab ? 'New Tab' : 'History'}</title>
<style>body{font:14px -apple-system,"Segoe UI",sans-serif;max-width:760px;margin:40px auto;padding:0 20px}
li{padding:7px 0;border-bottom:1px solid #eee;list-style:none;overflow-wrap:anywhere}ul{padding:0}
small{color:#777;display:block}input{width:100%;padding:8px;box-sizing:border-box}</style>
<h1>${newTab ? 'New tab' : 'History'}</h1>
${newTab ? `<form onsubmit="event.preventDefault(); const u = this.url.value.trim();
  if (u) location.href = /^[a-z]+:\\/\\//i.test(u) ? u : (/^(localhost|127\\.)/.test(u) ? 'http://' : 'https://') + u">
<p><input name="url" autofocus placeholder="Enter an address"></p></form>` : ''}
<form method="post" action="${address}"><button>Clear history</button></form>
<p><input placeholder="Search" oninput="for (const li of document.querySelectorAll('li'))
  li.hidden = !li.textContent.toLowerCase().includes(this.value.toLowerCase())"></p>
<ul>${entries.map((e) => `<li><a href="${escape(e.url)}">${escape(e.title || e.url)}</a>
<small>${escape(new Date(e.time).toLocaleString())} · ${escape(e.url)}</small></li>`).join('')}</ul>
${entries.length ? '' : '<p>No history yet.</p>'}`;

  const server = http.createServer((req, res) => {
    const newTab = req.url === `${address}?new`;
    if (req.url !== address && !newTab) { res.statusCode = 404; return res.end(); }
    if (req.method === 'POST') {
      entries = [];
      save();
      res.writeHead(303, { location: address });
      return res.end();
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'referrer-policy': 'no-referrer' });
    res.end(render(newTab));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;

  function watch(page) {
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
