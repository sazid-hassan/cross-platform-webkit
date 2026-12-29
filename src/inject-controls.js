// The usual browser controls: keyboard shortcuts and right-click menu.
(({ mac, devtools, toolbar, token }, shopifyTools) => {
  if (window !== window.top) return;
  const binding = window.__wkTabs; // captured before any site script can replace it
  const tab = (command, argument) => binding(token, command, argument);
  const inspect = (point) => window.__wkInspect && window.__wkInspect(point);
  const action = (name) => window.__wkAction && window.__wkAction(name);

  // Shortcuts, as [matches, run].
  const command = (e) => (mac ? e.metaKey : e.ctrlKey);
  const shortcuts = [
    [(e) => command(e) && !e.shiftKey && !e.altKey && e.code === 'KeyT', () => tab('new')],
    [(e) => command(e) && !e.shiftKey && !e.altKey && e.code === 'KeyW', () => tab('close')],
    [(e) => e.ctrlKey && e.code === 'Tab', (e) => tab(e.shiftKey ? 'previous' : 'next')],
    [(e) => e.code === 'F5' || (command(e) && !e.shiftKey && !e.altKey && e.code === 'KeyR'),
      () => location.reload()],
    [(e) => (mac ? e.metaKey && e.code === 'BracketLeft' : e.altKey && e.code === 'ArrowLeft'),
      () => history.back()],
    [(e) => (mac ? e.metaKey && e.code === 'BracketRight' : e.altKey && e.code === 'ArrowRight'),
      () => history.forward()],
    [(e) => (mac ? e.metaKey && e.code === 'KeyY' : e.ctrlKey && e.code === 'KeyH'),
      () => action('history')],
    [(e) => command(e) && e.shiftKey && e.code === 'KeyS',
      (e) => action(e.altKey ? 'fullScreenshot' : 'screenshot')],
    [(e) => command(e) && e.shiftKey && (e.code === 'Backspace' || e.code === 'Delete'),
      () => action('clearData')],
  ];
  addEventListener('keydown', (e) => {
    const shortcut = e.isTrusted && shortcuts.find(([matches]) => matches(e));
    if (!shortcut) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    shortcut[1](e);
  }, true);

  addEventListener('keydown', (e) => {
    const letter = e.code === 'KeyI' || e.code === 'KeyC' || e.code === 'KeyJ';
    const hit = mac
      ? e.metaKey && e.altKey && letter
      : e.code === 'F12' || (e.ctrlKey && e.shiftKey && letter);
    if (!devtools || !hit || !e.isTrusted) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    inspect(null);
  }, true);

  // Styles are set through the CSSOM so a strict CSP cannot strip them.
  const css = (element, styles) => Object.assign(element.style, styles);
  let menu;
  const close = () => { if (menu) menu.remove(); menu = null; };

  function item(label, action) {
    const row = document.createElement('div');
    row.textContent = label;
    css(row, { padding: '4px 14px', borderRadius: '4px', cursor: 'default', whiteSpace: 'nowrap' });
    row.onmouseenter = () => css(row, { background: '#2f6fed', color: '#fff' });
    row.onmouseleave = () => css(row, { background: 'transparent', color: '#111' });
    row.onclick = () => { close(); action(); };
    return row;
  }

  function separator() {
    const line = document.createElement('div');
    css(line, { height: '1px', margin: '4px 8px', background: '#d4d4d4' });
    return line;
  }

  // Bubble phase: a site with its own context menu keeps it. Shift+right-click
  // gives WebKit's native menu.
  addEventListener('contextmenu', (e) => {
    close();
    if (e.defaultPrevented || e.shiftKey || !e.isTrusted) return;
    e.preventDefault();
    const point = { x: e.clientX, y: e.clientY };
    menu = document.createElement('webkit-qa-menu');
    css(menu, { all: 'initial', position: 'fixed', zIndex: '2147483647', left: '0', top: '0' });
    const box = document.createElement('div');
    css(box, {
      position: 'fixed', padding: '5px', background: '#f6f6f6', color: '#111',
      border: '1px solid #c8c8c8', borderRadius: '8px', boxShadow: '0 6px 24px rgba(0,0,0,.25)',
      font: '13px -apple-system, "Segoe UI", sans-serif', userSelect: 'none', webkitUserSelect: 'none',
    });
    const link = e.composedPath().find((n) => n.tagName === 'A' && /^https?:/.test(n.href));
    if (link) box.append(item('Open Link in New Tab', () => tab('new', link.href)), separator());
    box.append(
      item('Back', () => history.back()),
      item('Forward', () => history.forward()),
      item('Reload', () => location.reload()),
      separator(),
      item('Screenshot', () => action('screenshot')),
      item('Full Page Screenshot', () => action('fullScreenshot')),
      item('Clear Site Data and Reload', () => action('clearData')),
    );
    if (devtools) box.append(separator(), item('Inspect Element', () => inspect(point)));
    menu.attachShadow({ mode: 'closed' }).append(box);
    document.documentElement.append(menu);
    const { width, height } = box.getBoundingClientRect();
    css(box, {
      left: `${Math.max(0, Math.min(point.x, innerWidth - width))}px`,
      top: `${Math.max(0, Math.min(point.y, innerHeight - height))}px`,
    });
  });

  // Floating toolbar, bottom left. The trash icon opens the clear menu on hover.
  const ICONS = {
    Back: 'M15 5l-7 7 7 7',
    Forward: 'M9 5l7 7-7 7',
    Reload: 'M19 12a7 7 0 1 1-2.1-5M17 3v4h-4',
    History: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
    Clear: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
    Hide: 'M6 6l12 12M18 6L6 18',
    Shopify: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
    Tabs: 'M4 8h12v12H4zM8 8V4h12v12h-4',
  };
  const panel = {
    background: '#f6f6f6', color: '#111', border: '1px solid #c8c8c8', borderRadius: '8px',
    boxShadow: '0 4px 16px rgba(0,0,0,.25)', font: '13px -apple-system, "Segoe UI", sans-serif',
    userSelect: 'none', webkitUserSelect: 'none',
  };

  function button(name, run) {
    const element = document.createElement('div');
    element.title = name;
    css(element, { padding: '6px', borderRadius: '6px', cursor: 'pointer', lineHeight: '0' });
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    for (const [key, value] of Object.entries({
      viewBox: '0 0 24 24', width: '18', height: '18', fill: 'none', stroke: 'currentColor',
      'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    })) svg.setAttribute(key, value);
    const line = document.createElementNS(ns, 'path');
    line.setAttribute('d', ICONS[name]);
    svg.append(line);
    element.append(svg);
    element.onmouseenter = () => css(element, { background: '#e2e2e2' });
    element.onmouseleave = () => css(element, { background: 'transparent' });
    if (run) element.onclick = run;
    return element;
  }

  function buildToolbar() {
    const host = document.createElement('webkit-qa-toolbar');
    css(host, { all: 'initial', position: 'fixed', zIndex: '2147483646', left: '12px', bottom: '12px' });
    const bar = document.createElement('div');
    css(bar, { ...panel, display: 'flex', gap: '2px', padding: '4px' });

    // A button whose menu opens on hover. Entries are read on each opening,
    // because they can depend on the current page.
    const shopify = shopifyTools({ css, panel });
    function flyout(name, entries) {
      const holder = document.createElement('div');
      css(holder, { position: 'relative' });
      // The padding bridges the gap so the menu stays open while the mouse moves to it.
      const drop = document.createElement('div');
      css(drop, { display: 'none', position: 'absolute', left: '0', bottom: '100%', paddingBottom: '8px' });
      const list = document.createElement('div');
      css(list, { ...panel, padding: '5px' });
      drop.append(list);
      let wanted = false;
      const show = async () => {
        if (wanted) return;
        wanted = true;
        const rows = (await entries()).map(([label, run, remove]) => {
          const row = item(label, run);
          if (!remove) return row;
          css(row, { display: 'flex', gap: '12px', justifyContent: 'space-between' });
          const cross = document.createElement('span');
          cross.textContent = '\u00d7';
          cross.title = 'Close tab';
          cross.onclick = (e) => { e.stopPropagation(); hide(); remove(); };
          row.append(cross);
          return row;
        });
        if (!wanted) return; // the mouse left while the list was loading
        list.replaceChildren(...rows);
        css(drop, { display: 'block' });
      };
      const hide = () => { wanted = false; css(drop, { display: 'none' }); };
      holder.onmouseenter = show;
      holder.onmouseleave = hide;
      list.addEventListener('click', hide);
      holder.append(drop, button(name, show));
      return holder;
    }

    const trash = flyout('Clear', () => [
      ['Clear cookies', () => action('clearCookies')],
      ['Clear cache', () => action('clearCache')],
      ['Clear all site data', () => action('clearData')],
    ]);

    const short = (text) => (text.length > 42 ? `${text.slice(0, 41)}\u2026` : text);
    const tabList = flyout('Tabs', async () => [
      ...(await tab('list')).map((t) => [
        `${t.current ? '\u25cf' : '\u2003'} ${short(t.title)}`,
        () => tab('switch', t.id),
        () => tab('close', t.id),
      ]),
      ['+ New tab', () => tab('new')],
    ]);

    bar.append(
      button('Back', () => history.back()),
      button('Forward', () => history.forward()),
      button('Reload', () => location.reload()),
      button('History', () => action('history')),
      trash,
      flyout('Shopify', shopify),
      tabList,
      button('Hide', () => host.remove()),
    );
    // Keep toolbar clicks away from the site's "clicked outside" handlers.
    for (const type of ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart']) {
      host.addEventListener(type, (e) => e.stopPropagation());
    }
    host.attachShadow({ mode: 'closed' }).append(bar);
    document.documentElement.append(host);
    clearPreviewBar(host);
  }

  // Shopify's draft-theme preview bar covers the bottom of the page at the highest
  // z-index, so sit above it. It loads late and can be closed, hence the polling.
  const PREVIEW_BARS = '#preview-bar-iframe, #PBarNextFrameWrapper, #PBarNextFrame';
  function clearPreviewBar(host) {
    const place = () => {
      let height = 0;
      for (const bar of document.querySelectorAll(PREVIEW_BARS)) {
        const box = bar.getBoundingClientRect();
        const atBottom = box.height > 0 && box.bottom >= innerHeight - 2 && box.height < innerHeight / 2;
        if (atBottom && getComputedStyle(bar).visibility !== 'hidden') {
          height = Math.max(height, innerHeight - box.top);
        }
      }
      const bottom = `${height + 12}px`;
      if (host.style.bottom !== bottom) css(host, { bottom });
    };
    place();
    const timer = setInterval(() => (host.isConnected ? place() : clearInterval(timer)), 500);
  }
  if (toolbar) addEventListener('DOMContentLoaded', buildToolbar, { once: true });

  addEventListener('mousedown', (e) => e.target !== menu && close(), true);
  addEventListener('keydown', (e) => e.key === 'Escape' && close(), true);
  addEventListener('scroll', close, true);
  addEventListener('blur', close);
})
