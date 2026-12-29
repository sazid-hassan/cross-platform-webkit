#!/usr/bin/env node
const { parseArgs } = require('util');
const { spawnSync } = require('child_process');
const { update } = require('./update');

// Update before loading anything else, then restart so the new code is what runs.
const skip = process.argv.includes('--no-update') || process.env.WEBKIT_ENGINE_NO_UPDATE;
if (!skip && update()) {
  const { status } = spawnSync(process.execPath, [__filename, ...process.argv.slice(2)],
    { stdio: 'inherit', env: { ...process.env, WEBKIT_ENGINE_NO_UPDATE: '1' } });
  process.exit(status ?? 1);
}

const { devices } = require('playwright');
const { launch } = require('./browser');

const HELP = `Usage: webkit-engine [url] [options]

  -d, --device <name>   Emulate a device, e.g. "iPhone 15", "iPad Mini"
      --iphone          Shortcut for --device "iPhone 15"
      --list-devices    Show device names
      --devtools        Open DevTools at startup
      --no-devtools     Turn DevTools off completely
      --no-apple-pay    Do not fake Apple Pay availability
      --no-toolbar      Hide the floating toolbar
      --no-update       Do not check git for a newer version
  -h, --help            Show this help

Open DevTools: right-click > Inspect Element, or ${process.platform === 'darwin' ? 'Cmd+Option+I' : 'F12 / Ctrl+Shift+I'}`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    options: {
      device: { type: 'string', short: 'd' },
      iphone: { type: 'boolean' },
      'list-devices': { type: 'boolean' },
      devtools: { type: 'boolean' },
      'apple-pay': { type: 'boolean', default: true },
      toolbar: { type: 'boolean', default: true },
      update: { type: 'boolean', default: true },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return console.log(HELP);
  if (values['list-devices']) return console.log(Object.keys(devices).join('\n'));

  let url = positionals[0];
  if (url && !/^[a-z]+:\/\/|^(about|data):/i.test(url)) {
    url = (/^(localhost|127\.0\.0\.1)([:/]|$)/.test(url) ? 'http://' : 'https://') + url;
  }

  const session = await launch({
    url,
    device: values.device || (values.iphone ? 'iPhone 15' : undefined),
    devtools: values.devtools !== false,
    applePay: values['apple-pay'],
    toolbar: values.toolbar,
  });

  if (session.devtoolsUrl) {
    console.log(`DevTools: right-click > Inspect Element, or ${
      process.platform === 'darwin' ? 'Cmd+Option+I' : 'F12 / Ctrl+Shift+I'}`);
    if (values.devtools) await session.windows.open(session.devtoolsUrl);
  }
  if (values['apple-pay']) console.log('Apple Pay is stubbed (visual only). Disable with --no-apple-pay.');

  const quit = async () => {
    await Promise.allSettled([session.browser.close(), session.windows?.close()]);
    process.exit(0);
  };
  session.browser.on('disconnected', quit);
  // Closing the last WebKit window ends the run.
  const watch = (page) => page.on('close', () => !session.context.pages().length && quit());
  session.context.pages().forEach(watch);
  session.context.on('page', watch);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
