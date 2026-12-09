/**
 * Reflow MCP server entry point (stdio transport).
 *
 * Run with `npm run mcp` (builds first) or directly with
 * `node packages/mcp/dist/server.js` after `npm run mcp:build`.
 * Speaks JSON-RPC over stdin/stdout — nothing is logged to stdout,
 * so the protocol stream stays clean.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createMcpServer } from './server'

const server = createMcpServer()
await server.connect(new StdioServerTransport())
