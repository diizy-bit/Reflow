# Reflow — MCP server (planned, not yet built)

> **Status: documented, not faked.** There is no live MCP connection in
> v0.2. The in-app chat works locally (rule-based) and via paste-in to
> the Claude / ChatGPT the user already pays for. This document is the
> contract for the connected mode that comes next, so it can be built
> without changing the map model.

## Why MCP

Claude Pro / Claude Code / Claude Desktop subscribers already pay for
Claude. An MCP server lets their Claude read and write Reflow maps
directly — no new API key, no Reflow AI subscription. The portable
JSON (`../model/schema.ts`) is the contract; the MCP server is just a
transport for it.

## Tool surface (planned)

| Tool | Input | Returns |
|---|---|---|
| `reflow.list_maps` | — | Saved maps: id, name, health, step count |
| `reflow.get_map` | `mapId` | Full process JSON |
| `reflow.audit_map` | `mapId` | Health score + findings (same engine as `src/audit/engine.ts`) |
| `reflow.reorder_map` | `mapId`, `stepId`, `beforeStepId` / `afterStepId` | Updated map + new audit |
| `reflow.add_step` | `mapId`, `step`, `beforeStepId` / `afterStepId` | Updated map + new audit |
| `reflow.create_branch` | `mapId`, `name` | New branch id |
| `reflow.compare_branches` | `branchA`, `branchB` | Health / time / handoff / flag diff |

## Rules the server must follow

- The audit engine is the single source of truth — the server imports
  `src/audit/engine.ts`, it does not re-implement the checks.
- A reorder is a proposed change: return the updated map **and** the
  new audit, so Claude can explain what breaks before the user approves.
- Money-out rules apply server-side too: a $10,000+ payment with no
  approval gate by a different owner must flag, owner or not.
- Never invent owners, amounts, or steps. Missing data is reported,
  not filled in.

## What changes for the user when this lands

Today (v0.2): export the map, paste it into Claude, paste the reply
back. After MCP: open Claude Desktop / Claude Code, ask "audit my
onboarding map" or "move payment before contract", and Claude reads
the live map, proposes the change, and Reflow shows the diff and the
new audit for approval. Same JSON, same audit, no new subscription.
