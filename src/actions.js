// Browser actions behind the shortcuts and right-click menu that a page script
// cannot do by itself.
const fs = require('fs');
const os = require('os');
const path = require('path');

async function screenshot(page, fullPage, folder) {
  fs.mkdirSync(folder, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(folder, `webkit-${stamp}.png`);
  // Keep the toolbar out of the picture.
  const toolbar = (visibility) => page.evaluate((v) => {
    const bar = document.querySelector('webkit-qa-toolbar');
    if (bar) bar.style.visibility = v;
  }, visibility).catch(() => {});
  await toolbar('hidden');
  await page.screenshot({ path: file, fullPage }).finally(() => toolbar('visible'));
  console.log(`Screenshot: ${file}`);
}

async function installActions(context, { historyUrl, folder = path.join(os.homedir(), 'Downloads') } = {}) {
  let cacheOff = false;

  const clearStorage = (page) => page.evaluate(async () => {
    localStorage.clear();
    sessionStorage.clear();
    for (const db of await indexedDB.databases?.() ?? []) indexedDB.deleteDatabase(db.name);
  });
  // WebKit offers no "empty the HTTP cache" call. Request interception bypasses
  // the cache, so turn it on and leave it on: nothing stale is served again.
  const dropCache = async (page) => {
    if (!cacheOff) {
      cacheOff = true;
      await context.route('**/*', (route) => route.continue());
      console.log('Cache cleared. HTTP caching stays off until you restart.');
    }
    await page.evaluate(async () => {
      for (const key of await window.caches?.keys() ?? []) await caches.delete(key);
      for (const worker of await navigator.serviceWorker?.getRegistrations() ?? []) await worker.unregister();
    });
  };

  const actions = {
    history: (page) => page.goto(historyUrl),
    clearCookies: async (page) => {
      await context.clearCookies();
      await page.reload();
    },
    clearCache: async (page) => {
      await dropCache(page);
      await page.reload();
    },
    screenshot: (page) => screenshot(page, false, folder),
    fullScreenshot: (page) => screenshot(page, true, folder),
    // Fresh-visitor test: empty cart, no consent choice, no A/B assignment.
    clearData: async (page) => {
      await context.clearCookies();
      await clearStorage(page);
      await dropCache(page);
      await page.reload();
    },
  };
  await context.exposeBinding('__wkAction', ({ page }, name) => {
    if (!Object.hasOwn(actions, name)) return;
    return actions[name](page).catch((e) => console.error(`${name} failed: ${e.message.split('\n')[0]}`));
  });
}

module.exports = { installActions };
