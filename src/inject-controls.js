// The usual ways into DevTools: keyboard shortcut and right-click menu.
(({ mac }) => {
  if (window !== window.top) return;
  const inspect = (point) => window.__wkInspect && window.__wkInspect(point);

  addEventListener('keydown', (e) => {
    const letter = e.code === 'KeyI' || e.code === 'KeyC' || e.code === 'KeyJ';
    const hit = mac
      ? e.metaKey && e.altKey && letter
      : e.code === 'F12' || (e.ctrlKey && e.shiftKey && letter);
    if (!hit || !e.isTrusted) return;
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
    box.append(
      item('Back', () => history.back()),
      item('Forward', () => history.forward()),
      item('Reload', () => location.reload()),
      item('Inspect Element', () => inspect(point)),
    );
    menu.attachShadow({ mode: 'closed' }).append(box);
    document.documentElement.append(menu);
    const { width, height } = box.getBoundingClientRect();
    css(box, {
      left: `${Math.max(0, Math.min(point.x, innerWidth - width))}px`,
      top: `${Math.max(0, Math.min(point.y, innerHeight - height))}px`,
    });
  });

  addEventListener('mousedown', (e) => e.target !== menu && close(), true);
  addEventListener('keydown', (e) => e.key === 'Escape' && close(), true);
  addEventListener('scroll', close, true);
  addEventListener('blur', close);
})
