const path = require('path');
const { webkit, devices } = require('playwright');
const fs = require('fs');
const { startDevtools } = require('./devtools');
const { devtoolsWindows } = require('./devtools-window');
const { brandedExecutable } = require('./app-icon');

async function launch({ url, device, applePay = true, devtools = true, headless = false, devtoolsHeadless = headless }) {
  if (device && !devices[device]) throw new Error(`Unknown device "${device}". Run with --list-devices.`);
  const profile = device
    ? devices[device]
    : { userAgent: devices['Desktop Safari'].userAgent, viewport: null };
  // viewport: null (follow the window size) is only valid when a window exists.
  if (!device && headless) delete profile.viewport;

  const browser = await webkit.launch({
    headless,
    executablePath: headless ? undefined : brandedExecutable(),
  });
  const context = await browser.newContext(profile);
  if (applePay) await context.addInitScript({ path: path.join(__dirname, 'inject-apple-pay.js') });
  const windows = devtools ? devtoolsWindows({ headless: devtoolsHeadless }) : null;
  const tools = devtools ? await startDevtools(context, windows) : null;
  if (tools) {
    const controls = fs.readFileSync(path.join(__dirname, 'inject-controls.js'), 'utf8').trim();
    await context.addInitScript(`${controls}(${JSON.stringify({ mac: process.platform === 'darwin' })})`);
  }

  const page = await context.newPage();
  const devtoolsUrl = tools && await tools.attach(page);
  if (tools) context.on('page', (popup) => popup !== page && tools.attach(popup).catch(() => {}));

  browser.on('disconnected', () => {
    tools?.close();
    windows?.close().catch(() => {});
  });
  await page.goto(url || 'about:blank').catch((e) => console.error(`Could not load ${url}: ${e.message.split('\n')[0]}`));

  return { browser, context, page, devtoolsUrl, windows, listUrl: tools && tools.listUrl };
}

module.exports = { launch };
