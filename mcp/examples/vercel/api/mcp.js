// Copy into your private uchcharan.dev (Vercel) project as api/mcp.js.
// checkKey and addUsage are your own functions that use the Upstash keys you already have.
import { createHttpHandler } from 'uchcharan-mcp/http';
import { checkKey, addUsage } from '../lib/keys.js';

export default createHttpHandler({
  // Return { ok: true, plan } for a live key with quota left, else { ok: false, message }.
  validateKey: (key) => checkKey(key),
  // Count characters against the plan, the same way the REST API does.
  recordUsage: (key, { chars, tool, plan }) => addUsage(key, chars, { source: 'mcp', tool, plan }),
});
