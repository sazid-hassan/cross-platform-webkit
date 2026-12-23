const path = require('path');
const { webkit, chromium, devices } = require('playwright');
const { startDevtools } = require('./devtools');

async function launch({ url, device, applePay = true, devtools = true, headless = false }) {
  if (device && !devices[device]) throw new Error(`Unknown device "${device}". Run with --list-devices.`);
  const profile = device
    ? devices[device]
    : { userAgent: devices['Desktop Safari'].userAgent, viewport: null };
  // viewport: null (follow the window size) is only valid when a window exists.
  if (!device && headless) delete profile.viewport;

  const browser = await webkit.launch({ headless });
  const context = await browser.newContext(profile);
  if (applePay) await context.addInitScript({ path: path.join(__dirname, 'inject-apple-pay.js') });
  const tools = devtools ? await startDevtools(context) : null;

  const page = await context.newPage();
  const devtoolsUrl = tools && await tools.attach(page);
  if (tools) context.on('page', (popup) => popup !== page && tools.attach(popup).catch(() => {}));

  browser.on('disconnected', () => tools && tools.close());
  if (url) await page.goto(url).catch((e) => console.error(`Could not load ${url}: ${e.message.split('\n')[0]}`));

  return { browser, context, page, devtoolsUrl, listUrl: tools && tools.listUrl };
}

// The DevTools UI needs a Chromium browser. Use an installed one.
async function openDevtools(url) {
  for (const channel of ['chrome', 'msedge', 'chromium']) {
    try {
      const browser = await chromium.launch({ channel, headless: false });
      const page = await browser.newPage({ viewport: null });
      await page.goto(url);
      return browser;
    } catch { /* not installed, try the next one */ }
  }
  return null;
}

module.exports = { launch, openDevtools };
