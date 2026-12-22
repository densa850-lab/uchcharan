// Local test server for the hosted mode. Accepts one fake key: test_key
//   node examples/dev-http.js        -> http://localhost:8787/mcp
import { createServer } from 'node:http';
import { createHttpHandler } from '../http.js';

const handler = createHttpHandler({
  validateKey: (key) => (key === 'test_key' ? { ok: true, plan: 'dev' } : { ok: false }),
  recordUsage: (key, u) => console.log('usage', key, u),
});

const port = Number(process.env.PORT) || 8787;
createServer((req, res) => {
  if (!req.url.startsWith('/mcp')) {
    res.writeHead(404).end();
    return;
  }
  handler(req, res);
}).listen(port, () => console.log(`uchcharan MCP (HTTP) on http://localhost:${port}/mcp  key: test_key`));
