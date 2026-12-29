// The browser's own pages: start, history and load error. Self-contained: no
// external fonts, images or scripts.
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const escape = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const LOGO = `<svg class="logo" viewBox="100 100 824 824" aria-hidden="true">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#35d0c0"/><stop offset="1" stop-color="#5b5bf0"/></linearGradient></defs>
<rect x="100" y="100" width="824" height="824" rx="210" fill="url(#g)"/><circle cx="512" cy="512" r="290" fill="#fff"/>
<g class="needle"><path d="M512 270L578 512H446Z" fill="#ff8a3d"/><path d="M512 754L446 512H578Z" fill="#26306b"/><circle cx="512" cy="512" r="32" fill="#fff"/></g></svg>`;

const CSS = `
:root{color-scheme:light dark;--bg:#f4f5fb;--text:#14152b;--muted:#6b6e86;--card:rgba(255,255,255,.72);
--line:rgba(20,21,43,.09);--accent:#5b5bf0;--teal:#14b8a6;--shadow:0 10px 30px rgba(31,35,90,.09)}
@media (prefers-color-scheme:dark){:root{--bg:#0d0e18;--text:#eef0ff;--muted:#8f93b0;--card:rgba(28,30,48,.66);
--line:rgba(255,255,255,.08);--accent:#8b8bff;--teal:#2dd4bf;--shadow:0 12px 34px rgba(0,0,0,.35)}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:var(--bg);color:var(--text);
font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif}
.aurora{position:fixed;inset:-30vmax;z-index:-1;filter:blur(60px);opacity:.55;pointer-events:none;
background:radial-gradient(30vmax 30vmax at 30% 30%,rgba(91,91,240,.45),transparent 70%),
radial-gradient(28vmax 28vmax at 72% 26%,rgba(45,212,191,.38),transparent 70%),
radial-gradient(26vmax 26vmax at 55% 78%,rgba(255,138,61,.22),transparent 70%);animation:drift 24s ease-in-out infinite alternate}
@keyframes drift{to{transform:translate3d(5vmax,-3vmax,0) rotate(14deg)}}
@keyframes rise{from{opacity:0;transform:translateY(14px)}}
@keyframes pulse{0%{box-shadow:0 0 0 0 rgba(34,197,94,.55)}100%{box-shadow:0 0 0 9px rgba(34,197,94,0)}}
@keyframes sway{from{transform:rotate(30deg)}to{transform:rotate(58deg)}}
main{max-width:860px;margin:0 auto;padding:56px 22px 110px}
main>*{animation:rise .55s cubic-bezier(.2,.8,.2,1) both}
main>:nth-child(2){animation-delay:.07s}main>:nth-child(3){animation-delay:.14s}
main>:nth-child(n+4){animation-delay:.21s}
.hero{display:flex;gap:18px;align-items:center;margin-bottom:26px}
.logo{width:68px;height:68px;flex:none;filter:drop-shadow(0 8px 18px rgba(91,91,240,.35))}
.needle{transform-origin:512px 512px;animation:sway 3.2s ease-in-out infinite alternate}
h1{margin:0;font-size:30px;letter-spacing:-.02em;line-height:1.2}
h2{margin:30px 0 12px;font-size:12px;letter-spacing:.09em;text-transform:uppercase;color:var(--muted)}
.muted,small{color:var(--muted)}
.spacer{flex:1}
.pill{display:inline-flex;align-items:center;gap:9px;padding:7px 14px;border-radius:99px;background:var(--card);
border:1px solid var(--line);white-space:nowrap}
.dot{display:inline-block;flex:none;width:9px;height:9px;border-radius:50%;background:#a3a6bd}
.up{background:#22c55e}.down{background:#f43f5e}.wait{background:#facc15}.pill .up{animation:pulse 1.8s infinite}
.search{display:flex;align-items:center;gap:12px;padding:6px 8px 6px 20px;border-radius:18px;background:var(--card);
border:1px solid var(--line);box-shadow:var(--shadow);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);transition:.2s}
.search:focus-within{border-color:var(--accent);box-shadow:0 0 0 4px rgba(91,91,240,.18),var(--shadow)}
input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:inherit;font:inherit;font-size:17px;padding:11px 0}
button{font:inherit;font-weight:600;border:0;border-radius:12px;padding:10px 18px;cursor:pointer;color:#fff;
background:linear-gradient(135deg,var(--accent),var(--teal));transition:.15s}
button:hover{filter:brightness(1.08);transform:translateY(-1px)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:12px}
.wide{grid-template-columns:repeat(auto-fill,minmax(248px,1fr))}
.card{display:block;min-width:0;padding:14px 16px;border-radius:16px;background:var(--card);border:1px solid var(--line);
box-shadow:var(--shadow);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);color:inherit;text-decoration:none;
transition:transform .18s,border-color .18s}
a.card:hover,.lift:hover{transform:translateY(-3px);border-color:var(--accent)}
.row{display:flex;align-items:center;gap:9px}
.ms{font-size:24px;font-weight:650;letter-spacing:-.02em;margin:6px 0 2px}.ms small{font-size:12px;font-weight:400}
.radar{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:28px;padding:22px}
canvas{width:300px;height:300px;flex:none}
.servers{flex:1;min-width:230px;display:grid;gap:4px}
.server{display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:10px;transition:background .5s}
.server.now{background:rgba(91,91,240,.14)}
.server b{margin-left:auto;font-variant-numeric:tabular-nums}
.clip{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}
.avatar{flex:none;width:34px;height:34px;border-radius:10px;display:grid;place-items:center;font-weight:700;color:#fff}
kbd{font:12px ui-monospace,Menlo,Consolas,monospace;padding:3px 7px;border-radius:7px;border:1px solid var(--line);
border-bottom-width:2px;background:var(--card)}
.keys{display:flex;flex-wrap:wrap;gap:10px 20px;color:var(--muted)}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
@media (max-width:560px){.hero{flex-wrap:wrap}.spacer{display:none}}`;

