// uchcharan-mcp/http: the same tools over MCP Streamable HTTP, for a hosted server such as
// https://uchcharan.dev/mcp. Stateless: each POST carries one JSON-RPC message (or a batch) and
// gets a JSON reply. Key checks and usage counting are passed in, so billing code stays private.
//
//   import { createHttpHandler } from 'uchcharan-mcp/http';
//   export default createHttpHandler({ validateKey, recordUsage });
//
// validateKey(key, req) -> { ok: true, plan?: string } | { ok: false, message?: string } (may be async)
// recordUsage(key, { tool, chars, plan }) -> anything                                  (optional, may be async)
import { handleMessage, VERSION } from './server.js';

const SIGNUP_URL = 'https://uchcharan.dev';
const DEFAULT_MAX_BODY = 512 * 1024;

/** Read the API key from "Authorization: Bearer <key>", "x-api-key: <key>" or "?key=<key>". */
export function readKey(req) {
  const h = req.headers || {};
  const auth = String(h.authorization || '');
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (m) return m[1].trim();
  if (h['x-api-key']) return String(h['x-api-key']).trim();
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    const q = url.searchParams.get('key') || url.searchParams.get('api_key');
    if (q) return q.trim();
  } catch {
    /* ignore a bad URL */
  }
  return '';
}

/** Characters a tools/call will process, for usage counting. */
export function countChars(name, args = {}) {
  if (name === 'normalize_batch' && Array.isArray(args.items)) {
    return args.items.reduce((n, s) => n + (typeof s === 'string' ? s.length : 0), 0);
  }
  return typeof args.text === 'string' ? args.text.length : 0;
}

const toolError = (id, text) => ({
  jsonrpc: '2.0',
  id,
  result: { content: [{ type: 'text', text }], isError: true },
});

function readBody(req, limit) {
  // Frameworks such as Vercel may already have parsed the body.
  // On Vercel, reading req.body parses it and throws on malformed JSON.
  let pre;
  try {
    pre = req.body;
  } catch {
    return Promise.reject(Object.assign(new Error('bad json'), { code: 'BAD_JSON' }));
  }
  if (pre !== undefined && pre !== null) {
    if (typeof pre === 'string') return Promise.resolve(pre);
    if (Buffer.isBuffer(pre)) return Promise.resolve(pre.toString('utf8'));
    return Promise.resolve(JSON.stringify(pre));
  }
  if (req.readableEnded) return Promise.resolve('');
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) tooLarge = true; // keep reading so the client still gets a 413 reply
      if (!tooLarge) chunks.push(c);
    });
    req.on('end', () => {
      if (tooLarge) reject(Object.assign(new Error('too large'), { code: 'TOO_LARGE' }));
      else resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

/**
 * Build a Node (req, res) handler for MCP Streamable HTTP.
 * initialize and tools/list work without a key, so directories can list the tools;
 * tools/call needs a valid key.
 */
export function createHttpHandler({
  validateKey,
  recordUsage,
  allowedOrigins,
  maxBodyBytes = DEFAULT_MAX_BODY,
  signupUrl = SIGNUP_URL,
} = {}) {
  if (typeof validateKey !== 'function') throw new Error('createHttpHandler: validateKey(key) is required');

  const originAllowed = (origin) =>
    !origin || !allowedOrigins || allowedOrigins === '*' || allowedOrigins.includes(origin);

  const send = (res, status, body, extra = {}) => {
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key, Mcp-Protocol-Version, Mcp-Session-Id',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      ...extra,
    };
    if (body === undefined) {
      res.writeHead(status, headers);
      res.end();
      return;
    }
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
    res.end(JSON.stringify(body));
  };

  async function handleOne(msg, key, req) {
    if (msg?.method !== 'tools/call') return handleMessage(msg);
    const id = msg.id ?? null;
    if (!key) {
      return toolError(
        id,
        `This hosted uchcharan server needs an API key. Get a free key at ${signupUrl} and connect with ` +
          `the header "Authorization: Bearer <key>" (or add ?key=<key> to the server URL). ` +
          `The offline version needs no key: npx -y uchcharan-mcp`,
      );
    }
    let check;
    try {
      check = await validateKey(key, req);
    } catch {
      return toolError(id, 'Could not check the API key right now. Please try again in a minute.');
    }
    if (!check?.ok) {
      return toolError(id, check?.message || `This API key is not valid or its plan limit is used up. Manage it at ${signupUrl}`);
    }
    const reply = handleMessage(msg);
    if (recordUsage && reply?.result && !reply.result.isError) {
      const name = msg.params?.name;
      try {
        await recordUsage(key, { tool: name, chars: countChars(name, msg.params?.arguments), plan: check.plan });
      } catch {
        /* never fail a call because usage could not be recorded */
      }
    }
    return reply;
  }

  return async function uchcharanMcpHttp(req, res) {
    if (!originAllowed(req.headers?.origin)) return send(res, 403, { error: 'Origin not allowed' });
    if (req.method === 'OPTIONS') return send(res, 204);
    if (req.method !== 'POST') {
      return send(
        res,
        405,
        { error: 'Use POST. This server does not open event streams.', server: 'uchcharan', version: VERSION },
        { Allow: 'POST, OPTIONS' },
      );
    }

    let raw;
    try {
      raw = await readBody(req, maxBodyBytes);
    } catch (e) {
      if (e.code === 'BAD_JSON') return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      if (e.code === 'TOO_LARGE') return send(res, 413, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request too large' } });
      return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Could not read request' } });
    }

    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    }

    const key = readKey(req);
    const batch = Array.isArray(msg) ? msg : [msg];
    const out = (await Promise.all(batch.map((m) => handleOne(m, key, req)))).filter(Boolean);

    // Only notifications or responses came in: accept with no body.
    if (!out.length) return send(res, 202);
    return send(res, 200, Array.isArray(msg) ? out : out[0]);
  };
}

export default createHttpHandler;
