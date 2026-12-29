// Connection and theme-server checks shown on the start page.
const net = require('net');

// Small public "am I online?" endpoints from different providers. Requests carry
// no cookies or page data, and are made only while the start page is open.
const TARGETS = [
  ['Google', 'https://www.gstatic.com/generate_204'],
  ['Cloudflare', 'https://cp.cloudflare.com/generate_204'],
  ['Apple', 'https://captive.apple.com/hotspot-detect.html'],
  ['Microsoft', 'http://www.msftconnecttest.com/connecttest.txt'],
  ['Shopify', 'https://cdn.shopify.com/'],
];
const DEV_PORT = 9292; // shopify theme dev

async function ping([name, url]) {
  const start = performance.now();
  try {
    // Any answer, even an error status, proves the server was reached.
    await fetch(url, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(4000) });
    return { name, ms: Math.round(performance.now() - start) };
  } catch {
    return { name, ms: null };
  }
}

const listening = (port) => new Promise((resolve) => {
  const socket = net.connect({ port, host: '127.0.0.1' });
  const done = (up) => { socket.destroy(); resolve(up); };
  socket.setTimeout(500, () => done(false));
  socket.once('connect', () => done(true)).once('error', () => done(false));
});

const namesOf = (targets = TARGETS) => targets.map(([name]) => name);

// One server per call: the start page calls each second and takes them in turn.
async function status(turn, targets = TARGETS) {
  const index = turn % targets.length;
  const [server, devServer] = await Promise.all([ping(targets[index]), listening(DEV_PORT)]);
  return { server, devServer };
}

module.exports = { status, namesOf, DEV_PORT };
