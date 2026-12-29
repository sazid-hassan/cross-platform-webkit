// The Network panel, fed from Playwright so it shows every request (documents,
// CSS, images, scripts, failures), not only the fetch/XHR a page script can see.
// Also serves the DevTools settings that need the browser: offline and media.
const LIMIT = 500; // requests remembered for a DevTools window opened later

const TYPES = { xhr: 'XHR', eventsource: 'EventSource', texttrack: 'TextTrack', websocket: 'WebSocket' };
const typeOf = (request) => {
  const type = request.resourceType();
  return TYPES[type] || type[0].toUpperCase() + type.slice(1);
};

function networkPanel(page, send) {
  const entries = new Map(); // requestId -> { request, response, events }
  const ids = new WeakMap();
  let next = 0;
  let enabled = false;

  const now = () => performance.now() / 1000;
  const emit = (request, method, params) => {
    const id = ids.get(request);
    const entry = entries.get(id);
    if (!entry) return; // already dropped from the log
    const message = JSON.stringify({ method, params: { requestId: id, timestamp: now(), ...params } });
    entry.events.push(message);
    if (enabled) send(message);
  };

  page.on('request', (request) => {
    const id = `wk${++next}`;
    ids.set(request, id);
    entries.set(id, { request, events: [] });
    if (entries.size > LIMIT) entries.delete(entries.keys().next().value);
    emit(request, 'Network.requestWillBeSent', {
      loaderId: 'wk',
      documentURL: page.url(),
      wallTime: Date.now() / 1000,
      type: typeOf(request),
      initiator: { type: 'other' },
      request: {
        url: request.url(),
        method: request.method(),
        headers: request.headers(),
        postData: request.postData() ?? undefined,
      },
    });
  });

  page.on('response', (response) => {
    const request = response.request();
    const entry = entries.get(ids.get(request));
    if (entry) entry.response = response;
    const headers = response.headers();
    emit(request, 'Network.responseReceived', {
      loaderId: 'wk',
      type: typeOf(request),
      response: {
        url: response.url(),
        status: response.status(),
        statusText: response.statusText(),
        headers,
        mimeType: (headers['content-type'] || '').split(';')[0],
      },
    });
  });

  page.on('requestfinished', async (request) => {
    const size = await request.sizes().then((s) => s.responseBodySize + s.responseHeadersSize, () => 0);
    emit(request, 'Network.loadingFinished', { encodedDataLength: size });
  });

  page.on('requestfailed', (request) => emit(request, 'Network.loadingFailed', {
    type: typeOf(request),
    errorText: request.failure()?.errorText || 'Failed',
  }));

  async function body(id) {
    const response = entries.get(id)?.response;
    if (!response) throw new Error('No response body');
    const buffer = await response.body();
    const type = response.headers()['content-type'] || '';
    const text = /^text\/|json|javascript|xml|svg/.test(type);
    return { body: buffer.toString(text ? 'utf8' : 'base64'), base64Encoded: !text };
  }

  const handlers = {
    'Network.enable': () => {
      // A reloaded or reopened DevTools starts empty, so send the log again.
      enabled = true;
      for (const { events } of entries.values()) events.forEach(send);
    },
    'Network.disable': () => { enabled = false; },
    'Network.getResponseBody': ({ requestId }) => body(requestId),
    'Network.getRequestPostData': ({ requestId }) =>
      ({ postData: entries.get(requestId)?.request.postData() || '' }),
    'Network.emulateNetworkConditions': ({ offline }) => page.context().setOffline(offline),
    'Emulation.setEmulatedMedia': ({ media, features = [] }) => {
      const feature = (name) => features.find((f) => f.name === name)?.value || null;
      return page.emulateMedia({
        media: media || null,
        colorScheme: feature('prefers-color-scheme'),
        reducedMotion: feature('prefers-reduced-motion'),
      });
    },
  };

  // Answers a DevTools message here if it can; false means the page should.
  function handle({ id, method, params = {} }) {
    if (!Object.hasOwn(handlers, method)) return false;
    Promise.resolve()
      .then(() => handlers[method](params))
      .then(
        (result) => send(JSON.stringify({ id, result: result || {} })),
        (error) => send(JSON.stringify({ id, error: { code: -32000, message: error.message } })));
    return true;
  }

  return { handle };
}

module.exports = { networkPanel };
