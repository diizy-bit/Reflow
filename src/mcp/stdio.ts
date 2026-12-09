/**
 * Reflow MCP server entry point (stdio transport).
 *
 * Run with `npm run mcp` (builds first) or directly with
 * `node packages/mcp/dist/server.js` after `npm run mcp:build`.
 * Speaks JSON-RPC over stdin/stdout — nothing is logged to stdout,
 * so the protocol stream stays clean.
 *
 * Maps come from the shared store: `maps/*.json` in the repo plus the
 * bundled samples (see `src/mcp/fileStore.ts`). Proposals persist to
 * `maps/.proposals.json`. Override the directory with REFLOW_MAPS_DIR.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createMcpServer, defaultStores } from './server'

const { store, proposals } = defaultStores()
const server = createMcpServer(store, proposals)
await server.connect(new StdioServerTransport())
