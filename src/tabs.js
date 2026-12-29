// Tab commands behind the toolbar, menu and shortcuts. Each tab is a Playwright
// page: a native tab on macOS, a separate window on Windows and Linux.
const { randomUUID } = require('crypto');

async function installTabs(context, { newTabUrl }) {
  // Tested sites must not read the titles and URLs of other tabs, so every call
  // needs a token that only our injected script holds.
  const token = randomUUID();
  const ids = new WeakMap();
  const id = (page) => ids.get(page) || ids.set(page, randomUUID()).get(page);

  async function open(url) {
    const page = await context.newPage();
    await page.goto(url || newTabUrl).catch((e) => console.error(e.message.split('\n')[0]));
    await page.bringToFront();
  }

  const step = (from, by) => {
    const pages = context.pages();
    return pages[(pages.indexOf(from) + by + pages.length) % pages.length].bringToFront();
  };

  const commands = {
    list: (current) => Promise.all(context.pages().map(async (page) => ({
      id: id(page),
      title: await page.title().catch(() => '') || page.url(),
      current: page === current,
    }))),
    new: (current, url) => open(/^https?:/.test(url || '') ? url : undefined),
    switch: (current, target) => context.pages().find((p) => id(p) === target)?.bringToFront(),
    close: (current, target) => (target ? context.pages().find((p) => id(p) === target) : current)?.close(),
    next: (current) => step(current, 1),
    previous: (current) => step(current, -1),
  };

  await context.exposeBinding('__wkTabs', ({ page }, key, command, argument) => {
    if (key !== token || !Object.hasOwn(commands, command)) return null;
    return commands[command](page, argument);
  });
  return { token };
}

module.exports = { installTabs };
