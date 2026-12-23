# webkit-engine

A portable WebKit browser with Chrome DevTools, for checking sites (Shopify stores
and others) against Safari's rendering engine on Windows, Linux or macOS.

## Setup

Needs Node 22+ and, for the DevTools window, Chrome or Edge.

    npm install          # also downloads WebKit

On Linux, install the system libraries once: `npx playwright install-deps webkit`.

## Use

    npm start                                     # blank window
    npm start -- your-store.myshopify.com         # open a site
    npm start -- your-store.com --iphone          # emulate an iPhone 15
    npm start -- your-store.com -d "iPad Mini"    # any Playwright device
    npm start -- --help

Note the `--` before the arguments. Run `npm link` once to get a global
`webkit-engine your-store.com` command.

Only the browser opens. To open DevTools (Elements, Console, Sources, Network,
Application):

| | macOS | Windows / Linux |
|---|---|---|
| Shortcut | `Cmd+Option+I` | `F12` or `Ctrl+Shift+I` |
| Inspect an element | right-click > Inspect Element | right-click > Inspect Element |

The shortcut works while the page has focus, not the address bar. Shift+right-click
shows WebKit's own menu. `--devtools` opens DevTools at startup and `--no-devtools`
turns it off.

On macOS the app runs as "WebKit QA" with its own Dock icon (a private copy of
WebKit is made in `.webkit/`). Windows and Linux show the stock WebKit icon.

## What it can and cannot tell you

It is good for catching WebKit CSS and JavaScript differences. It is **not**
Safari, so confirm important fixes on a real Mac or iPhone.

- **Apple Pay** is faked so buttons and layout show up. No payment sheet or
  payment works, and a button drawn here may not match Apple's. Use
  `--no-apple-pay` to see the unfaked behavior.
- **Device emulation** sets screen size, touch and user agent. It does not
  reproduce iOS toolbars, the on-screen keyboard, fonts or video codecs.
- **DevTools** runs through a script injected into the page: no breakpoints,
  Network shows fetch/XHR only, and iframes (such as payment fields) cannot be
  inspected.

## Test

    npm test
