// EchoHands sign-dictionary MCP server — spec 8.4.
// Transport: stdio. Registered in .kiro/settings/mcp.json so Kiro (and any
// other MCP client) can ask "how do I sign X?" during development.
// Data source: ../../src/data/signs.json + alphabet.json (shared with the app).
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  fingerspell,
  listSigns,
  lookupSign,
  lookupSignInput,
  listSignsInput,
  fingerspellInput,
  type AlphabetEntry,
  type SignEntry,
} from './tools.js';

function loadJson<T>(rel: string): T {
  const url = new URL(rel, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')) as T;
}

const signs = loadJson<SignEntry[]>('../../src/data/signs.json');
const alphabet = loadJson<AlphabetEntry[]>('../../src/data/alphabet.json');

const server = new McpServer({ name: 'echohands-signs', version: '1.0.0' });

server.tool(
  'lookup_sign',
  'Look up how to sign one word in the EchoHands dictionary. Unknown words return fingerspelling letters instead of an error.',
  lookupSignInput.shape,
  async ({ word }) => {
    const result = lookupSign(signs, word);
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
  },
);

server.tool(
  'list_signs',
  'List the signs in the EchoHands dictionary, optionally filtered by category (greetings, medical, family, needs, emergency).',
  listSignsInput.shape,
  async ({ category }) => {
    const result = listSigns(signs, category);
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
  },
);

server.tool(
  'fingerspell',
  'Break text into fingerspelling letters with a handshape description for each letter.',
  fingerspellInput.shape,
  async ({ text }) => {
    const result = fingerspell(alphabet, text);
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