const layout = (title, body) => `<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>${CSS}</style><div class="aurora"></div><main>${body}</main>`;

// A coloured initial in place of a favicon, so nothing is fetched from sites.
function entry(e, extra = '') {
  let host = e.url;
  try { host = new URL(e.url).host; } catch { /* keep the address */ }
  const hue = [...host].reduce((sum, c) => sum + c.charCodeAt(0) * 7, 0) % 360;
  return `<li><a class="card row" href="${escape(e.url)}">
<span class="avatar" style="background:hsl(${hue} 62% 52%)">${escape(host.replace(/^www\./, '')[0]?.toUpperCase() || '?')}</span>
<span style="min-width:0"><strong class="clip">${escape(e.title || host)}</strong><small class="clip">${escape(e.url)}</small>${extra}</span></a></li>`;
}
const list = (items) => `<ul class="grid wide" style="list-style:none;padding:0;margin:0">${items}</ul>`;
const FILTER = `const filter = (text) => { for (const li of document.querySelectorAll('li'))
  li.hidden = !li.textContent.toLowerCase().includes(text.trim().toLowerCase()); };`;

function build() {
  try {
    return execFileSync('git', ['log', '-1', '--format=%h, %cs'],
      { cwd: path.join(__dirname, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return require('../package.json').version;
  }
}

// os.release() is the kernel version on macOS, not the version people know.
function system() {
  let name = `${os.type()} ${os.release()}`;
  if (process.platform === 'win32') name = os.version();
  if (process.platform === 'darwin') {
    try { name = `macOS ${execFileSync('sw_vers', ['-productVersion'], { encoding: 'utf8' }).trim()}`; } catch { /* keep */ }
  }
  return `${name} (${os.arch()})`;
}

function renderHome({ address, version, device, entries, devPort, servers }) {
  const mac = process.platform === 'darwin';
  const key = mac ? 'Cmd' : 'Ctrl';
  const keys = [[`${key} T`, 'New tab'], [`${key} R`, 'Reload'], [`${key} Shift S`, 'Screenshot'],
    [mac ? 'Cmd Option I' : 'F12', 'DevTools'], ['Right-click', 'More']];
  const facts = [['Viewing as', device || 'Desktop Safari'], ['System', system()], ['Build', build()]];
  return layout('New Tab', `
<header class="hero">${LOGO}<div>
<h1 id="hello">WebKit QA</h1>
<div>Safari equivalent <strong>${escape(version)}</strong></div>
</div><div class="spacer"></div><div class="pill" id="online"><span class="dot"></span>Checking connection...</div></header>

<form class="search" onsubmit="event.preventDefault(); go(this.url.value)">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" opacity=".5"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
<input name="url" autofocus autocomplete="off" spellcheck="false" placeholder="Enter a store address, or search your recent pages"
  oninput="filter(this.value)"><button>Open</button></form>

<section><h2>Theme server</h2><div class="card row" id="dev"><span class="dot"></span>Checking port ${devPort}...</div></section>
<section><h2>Connection</h2><div class="card radar">
<canvas id="radar" role="img" aria-label="Ping results by server"></canvas><div class="servers" id="servers"></div>
</div></section>
<section><h2>Recent</h2>
${entries.length ? `${list(entries.slice(0, 6).map((e) => entry(e)).join(''))}
<p><a href="${address}" style="color:var(--accent)">All history →</a></p>`
    : '<div class="card muted">Pages you open will appear here.</div>'}</section>
<section><h2>This browser</h2><div class="grid wide">
${facts.map(([name, value]) => `<div class="card"><small>${name}</small><strong class="clip" title="${escape(value)}">${escape(value)}</strong></div>`).join('')}
</div></section>
<section><h2>Shortcuts</h2><div class="keys">
${keys.map(([k, what]) => `<span><kbd>${k}</kbd> ${what}</span>`).join('')}</div></section>

<script>
${FILTER}
const go = (value) => {
  const u = value.trim();
  if (u) location.href = /^[a-z]+:\\/\\//i.test(u) ? u : (/^(localhost|127\\.)/.test(u) ? 'http://' : 'https://') + u;
};
const hour = new Date().getHours();
document.getElementById('hello').textContent = 'Good ' + (hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening');

const make = (tag, props = {}, ...children) => {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
};
const dot = (up) => make('span', { className: 'dot ' + (up ? 'up' : 'down') });
// Radar: each server has its own bearing. A ping drops a dot there, nearer the
// centre the faster it answered; failures sit on the rim.
const SIZE = 300, MID = SIZE / 2, RIM = 132, LIFE = 9000;
const canvas = document.getElementById('radar');
const ratio = window.devicePixelRatio || 1;
canvas.width = canvas.height = SIZE * ratio;
const pen = canvas.getContext('2d');
pen.scale(ratio, ratio);
const still = matchMedia('(prefers-reduced-motion: reduce)');

const names = ${JSON.stringify(servers).replace(/</g, '\\u003c')};
const results = [], waiting = new Set();
const TURN = (Math.PI * 2) / names.length; // the sweep moves one server per second
let dots = [], start, step = -1;
const bearing = (index) => index * TURN - Math.PI / 2;
const radius = (ms) => ms === null ? RIM - 7 : 22 + Math.min(1, Math.log10(Math.max(ms, 10) / 10) / 2) * (RIM - 44);

function draw(now) {
  // The sweep follows the clock, never the replies, and pings whoever it reaches.
  start ??= now;
  const second = Math.floor((now - start) / 1000);
  if (second !== step) { step = second; ping(step % names.length, now); }
  pen.clearRect(0, 0, SIZE, SIZE);
  const face = pen.createRadialGradient(MID, MID, 0, MID, MID, RIM);
  face.addColorStop(0, '#10322f');
  face.addColorStop(1, '#07151a');
  pen.fillStyle = face;
  pen.beginPath();
  pen.arc(MID, MID, RIM, 0, Math.PI * 2);
  pen.fill();

  pen.strokeStyle = 'rgba(94,234,212,.22)';
  pen.lineWidth = 1;
  for (const r of [RIM / 4, RIM / 2, (RIM * 3) / 4, RIM]) {
    pen.beginPath();
    pen.arc(MID, MID, r, 0, Math.PI * 2);
    pen.stroke();
  }
  pen.beginPath();
  pen.moveTo(MID - RIM, MID); pen.lineTo(MID + RIM, MID);
  pen.moveTo(MID, MID - RIM); pen.lineTo(MID, MID + RIM);
  pen.stroke();

  if (!still.matches) { // the sweep reaches each server as it is pinged
    const angle = bearing(0) + ((now - start) / 1000) * TURN;
    for (let i = 0; i < 40; i++) {
      pen.fillStyle = 'rgba(45,212,191,' + 0.34 * (1 - i / 40) ** 2 + ')';
      pen.beginPath();
      pen.moveTo(MID, MID);
      pen.arc(MID, MID, RIM, angle - (i + 1) * 0.035, angle - i * 0.035);
      pen.fill();
    }
  }

  dots = dots.filter((d) => d.ms === undefined || now - d.at < LIFE);
  for (const d of dots) {
    const pending = d.ms === undefined; // yellow until the reply arrives
    const since = now - d.at;
    // Waits halfway out, then slides to the distance that matches the reply.
    const distance = pending ? RIM / 2
      : RIM / 2 + (radius(d.ms) - RIM / 2) * (still.matches ? 1 : Math.min(1, since / 300));
    const x = MID + Math.cos(d.angle) * distance;
    const y = MID + Math.sin(d.angle) * distance;
    const rgb = pending ? '250,204,21' : d.ms === null ? '251,82,110' : '74,222,128';
    pen.fillStyle = pen.shadowColor = 'rgb(' + rgb + ')';
    pen.globalAlpha = pending ? 1 : 1 - since / LIFE;
    pen.shadowBlur = 12;
    pen.beginPath();
    pen.arc(x, y, 5, 0, Math.PI * 2);
    pen.fill();
    pen.shadowBlur = 0;
    if (!pending && !still.matches && since < 900) { // ripple on arrival
      pen.strokeStyle = 'rgba(' + rgb + ',' + (1 - since / 900) + ')';
      pen.beginPath();
      pen.arc(x, y, 5 + since / 50, 0, Math.PI * 2);
      pen.stroke();
    }
    pen.globalAlpha = 1;
  }

  pen.fillStyle = 'rgba(204,251,241,.8)';
  pen.font = '10px system-ui';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  names.forEach((name, i) => pen.fillText(name,
    MID + Math.cos(bearing(i)) * (RIM - 22), MID + Math.sin(bearing(i)) * (RIM - 22)));
  requestAnimationFrame(draw); // paused by the browser while the tab is hidden
}

let current = 0;
function rows() {
  document.getElementById('servers').replaceChildren(...names.map((name, i) => {
    const r = results[i];
    const state = waiting.has(i) ? 'wait' : r ? (r.ms === null ? 'down' : 'up') : '';
    return make('div', { className: 'server' + (i === current ? ' now' : '') },
      make('span', { className: 'dot ' + state }), name,
      make('b', { textContent: waiting.has(i) ? 'pinging' : !r ? '…' : r.ms === null ? 'failed' : r.ms + ' ms' }));
  }));
}

function theme(running) {
  const row = [dot(running), make('span', {}, running
    ? 'Running on 127.0.0.1:${devPort}' : 'Nothing is running on 127.0.0.1:${devPort}'),
    make('span', { className: 'spacer' }), running
      ? make('button', { textContent: 'Open preview', onclick: () => go('http://127.0.0.1:${devPort}') })
      : make('kbd', { textContent: 'shopify theme dev' })];
  document.getElementById('dev').replaceChildren(...row);
}

let shown; // theme server state, so its button is not rebuilt every second
async function ping(index, now) {
  // A little scatter so repeated pings do not hide one another.
  const mark = { angle: bearing(index) + (Math.random() - 0.5) * 0.3, at: now };
  dots.push(mark);
  waiting.add(current = index);
  rows();

  let reply = { server: { ms: null } };
  try { reply = await (await fetch('${address}/status?turn=' + index)).json(); } catch { /* shown as failed */ }
  Object.assign(mark, { ms: reply.server.ms, at: performance.now() });
  results[index] = reply.server;
  waiting.delete(index);
  rows();

  const checked = results.filter(Boolean);
  const up = checked.filter((r) => r.ms !== null).length;
  document.getElementById('online').replaceChildren(dot(up),
    up ? 'Online · ' + up + ' of ' + checked.length + ' servers reachable' : 'Offline');
  if (reply.devServer !== undefined && shown !== reply.devServer) theme(shown = reply.devServer);
}
requestAnimationFrame(draw); // drawing and pinging both pause while the tab is hidden
</script>`);
}

function renderHistory({ address, entries }) {
  return layout('History', `
<header class="hero">${LOGO}<div><h1>History</h1><div class="muted">${entries.length} page${entries.length === 1 ? '' : 's'}</div></div>
<div class="spacer"></div><form method="post" action="${address}"><button>Clear history</button></form></header>
<div class="search"><input placeholder="Search history" autofocus oninput="filter(this.value)"></div>
<section style="margin-top:22px">${entries.length
    ? list(entries.map((e) => entry(e, `<small class="clip">${escape(new Date(e.time).toLocaleString())}</small>`)).join(''))
    : '<div class="card muted">No history yet.</div>'}</section>
<script>${FILTER}</script>`);
}

function renderError(url, reason) {
  return layout('Cannot open page', `
<header class="hero">${LOGO}<div><h1>Cannot open this page</h1><div class="muted">${escape(reason)}</div></div></header>
<div class="card"><strong style="overflow-wrap:anywhere">${escape(url)}</strong>
<p class="muted">For a local address, check that the server (for example <kbd>shopify theme dev</kbd>) is still running.</p>
<p style="margin-bottom:0"><a href="${escape(url)}"><button>Try again</button></a></p></div>`);
}

module.exports = { renderHome, renderHistory, renderError };
