#!/usr/bin/env node
/**
 * Build the Reflow MCP server into packages/mcp/dist/server.js.
 *
 * Bundles src/mcp/stdio.ts (and everything it imports — the audit
 * engine, the model, the sample maps, the MCP SDK) into one Node file
 * with esbuild, so the server runs with plain `node` and no TS runtime.
 * Run with `npm run mcp:build`. `npm run mcp` runs this first, then
 * starts the server.
 */
import { build } from 'esbuild'
import { chmod, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outdir = path.join(root, 'packages', 'mcp', 'dist')

await mkdir(outdir, { recursive: true })
await build({
  entryPoints: [path.join(root, 'src', 'mcp', 'stdio.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: path.join(outdir, 'server.js'),
  banner: { js: '#!/usr/bin/env node' },
  logLevel: 'info',
})
await chmod(path.join(outdir, 'server.js'), 0o755)
