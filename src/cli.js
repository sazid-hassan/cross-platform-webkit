#!/usr/bin/env node
const { parseArgs } = require('util');
const { devices } = require('playwright');
const { launch, openDevtools } = require('./browser');

const HELP = `Usage: webkit-engine [url] [options]

  -d, --device <name>   Emulate a device, e.g. "iPhone 15", "iPad Mini"
      --iphone          Shortcut for --device "iPhone 15"
      --list-devices    Show device names
      --no-devtools     Do not start DevTools
      --no-apple-pay    Do not fake Apple Pay availability
  -h, --help            Show this help`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    options: {
      device: { type: 'string', short: 'd' },
      iphone: { type: 'boolean' },
      'list-devices': { type: 'boolean' },
      devtools: { type: 'boolean', default: true },
      'apple-pay': { type: 'boolean', default: true },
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
    devtools: values.devtools,
    applePay: values['apple-pay'],
  });

  let devtoolsBrowser;
  if (session.devtoolsUrl) {
    console.log(`DevTools:  ${session.devtoolsUrl}\nAll tabs:  ${session.listUrl}`);
    devtoolsBrowser = await openDevtools(session.devtoolsUrl);
    if (!devtoolsBrowser) console.log('No Chrome or Edge found: open the DevTools link in a Chromium browser.');
  }
  if (values['apple-pay']) console.log('Apple Pay is stubbed (visual only). Disable with --no-apple-pay.');

  const quit = async () => {
    await Promise.allSettled([session.browser.close(), devtoolsBrowser?.close()]);
    process.exit(0);
  };
  session.browser.on('disconnected', quit);
  // Closing the last WebKit window ends the run.
  const watch = (page) => page.on('close', () => !session.context.pages().length && quit());
  session.context.pages().forEach(watch);
  session.context.on('page', watch);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
