# Spec: MCP — Design

- `mcp-server/src/tools.ts` — pure tool logic (unit-tested from the root suite).
- `mcp-server/src/index.ts` — @modelcontextprotocol/sdk McpServer over stdio; loads the shared JSON data files at startup.
- Registered in `.kiro/settings/mcp.json` as `echohands-signs` (node ./mcp-server/dist/index.js); read-only tools auto-approved.
