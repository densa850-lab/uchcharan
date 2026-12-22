# uchcharan-mcp

**Make Indian text speakable inside Claude, Cursor and any MCP app**, before it goes to ElevenLabs or another text-to-speech tool.

Voiceover and voice-agent scripts break on Indian text: `₹2.5 crore`, `OTP 4821`, `Policy number 9876543210`, `सुबह 9:30 बजे`. This server gives your AI assistant a tool that rewrites them into the words a voice should say, in Hindi, Marathi or Indian English. It runs on your computer, offline, with no API key.

| Input | What the voice says |
|---|---|
| आपका OTP 4821 है, ₹500 भरें | आपका ओ टी पी चार आठ दो एक है, पाँच सौ रुपये भरें |
| ₹2,499 चे पेमेंट 10/12/2026 पर्यंत करा | दोन हजार चारशे नव्व्याण्णव रुपयांचे पेमेंट दहा डिसेंबर दोन हजार सव्वीस पर्यंत करा |
| Pay ₹1,25,000 by 15/12/2026 | Pay one lakh twenty five thousand rupees by fifteenth December twenty twenty six |

## Install

You need [Node.js](https://nodejs.org) 18 or newer.

### Claude Desktop

Open **Settings → Developer → Edit Config** and add:

```json
{
  "mcpServers": {
    "uchcharan": {
      "command": "npx",
      "args": ["-y", "uchcharan-mcp"]
    }
  }
}
```

Restart Claude Desktop. On Windows, if `npx` is not found, use `"command": "cmd"` and `"args": ["/c", "npx", "-y", "uchcharan-mcp"]`.

### Claude Code

```bash
claude mcp add uchcharan -- npx -y uchcharan-mcp
```

### Cursor, Windsurf, VS Code and others

Use the same command in your app's MCP settings: `npx -y uchcharan-mcp` (stdio).

## Use it with ElevenLabs

Connect both this server and the ElevenLabs MCP server, then ask, for example:

> Make this script speakable with uchcharan, then create a Hindi voiceover with ElevenLabs:
> "आपकी EMI ₹12,450 दिनांक 05/12/2026 तक बाकी है।"

Your assistant calls `normalize_for_tts` first and sends the converted text to ElevenLabs, so amounts, dates and codes are read correctly.

## Tools

| Tool | What it does |
|---|---|
| `normalize_for_tts` | Converts one text. `lang`: `auto` (default), `hi`, `mr` or `en`. `explain: true` also lists every change. |
| `normalize_batch` | Converts a list of lines, for example a whole voiceover script. |
| `detect_language` | Says whether text should be read as Hindi, Marathi or English. |

## Hosted server (no install)

For apps that connect to MCP servers by URL, or teams that don't want Node on every machine, use the hosted server with your API key from **[uchcharan.dev](https://uchcharan.dev)** (free key available):

```
URL:    https://uchcharan.dev/mcp
Header: Authorization: Bearer <your-key>
```

Claude Code:

```bash
claude mcp add --transport http uchcharan https://uchcharan.dev/mcp --header "Authorization: Bearer <your-key>"
```

If your app can't send headers, add the key to the URL instead: `https://uchcharan.dev/mcp?key=<your-key>` (keep that URL private). Hosted usage counts against your plan, the same as the REST API.

### Run your own hosted server

`uchcharan-mcp/http` exports a Node `(req, res)` handler for MCP Streamable HTTP. You supply the key check:

```js
import { createHttpHandler } from 'uchcharan-mcp/http';

export default createHttpHandler({
  validateKey: async (key) => ({ ok: key === process.env.MY_KEY }),
  recordUsage: async (key, { tool, chars }) => {},   // optional
});
```

`examples/dev-http.js` runs one locally (`npm run dev:http`, key `test_key`).

## Need it in production?

The same engine is available as a hosted API with keys, usage limits and help integrating it into your voice agent: **[uchcharan.dev](https://uchcharan.dev)**. The library itself is [`uchcharan`](https://www.npmjs.com/package/uchcharan) on npm (MIT).

If it saves you time, you can [sponsor the project](https://github.com/sponsors/densa850-lab).
