# Reflow — MCP server (read-only, v0.4.0)

> **Status: built and tested, read-only.** The MCP server is live
> locally in `src/mcp/` (entry: `src/mcp/stdio.ts`, bundled to
> `packages/mcp/dist/server.js` by `npm run mcp:build`). It exposes
> the sample maps and the audit engine to Claude Desktop / Claude Code
> over stdio, using the Claude subscription the user already pays for.
> There is no API key, no Reflow AI tier, and no billing.
>
> **Write tools are deliberately not built yet.** Reordering, adding
> steps, branches, and saving come later, write-with-approval, after
> this read-only surface has been tested.

## Run it

```bash
npm install
npm run mcp          # builds the server, then starts it on stdio
# or, once built:
npm run mcp:build    # -> packages/mcp/dist/server.js
node packages/mcp/dist/server.js
```

## Connect it

**Claude Code** — the repo ships a `.mcp.json` (command `node`,
`packages/mcp/dist/server.js`). Build once with `npm run mcp:build`,
then restart Claude Code in the repo folder; the `reflow` server
appears in `/mcp`.

**Claude Desktop** — open Settings → Developer → Edit Config
(`claude_desktop_config.json`) and add:

```json
{
  "mcpServers": {
    "reflow": {
      "command": "npm",
      "args": ["--prefix", "/absolute/path/to/reflow", "run", "mcp"]
    }
  }
}
```

That form rebuilds the server on every launch, so it always matches
the repo. (Or point `command` at `node` with
`args: ["/absolute/path/to/reflow/packages/mcp/dist/server.js"]`
after one `npm run mcp:build`.) Restart Claude Desktop, then ask
"list my Reflow maps" or "audit the client onboarding map".

**Smoke test** — the server speaks plain JSON-RPC on stdio; `tools/list`
returns the five tools below, `tools/call` on `reflow.audit_map` with
`{"mapId": "client-onboarding"}` returns health 100.

## Tool surface (built, v0.4.0)

| Tool | Input | Returns |
|---|---|---|
| `reflow.list_maps` | — | Sample maps: id, name, health, step count, time, handoffs |
| `reflow.get_map` | `mapId` | Full process JSON |
| `reflow.audit_map` | `mapId` | Health score + findings (same engine as `src/audit/engine.ts`) |
| `reflow.explain_step` | `mapId`, `stepId` | One step in context: neighbours, inputs/outputs, findings |
| `reflow.what_breaks_if` | `mapId`, `stepId`, `moveToIndex` | Simulated audit after moving the step — **nothing is applied** |

All five tools are annotated `readOnlyHint: true` (and
`destructiveHint: false`, `idempotentHint: true`). There is no
`reorder`, `add_step`, `create`, `delete`, or `save` tool — a test
asserts that none exists.

## Limits of read-only v0.4.0 (honest)

- **Maps:** only the three sample maps bundled in
  `src/data/samples.ts` (Client Onboarding, Order Fulfillment,
  Content Approval). User maps live in the browser's localStorage,
  which a local server process cannot read. Claude can audit and
  explain those samples, and simulate moves on them — it cannot yet
  see a map you built in the web app. That is the next piece
  (write-with-approval, with a shared map store).
- **The server is local, not deployed.** Vercel hosts the web app;
  the MCP server runs on your machine, on stdio, next to Claude
  Desktop / Claude Code.

## Rules the server follows

- The audit engine is the single source of truth — the server imports
  `src/audit/engine.ts`, it does not re-implement the checks.
- A reorder is a proposed change: `what_breaks_if` returns the
  simulated map's new audit, so Claude can explain what breaks before
  the user approves anything — and nothing is applied.
- Money-out rules apply server-side too: a $10,000+ payment with no
  approval gate by a different owner must flag, owner or not.
  Verified: "Pay the client 100,000" ungated → 57/100; same step
  preceded by "Approve payment of $100,000" (different owner) → 86/100.
- Never invent owners, amounts, or steps. Missing data is reported,
  not filled in. Unknown map/step ids return a clear error naming the
  known ids.

## What changes for the user when this lands

Today (v0.4.0, read-only): open Claude Desktop / Claude Code, ask
"audit my onboarding map" or "what breaks if I move payment first?",
and Claude reads the sample map, runs the same audit the app runs,
and explains it — no paste-in/paste-back, no new subscription.
After write-with-approval lands: "move payment before contract"
proposes the change, and Reflow shows the diff and the new audit for
approval. Same JSON, same audit, no new subscription.
