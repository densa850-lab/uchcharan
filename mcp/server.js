// uchcharan-mcp: a Model Context Protocol server (stdio) that lets Claude, Cursor and other
// AI apps turn Indian text into speakable words before sending it to a TTS engine.
// No dependencies besides the uchcharan library; works offline.
import { createInterface } from 'node:readline';
import { normalize, detectLang } from 'uchcharan';

export const VERSION = '0.2.0';
const LANGS = ['auto', 'hi', 'mr', 'en'];
const MAX_CHARS = 20000;
const MAX_ITEMS = 200;

const langProp = {
  type: 'string',
  enum: LANGS,
  default: 'auto',
  description: "'hi' Hindi, 'mr' Marathi, 'en' Indian English, or 'auto' to detect from the text.",
};

export const TOOLS = [
  {
    name: 'normalize_for_tts',
    title: 'Make Indian text speakable',
    description:
      'Rewrite Indian text into the words a voice should say, before sending it to a text-to-speech engine ' +
      '(ElevenLabs, Sarvam, Google, Azure, Polly and others). Handles ₹ amounts with lakh/crore, dates, times, ' +
      'phone numbers, OTP/PIN/PNR and account or policy numbers (digit by digit), UPI IDs, vehicle and train numbers, ' +
      '%, units and acronyms, in Hindi, Marathi or Indian English. Use it on any script or message that contains ' +
      'numbers before generating speech or a voiceover.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The text to convert, as written.' },
        lang: langProp,
        explain: { type: 'boolean', default: false, description: 'Also list each change that was made.' },
      },
      required: ['text'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
  },
  {
    name: 'normalize_batch',
    title: 'Make many lines speakable',
    description:
      'Same as normalize_for_tts for a list of lines (for example every line of a voiceover script or every ' +
      'message template). Returns the converted lines in the same order.',
    inputSchema: {
      type: 'object',
      properties: {
        items: { type: 'array', items: { type: 'string' }, description: 'Lines to convert.' },
        lang: langProp,
      },
      required: ['items'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
  },
  {
    name: 'detect_language',
    title: 'Detect Hindi, Marathi or English',
    description: "Tell whether text should be read as Hindi ('hi'), Marathi ('mr') or Indian English ('en').",
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string', description: 'The text to check.' } },
      required: ['text'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
  },
];

const INSTRUCTIONS =
  'Call normalize_for_tts on any Hindi, Marathi or Indian English text that contains numbers, money, dates, ' +
  'times, codes or IDs before passing it to a text-to-speech or voiceover tool, and send the converted text ' +
  'to the speech tool. Hosted API, hosted MCP server, higher limits and business help: https://uchcharan.dev';

class ToolError extends Error {}

function pickLang(lang, text) {
  const l = lang ?? 'auto';
  if (!LANGS.includes(l)) throw new ToolError(`lang must be one of: ${LANGS.join(', ')}`);
  return l === 'auto' ? detectLang(text) : l;
}

const textResult = (text, structured) => ({ content: [{ type: 'text', text }], structuredContent: structured });

export function callTool(name, args = {}) {
  if (name === 'normalize_for_tts') {
    if (typeof args.text !== 'string') throw new ToolError('"text" (string) is required');
    if (args.text.length > MAX_CHARS) throw new ToolError(`"text" can be at most ${MAX_CHARS} characters`);
    const lang = pickLang(args.lang, args.text);
    if (args.explain) {
      const r = normalize(args.text, { lang, explain: true });
      const list = r.changes.map((c) => `- ${c.from} → ${c.to} (${c.rule})`).join('\n');
      return textResult(`${r.text}\n\nChanges:\n${list || '- none'}`, { text: r.text, lang, changes: r.changes });
    }
    const out = normalize(args.text, { lang });
    return textResult(out, { text: out, lang });
  }
  if (name === 'normalize_batch') {
    const { items } = args;
    if (!Array.isArray(items) || items.some((s) => typeof s !== 'string')) throw new ToolError('"items" must be an array of strings');
    if (items.length > MAX_ITEMS) throw new ToolError(`at most ${MAX_ITEMS} items per call`);
    if (items.some((s) => s.length > MAX_CHARS)) throw new ToolError(`each item can be at most ${MAX_CHARS} characters`);
    const out = items.map((t) => normalize(t, { lang: pickLang(args.lang, t) }));
    return textResult(out.join('\n'), { items: out });
  }
  if (name === 'detect_language') {
    if (typeof args.text !== 'string') throw new ToolError('"text" (string) is required');
    const lang = detectLang(args.text);
    return textResult(lang, { lang });
  }
  throw new ToolError(`Unknown tool: ${name}`);
}

/** Handle one JSON-RPC message; returns the response object, or null for notifications. */
export function handleMessage(msg) {
  const { id, method, params } = msg ?? {};
  const isRequest = id !== undefined && id !== null;
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const error = (code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

  if (!method || typeof method !== 'string') return isRequest ? error(-32600, 'Invalid request') : null;
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: params?.protocolVersion || '2025-06-18',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'uchcharan', title: 'uchcharan (उच्चारण)', version: VERSION },
        instructions: INSTRUCTIONS,
      });
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: TOOLS });
    case 'tools/call':
      try {
        return reply(callTool(params?.name, params?.arguments));
      } catch (e) {
        if (e instanceof ToolError) return reply({ content: [{ type: 'text', text: e.message }], isError: true });
        return reply({ content: [{ type: 'text', text: 'Internal error' }], isError: true });
      }
    default:
      if (method.startsWith('notifications/')) return null;
      return isRequest ? error(-32601, `Method not found: ${method}`) : null;
  }
}

export function serve() {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const send = (obj) => process.stdout.write(`${JSON.stringify(obj)}\n`);
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    const batch = Array.isArray(msg) ? msg : [msg];
    const out = batch.map(handleMessage).filter(Boolean);
    if (out.length) send(Array.isArray(msg) ? out : out[0]);
  });
  rl.on('close', () => process.exit(0));
}

