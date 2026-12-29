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

A small toolbar sits at the bottom left of each page: back, forward, reload,
history, a trash icon, a Shopify menu and tabs. Hover the trash icon to clear cookies, clear the cache,
or clear all site data. The `x` hides the toolbar until the next page load;
`--no-toolbar` turns it off.

### Tabs

macOS shows native tabs in one window. Windows and Linux open each tab as its own
window. Everywhere, the toolbar's Tabs button lists open tabs to switch or close,
and right-clicking a link offers **Open Link in New Tab**. A new tab has an
address box and your recent history.

| | macOS | Windows / Linux |
|---|---|---|
| New tab / close tab | `Cmd+T` / `Cmd+W` | `Ctrl+T` / `Ctrl+W` |
| Next / previous tab | `Ctrl+Tab` / `Ctrl+Shift+Tab` | same |

Each tab has its own DevTools window.

### Shopify menu

Hover the bag icon on a storefront:

- **JSON** of the current product, collection or page, formatted, with Copy and Open
- **Variant IDs** with stock, SKU, price and an add-to-cart link (product pages)
- **Cart JSON** and **Empty cart**
- **Theme and page info:** shop, theme name, ID and role, page type, resource ID,
  currency, locale
- **Detected apps:** app blocks, embeds and scripts found on the current page.
  It is not the full installed list, which only Shopify admin has
- **Preview theme by ID**, **Exit theme preview**, **Hide preview bar**
- **Open in Shopify admin** (needs your own admin login)

It only uses what the storefront exposes to any visitor. Empty cart affects the
cart in this browser only. Headless (Hydrogen) storefronts are not detected.

History is kept across runs in `~/.webkit-engine/history.json` (last 500 pages),
with search and a clear button. Open it from the toolbar, or with `Cmd+Y` (macOS)
or `Ctrl+H`.

"Clear cache" also keeps HTTP caching off until you restart, because WebKit gives
no way to empty the cache itself.

Only the browser opens. To open DevTools (Elements, Console, Sources, Network,
Application):

| | macOS | Windows / Linux |
|---|---|---|
| Shortcut | `Cmd+Option+I` | `F12` or `Ctrl+Shift+I` |
| Inspect an element | right-click > Inspect Element | right-click > Inspect Element |
| Reload | `Cmd+R` | `F5` or `Ctrl+R` |
| Back / forward | `Cmd+[` / `Cmd+]` | `Alt+Left` / `Alt+Right` |
| Screenshot (to Downloads) | `Cmd+Shift+S` | `Ctrl+Shift+S` |
| Full page screenshot | `Cmd+Option+Shift+S` | `Ctrl+Alt+Shift+S` |
| Clear all site data, reload | `Cmd+Shift+Delete` | `Ctrl+Shift+Delete` |

Screenshots and clearing are in the right-click menu too. Clearing is the quick
way to test as a first-time visitor (empty cart, consent banner, A/B assignment).
It clears every cookie in this browser and the current site's storage.

In DevTools:

- **Network** lists every request with headers, status and response body. It
  keeps entries across page loads until you press its clear button.
- **Offline:** Network tab > throttling > Offline. Speed limits have no effect.
- **Dark mode / reduced motion:** menu > More tools > Rendering.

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
- **DevTools** runs through a script injected into the page: no breakpoints, and
  iframes (such as payment fields) cannot be inspected.

## Test

    npm test
