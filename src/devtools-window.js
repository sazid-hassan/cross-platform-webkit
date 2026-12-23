const { chromium } = require('playwright');

// DevTools windows. The UI needs a Chromium browser, so use an installed one.
function devtoolsWindows({ headless = false } = {}) {
  let starting = null;
  const pages = new Map(); // DevTools url -> window

  async function start() {
    for (const channel of ['chrome', 'msedge', 'chromium']) {
      try {
        return await chromium.launch({ channel, headless });
      } catch { /* not installed, try the next one */ }
    }
    return null;
  }

  const closed = new Set();
  const isOpen = (url) => pages.has(url) && !closed.has(url);

  async function open(url) {
    let window = pages.get(url);
    if (isOpen(url)) return (await window).bringToFront();
    closed.delete(url);

    starting ||= start();
    const browser = await starting;
    if (!browser) {
      starting = null;
      return console.log(`No Chrome or Edge found. Open this in a Chromium browser:\n${url}`);
    }
    window = browser.newPage({ viewport: null }).then(async (page) => {
      page.on('close', () => closed.add(url));
      await page.goto(url);
      return page;
    });
    pages.set(url, window);
    await window;
  }

  const close = async () => { const browser = await starting; await browser?.close(); };
  return { open, isOpen, close, pages };
}

module.exports = { devtoolsWindows };
