// Shopify tools for the toolbar. Everything uses what the storefront already
// exposes, with the visitor's own session: no API keys or admin access.
// Returns a function giving the menu entries, as [label, run], for this page.
((helpers) => {
  const { css, panel } = helpers;
  const root = () => window.Shopify?.routes?.root || '/'; // carries the locale, e.g. /en-gb/
  const meta = () => window.ShopifyAnalytics?.meta || {};
  const handle = (kind) => location.pathname.match(new RegExp(`/${kind}/([^/?#.]+)`))?.[1];

  let box;
  const close = () => { if (box) box.remove(); box = null; };

  function control(label, run) {
    const element = document.createElement('button');
    element.textContent = label;
    css(element, {
      font: 'inherit', padding: '4px 11px', cursor: 'pointer', color: '#eef0ff', borderRadius: '7px',
      background: 'rgba(255,255,255,.1)', border: '1px solid rgba(255,255,255,.14)',
    });
    element.onclick = run;
    return element;
  }

  // Panel text is a list of lines, each a list of [text, style] parts.
  const STYLES = {
    key: { color: '#9cdcfe' }, string: { color: '#ce9178' }, number: { color: '#b5cea8' },
    literal: { color: '#569cd6' }, muted: { color: '#8b8b8b' }, good: { color: '#6cc070' },
    bad: { color: '#f48771' }, heading: { color: '#fff', fontWeight: '700' },
    name: { color: '#4ec9b0' }, tag: { color: '#dcdcaa' },
  };
  const LIMIT = 4000; // lines styled; the rest of a huge file is shown plain
  const isLink = (text) => /^"?(https?:)?\/\/[^\s"]+"?$/.test(text);
  const plain = (text) => String(text).split('\n').map((line) => [[line]]);

  function part([text, style]) {
    const span = document.createElement('span');
    span.textContent = text;
    css(span, STYLES[style] || {});
    if (isLink(text)) {
      css(span, { textDecoration: 'underline', cursor: 'pointer' });
      span.onclick = () => window.open(text.replace(/^"|"$/g, ''), '_blank');
    }
    return span;
  }

  // One block per line, so wrapped text stays indented under where it began.
  function row(parts, last) {
    const line = document.createElement('div');
    const indent = parts.map(([text]) => text).join('').match(/^ */)[0].length + 2;
    css(line, { paddingLeft: `${indent}ch`, textIndent: `-${indent}ch`, minHeight: '1.5em' });
    line.append(...parts.map(part));
    if (!last) line.append('\n'); // keeps the panel's text the same as the copied text
    return line;
  }

  // Colours one line of JSON.stringify output.
  const colour = (line) => (line.match(/"(?:\\.|[^"\\])*"(\s*:)?|-?\d+(\.\d+)?([eE][+-]?\d+)?|true|false|null|\s+|./g) || [])
    .map((token) => {
      if (token.startsWith('"')) return [token, token.endsWith(':') ? 'key' : 'string'];
      if (/^-?\d/.test(token)) return [token, 'number'];
      if (/^(true|false|null)$/.test(token)) return [token, 'literal'];
      return [token];
    });

  // A panel over the page with coloured text and a few buttons.
  function show(title, lines, buttons = []) {
    close();
    box = document.createElement('webkit-qa-panel');
    css(box, { all: 'initial', position: 'fixed', zIndex: '2147483647', right: '12px', top: '12px' });
    const frame = document.createElement('div');
    css(frame, {
      ...panel, width: 'min(560px, calc(100vw - 24px))', maxHeight: 'calc(100vh - 90px)',
      display: 'flex', flexDirection: 'column', userSelect: 'text', webkitUserSelect: 'text',
    });
    const header = document.createElement('div');
    css(header, { display: 'flex', gap: '6px', alignItems: 'center', padding: '8px 10px' });
    const name = document.createElement('strong');
    name.textContent = title;
    css(name, { flex: '1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
    const content = document.createElement('pre');
    const text = lines.map((parts) => parts.map(([value]) => value).join('')).join('\n');
    content.append(...lines.slice(0, LIMIT).map((parts, i) => row(parts, i === lines.length - 1)));
    if (lines.length > LIMIT) content.append(text.split('\n').slice(LIMIT).join('\n'));
    css(content, {
      margin: '0', padding: '10px', overflow: 'auto', background: '#1e1e1e', color: '#d4d4d4',
      whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', borderRadius: '0 0 7px 7px',
      font: '12px/1.5 ui-monospace, Menlo, Consolas, monospace',
    });
    const copy = control('Copy', () => navigator.clipboard?.writeText(text)
      .then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Select and copy'; }));
    header.append(name, ...buttons, copy, control('Close', close));
    frame.append(header, content);
    box.attachShadow({ mode: 'open' }).append(frame);
    document.documentElement.append(box);
    return header;
  }

  async function json(path) {
    const url = root() + path;
    const open = () => control('Open', () => { location.href = url; });
    show(url, plain('Loading...'));
    try {
      const response = await fetch(url, { headers: { accept: 'application/json' } });
      const body = await response.text();
      let lines;
      try {
        lines = JSON.stringify(JSON.parse(body), null, 2).split('\n').map(colour);
      } catch {
        lines = plain(body.slice(0, 2000)); // not JSON: show as is
      }
      if (!response.ok) lines = [[[`HTTP ${response.status}`, 'bad']], [['']], ...lines];
      show(url, lines, [open()]);
    } catch (error) {
      show(url, [[[String(error), 'bad']]], [open()]);
    }
  }

  function info() {
    const { theme = {}, shop, currency, locale, country } = window.Shopify;
    const page = meta().page || {};
    const rows = {
      Shop: shop,
      'Theme name': theme.name,
      'Theme ID': theme.id,
      'Theme role': theme.role,
      'Theme Store ID': theme.theme_store_id ?? 'none (custom theme)',
      'Page type': page.pageType,
      'Resource ID': page.resourceId,
      Currency: currency?.active,
      Locale: locale,
      Country: country,
    };
    show('Theme and page info', Object.entries(rows).map(([k, v]) =>
      [[k.padEnd(16), 'key'], [String(v ?? '-'), v == null ? 'muted' : 'string']]));
  }

  async function variants(product) {
    const data = await fetch(`${root()}products/${product}.js`).then((r) => r.json()).catch(() => null);
    if (!data) return show('Variants', [[['Could not load the product.', 'bad']]]);
    const field = (label, value, style) => [[`  ${label.padEnd(7)}`, 'muted'], [String(value), style]];
    show(`Variants: ${data.title}`, data.variants.flatMap((v) => [
      [[`${v.title}  `, 'heading'], v.available ? ['in stock', 'good'] : ['SOLD OUT', 'bad']],
      field('id', v.id, 'number'),
      field('sku', v.sku || '-', 'string'),
      field('price', (v.price / 100).toFixed(2), 'number'),
      field('cart', `${location.origin}${root()}cart/${v.id}:1`, 'string'),
      [['']],
    ]));
  }

  // Scripts and styles from these domains, mostly from apps and marketing tools.
  const SERVICES = {
    'klaviyo.com': 'Klaviyo', 'judge.me': 'Judge.me', 'loox.io': 'Loox', 'yotpo.com': 'Yotpo',
    'okendo.io': 'Okendo', 'stamped.io': 'Stamped', 'rechargecdn.com': 'Recharge',
    'rechargepayments.com': 'Recharge', 'rebuyengine.com': 'Rebuy', 'gorgias.chat': 'Gorgias',
    'gorgias.io': 'Gorgias', 'tidio.co': 'Tidio', 'privy.com': 'Privy', 'postscript.io': 'Postscript',
    'attn.tv': 'Attentive', 'intelligems.io': 'Intelligems', 'getelevar.com': 'Elevar',
    'triplewhale.com': 'Triple Whale', 'pagefly.io': 'PageFly', 'gempages.net': 'GemPages',
    'getshogun.com': 'Shogun', 'afterpay.com': 'Afterpay', 'klarna.com': 'Klarna',
    'hotjar.com': 'Hotjar', 'clarity.ms': 'Microsoft Clarity', 'googletagmanager.com': 'Google Tag Manager',
    'connect.facebook.net': 'Meta Pixel', 'analytics.tiktok.com': 'TikTok Pixel',
  };

  // Admin holds the real list of installed apps. This reads the traces apps
  // leave in a storefront page, so back-office apps cannot appear.
  function detectApps() {
    const apps = new Map(); // handle -> where it was seen
    const add = (handle, where) => apps.set(handle, (apps.get(handle) || new Set()).add(where));

    // Shopify marks each app block and embed with a comment.
    const comments = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_COMMENT);
    while (comments.nextNode()) {
      const match = comments.currentNode.data.match(/BEGIN app block: shopify:\/\/apps\/([^/]+)\/blocks\/([^/]+)/);
      if (match) add(match[1], `block: ${match[2]}`);
    }

    const urls = [
      ...[...document.querySelectorAll('script[src], link[href]')].map((e) => e.src || e.href),
      ...performance.getEntriesByType('resource').map((e) => e.name),
    ];
    // App scripts registered through the Admin API are listed in an inline loader.
    for (const script of document.querySelectorAll('script:not([src])')) {
      const list = script.textContent.includes('asyncLoad') && script.textContent.match(/urls\s*=\s*(\[.*?\]);/s);
      if (!list) continue;
      try { urls.push(...JSON.parse(list[1])); } catch { /* unexpected format */ }
    }

    const services = new Set();
    const unknown = new Set();
    for (const address of urls) {
      let url;
      try { url = new URL(address, location.href); } catch { continue; }
      const extension = url.pathname.match(/\/extensions\/[0-9a-f-]{36}\/([^/]+)\//);
      if (extension) {
        add(extension[1].replace(/-\d+$/, ''), 'extension files');
        continue;
      }
      const domain = Object.keys(SERVICES).find((d) => url.hostname === d || url.hostname.endsWith(`.${d}`));
      if (domain) services.add(SERVICES[domain]);
      // Shopify tags app-registered script URLs with ?shop=
      else if (url.searchParams.has('shop') && url.hostname !== location.hostname) unknown.add(url.hostname);
    }
    return { apps, services, unknown };
  }

  function installedApps() {
    const { apps, services, unknown } = detectApps();
    const section = (title, rows) => [
      [[title, 'heading'], [` (${rows.length})`, 'muted']],
      ...(rows.length ? rows.sort((a, b) => a[0][0].localeCompare(b[0][0])) : [[['  none found', 'muted']]]),
      [['']],
    ];
    const lines = [
      ...section('Shopify apps', [...apps].map(([name, where]) =>
        [[`  ${name}`, 'name'], [`  [${[...where].join(', ')}]`, 'tag']])),
      ...section('Known tools and services', [...services].map((name) => [[`  ${name}`, 'name']])),
      ...section('Other app scripts', [...unknown].map((host) => [[`  ${host}`, 'string']])),
      [['Detected from this page only. Apps without storefront code are not listed, '
        + 'and removed apps can show up if they left code in the theme.', 'muted']],
    ];
    const store = window.Shopify.shop?.replace('.myshopify.com', '');
    show('Detected apps', lines, [control('Full list in admin',
      () => window.open(`https://admin.shopify.com/store/${store}/settings/apps`, '_blank'))]);
  }

  function previewForm() {
    const header = show('Preview a theme', plain('Enter a theme ID from Shopify admin > Online Store > Themes.\n'
      + 'The store only shows unpublished themes if you use its preview link or are logged in.'));
    const input = document.createElement('input');
    input.placeholder = 'Theme ID';
    css(input, {
      font: 'inherit', width: '120px', padding: '4px 8px', color: '#eef0ff', borderRadius: '7px',
      background: '#12131f', border: '1px solid rgba(255,255,255,.2)',
    });
    const go = () => {
      const id = input.value.trim();
      if (!/^\d+$/.test(id)) return input.focus();
      const url = new URL(location.href);
      url.searchParams.set('preview_theme_id', id);
      location.href = url.href;
    };
    input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') go(); };
    header.firstChild.after(input, control('Preview', go));
    input.focus();
  }

  const reloadWith = (key, value) => {
    const url = new URL(location.href);
    url.searchParams.set(key, value);
    location.href = url.href;
  };

  function admin() {
    const store = window.Shopify.shop?.replace('.myshopify.com', '');
    const { pageType, resourceId } = meta().page || {};
    const section = { product: 'products', collection: 'collections', page: 'pages' }[pageType];
    const path = section && resourceId ? `${section}/${resourceId}` : '';
    window.open(`https://admin.shopify.com/store/${store}/${path}`, '_blank');
  }

  return function entries() {
    if (!window.Shopify) return [['Not a Shopify storefront', () => {}]];
    const product = handle('products');
    const collection = handle('collections');
    const other = location.pathname.match(/\/(pages\/[^/?#.]+|blogs\/[^/?#.]+\/[^/?#.]+)/)?.[1];
    const list = [];
    if (product) {
      list.push(['Product JSON', () => json(`products/${product}.js`)],
        ['Variant IDs and cart links', () => variants(product)]);
    } else if (collection) {
      list.push(['Collection products JSON', () => json(`collections/${collection}/products.json`)]);
    } else if (other) {
      list.push(['Page JSON', () => json(`${other}.json`)]);
    } else {
      list.push(['All products JSON', () => json('products.json')]);
    }
    list.push(
      ['Cart JSON', () => json('cart.js')],
      ['Empty cart', () => fetch(`${root()}cart/clear.js`, { method: 'POST' }).then(() => location.reload())],
      ['Theme and page info', info],
      ['Detected apps', installedApps],
      ['Preview theme by ID', previewForm],
      ['Exit theme preview', () => reloadWith('preview_theme_id', '')],
      ['Hide preview bar', () => reloadWith('pb', '0')],
      ['Open in Shopify admin', admin],
    );
    return list;
  };
})
