// Drives the MCP server over stdio, as an assistant would.
const assert = require('assert');
const http = require('http');
const path = require('path');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');

(async () => {
  const site = http.createServer((req, res) => {
    if (req.url !== '/') { res.statusCode = 404; return res.end(); }
    res.setHeader('content-type', 'text/html');
    res.end(`<meta name="viewport" content="width=device-width"><title>Shop</title>
      <style>#b{display:flex;width:200px}.tall{height:12000px}</style>
      <input id="q"><button id="b" onclick="document.title='Added ' + q.value">Add</button>
      <img src="/missing.png"><div class="tall"></div>
      <script>console.log('hello'); setTimeout(() => { throw new Error('boom') });</script>`);
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${site.address().port}/`;
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StdioClientTransport(
    { command: process.execPath, args: [path.join(__dirname, '../src/mcp.js')] }));
  const call = (name, args = {}) => client.callTool({ name, arguments: args });
  const said = async (name, args) => (await call(name, args)).content[0].text;

  try {
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    assert.deepStrictEqual(names, ['click', 'console', 'inspect', 'network', 'open', 'screenshot', 'type']);
    assert.strictEqual((await call('screenshot')).isError, true, 'needs a page first');
    assert.strictEqual((await call('open', { url: 'file:///etc/hosts' })).isError, true, 'web only');

    assert.match(await said('open', { url }), /Title: Shop[\s\S]*Failed requests: 1/);
    assert.match(await said('console', { errorsOnly: true }), /Error: boom/);
    assert.match(await said('console'), /\[log\] hello/);
    assert.match(await said('network'), /404 GET .*missing\.png/);
    console.log('ok  open, console and network');

    await call('type', { selector: '#q', text: 'tee' });
    assert.match(await said('click', { selector: '#b' }), /Title: Added tee/);
    assert.match(await said('inspect', { selector: '#b' }), /"display": "flex"[\s\S]*"width": "200px"/);
    console.log('ok  type, click and inspect');

    for (const args of [{}, { fullPage: true }, { selector: '#b' }]) {
      const [image] = (await call('screenshot', args)).content;
      assert.strictEqual(image.type, 'image', JSON.stringify(args));
      assert.ok(image.data.length > 500);
    }
    assert.match(await said('open', { url, device: 'iPhone 15' }), /Device: iPhone 15/);
    assert.match(await said('inspect', { selector: 'body' }), /"width": 3\d\d/);
    console.log('ok  screenshots and device emulation');
  } finally {
    await client.close();
    site.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
