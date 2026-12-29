const path = require('path');
const { webkit, devices } = require('playwright');
const fs = require('fs');
const { startDevtools } = require('./devtools');
const { devtoolsWindows } = require('./devtools-window');
const { brandedExecutable } = require('./app-icon');
const { installActions } = require('./actions');
const { startHistory } = require('./history');
const { installTabs } = require('./tabs');

async function launch({ url, device, applePay = true, devtools = true, headless = false, devtoolsHeadless = headless, screenshots,
  toolbar = true, historyFile, statusTargets }) {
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
  const history = await startHistory(context, historyFile,
    { version: browser.version(), device, targets: statusTargets });
  await installActions(context, { folder: screenshots, historyUrl: history.url });
  const tabs = await installTabs(context, { newTabUrl: history.newTabUrl });
  const read = (file) => fs.readFileSync(path.join(__dirname, file), 'utf8').trim();
  const options = JSON.stringify({ mac: process.platform === 'darwin', devtools, toolbar, token: tabs.token });
  await context.addInitScript(
    `${read('inject-controls.js')}(${options}, ${read('inject-shopify.js')})`);

  const page = await context.newPage();
  const devtoolsUrl = tools && await tools.attach(page);
  if (tools) context.on('page', (popup) => popup !== page && tools.attach(popup).catch(() => {}));

  browser.on('disconnected', () => {
    history.close();
    tools?.close();
    windows?.close().catch(() => {});
  });
  await page.goto(url || history.newTabUrl).catch((e) => console.error(`Could not load ${url}: ${e.message.split('\n')[0]}`));

  return { browser, context, page, devtoolsUrl, windows, historyUrl: history.url, listUrl: tools && tools.listUrl };
}

module.exports = { launch };
