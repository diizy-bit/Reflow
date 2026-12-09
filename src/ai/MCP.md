# Reflow — MCP server (write-with-approval, v0.5.0)

> **Status: built and tested, write-with-approval.** The MCP server is
> live locally in `src/mcp/` (entry: `src/mcp/stdio.ts`, bundled to
> `packages/mcp/dist/server.js` by `npm run mcp:build`). It exposes your
> real maps and the audit engine to Claude Desktop / Claude Code over
> stdio, using the Claude subscription the user already pays for.
> There is no API key, no Reflow AI tier, and no billing.
>
> **There are still no direct mutation tools.** Claude cannot reorder,
> add, save, or delete anything directly. It can only *propose* a
> change, and the change lands only when you explicitly approve it —
> see the approval flow below. That is the design, not a missing
> feature.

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
returns the thirteen tools below, `tools/call` on `reflow.audit_map` with
`{"mapId": "client-onboarding"}` returns health 100.

## The shared map store — how Claude sees your real maps

Maps live as files in `maps/` at the repo root — one portable-JSON file
per map (`maps/<id>.json`, schema `reflow-process/1`). The server reads
that directory on every tool call, so a file dropped in is visible to
the next call with no restart. The three bundled samples are always
listed too; a file with a sample's id wins, which is how an approved
change to a sample is stored (the bundled sample is never edited).
Full rules: `maps/README.md`.

The web app is a static Vercel site with no backend, so it cannot read
`maps/` directly. The bridge is the portable JSON it already
exports/imports:

- **App → Claude:** in the app, Export rail tab → JSON tab → Download.
  Save the file as `maps/<id>.json` in the repo (filename must match
  the map's id). Claude now sees it in `list_maps`.
- **Claude → App:** after you approve a change, the map is written to
  `maps/<id>.json`. In the app, ☰ Views → Import → Import JSON file,
  and pick that file. The app's own Library/autosave in localStorage is
  untouched — the file store is an additional source, not a replacement.

Override the directory with `REFLOW_MAPS_DIR` if the repo lives
elsewhere. A file that isn't valid Reflow JSON is skipped on list
(named on stderr) and throws a clear error on get — one bad file never
breaks the server.

## Tool surface (built, v0.6.0 — thirteen tools)

### Read-only (annotated `readOnlyHint: true`)

| Tool | Input | Returns |
|---|---|---|
| `reflow.list_maps` | — | Your maps from `maps/*.json` + samples: id, name, health, step count, time, handoffs |
| `reflow.get_map` | `mapId` | Full process JSON |
| `reflow.audit_map` | `mapId` | Health score + findings (same engine as `src/audit/engine.ts`) |
| `reflow.explain_step` | `mapId`, `stepId` | One step in context: neighbours, inputs/outputs, findings |
| `reflow.what_breaks_if` | `mapId`, `stepId`, `moveToIndex` | Simulated audit after moving the step — **nothing is applied** |
| `reflow.compare_branches` | `mapIdA`, `mapIdB` **or** `proposalId` | Health/time/handoffs/errors for both sides, added/removed/moved steps — **nothing is applied** |
| `reflow.list_proposals` | `status?` | Staged proposals and their status (pending / approved / rejected) |

### Proposals — stage a change, never apply it

Annotated `readOnlyHint: false`, `destructiveHint: false`: they write
only to the proposals file (`maps/.proposals.json`), never to a map.

| Tool | Input | Returns |
|---|---|---|
| `reflow.propose_reorder` | `mapId`, `stepId`, `moveToIndex` | Proposal id, before/after audit, health change, what breaks |
| `reflow.propose_add_step` | `mapId`, `step` (title, owner, system, type, duration, inputs, outputs), `position` | Proposal id, before/after audit, health change |
| `reflow.propose_create_branch` | `mapId`, `branchName`, optional `moves` / `addSteps` | Proposal id for a what-if copy (new id `<map>--<branch>`), before/after audit |
| `reflow.propose_create_map` | `name`, `description?`, `steps[]` (title, owner, system, type, duration, inputs, outputs), `source?` | Proposal id for a brand-new map drafted from a description/doc, plus the draft's audit (health, errors, warnings). **before is null — there is no before map.** Nothing is saved until approved. |
| `reflow.reject_proposal` | `proposalId` | Confirmation; the map is untouched |

### Approval — the only tools that change a map

| Tool | Input | Returns |
|---|---|---|
| `reflow.approve_proposal` | `proposalId` | **Applies** the staged change: re-runs the real audit, writes `maps/<id>.json`, reports before/after health. Annotated `destructiveHint: true`. |

There is no `reorder`, `add_step`, `save_map`, `delete_map`,
`update_map`, or `create_map` tool — a test asserts none exists.
`reflow.propose_create_map` is the only way to create a map, and it
only stages a draft.

## Create a process from nothing (v0.6.0)

Claude can draft a whole new map from a plain description, a pasted
document, or a list of steps — not just edit maps that already exist.
The flow is the same write-with-approval pattern, with one
difference: there is no before map, so the proposal reports
`before: null` and the draft's own health score.

**Example prompt** (paste this to Claude, with your own process):

```text
Create a new Reflow map called "Vendor Payout" from this SOP:
1. Sales signs the agreement in DocuSign (30 min, outputs signed agreement)
2. Finance pays the client 100,000 by bank transfer (30 min, needs signed agreement)
Draft the steps, audit the draft, and stage it as a proposal — don't save it yet.
```

Claude calls `reflow.propose_create_map` with the drafted steps
(owners, inputs/outputs, durations where you gave them) and shows
you the draft's audit. For the SOP above the draft scores **57/100
with 2 errors** — the $100,000 payment has no approval gate — so
Claude should flag that and offer to add an approval step before you
approve. A gated draft (approval by Manager first) scores 86/100.

**See the draft in Reflow before you save it.** The proposal also
returns `previewHash`. Claude gives you the preview link:

```text
<app origin>/#d=<previewHash>
```

Opening it loads the draft into Reflow as a full timeline — cards,
flow, arrows, audit score — with a **"Draft preview — not saved
yet"** banner. You can drag steps around and check the audit; the
draft is written NOWHERE (no localStorage, no library, no Supabase)
until you hit **Save draft** in the app, or say "yes, apply it" in
chat (`approve_proposal`). Hit **Discard draft**, or just close the
tab, and it is gone. Say **"no"** in chat and `reject_proposal`
drops the draft; nothing was ever saved.

Rules for drafting: only use steps the user described — never invent
owners, amounts, or steps. If the description is missing an owner or
a duration, leave it blank / 30 minutes and say so. If the name
collides with an existing map, the tool refuses and Claude must ask
for a different name.

## The approval flow (exact)

1. **You ask Claude for a change** — "move payment before contract",
   "add an approval step before paying the client", "try a branch where
   payment goes first".
2. **Claude proposes, never applies.** It calls `what_breaks_if` or
   `compare_branches` to explore, then `propose_*`, which returns a
   proposal id plus the before/after audit (health, errors, warnings,
   what breaks). The stored map is unchanged — `audit_map` still shows
   the old health.
3. **Claude shows you the diff and asks.** You see the health change
   (e.g. 86 → 32) and the findings before anything happens.
4. **You approve in chat** ("yes, do it") **or in the app** (open the
   map, make the same change by hand — the proposal stays pending and
   goes stale, see below).
5. **Claude calls `reflow.approve_proposal`** with the proposal id.
   The server re-runs the real audit on the current map and the staged
   result, then writes `maps/<id>.json` and reports the before/after
   health. Approving a branch writes `maps/<new-id>.json`, and the
   branch shows up in `list_maps`. Approving a create-map proposal
   writes the new map the same way (before is null — there was no
   before map).
6. **You say no?** Claude calls `reflow.reject_proposal`. Nothing
   changes.

**Stale proposals:** a proposal records the map's step order at
proposal time. If the map changes after the proposal was made (you
edited it in the app, or another proposal was approved first),
`approve_proposal` refuses with a clear error instead of silently
clobbering work. Reject the stale proposal and ask Claude to re-propose
against the current map. A proposal that is already approved or
rejected cannot be approved again.

## How to try it (Claude Code / Claude Desktop)

In Claude Code (in the repo folder) or Claude Desktop, with the server
connected:

```
list my Reflow maps
audit the client onboarding map
what breaks if I move Collect payment to the front?
propose moving Collect payment to the front
```

Claude stages the proposal and shows the before/after audit
(100 → 75: the payment's input isn't produced yet, and the agreement
it used to consume is now unused). Say **"yes, apply
it"** and Claude calls `approve_proposal` — the map file is written and
`audit_map` now shows 75. Say **"no"** and it calls `reject_proposal`
— the map stays at 100.

The canonical money case, end to end:

```
propose adding an approval step "Approve payment of $100,000" by Manager
before "Pay the client 100,000" in the pay-test map
```

Staging it reports 57 → 79 with the two money-out errors gone (79,
not 86: the gate's `payment approved` output is unused because the pay
step still lists `signed agreement` as its input — one extra warning).
Approve it and the file is written at 79.

## Rules the server follows

- The audit engine is the single source of truth — the server imports
  `src/audit/engine.ts`, it does not re-implement the checks.
- Money-out rules apply server-side too: a $10,000+ payment with no
  approval gate by a different owner must flag, owner or not.
  Verified: "Pay the client 100,000" ungated → 57/100; same step
  preceded by "Approve payment of $100,000" (different owner) → 86/100;
  moving the payment before its gate → 32/100.
- Never invent owners, amounts, or steps. Missing data is reported,
  not filled in. Unknown map/step/proposal ids return a clear error
  naming the known ids.
- Proposals persist in `maps/.proposals.json`, so they survive a
  server restart. That file is gitignored — it is working state, not
  content.

## Limits of v0.6.0 (honest)

- **Hosted accounts need Trey's Supabase project wired up.** The
  code, the SQL migration (`supabase/migrations/001_accounts_maps.sql`),
  the Account panel, and the hosted endpoint (`POST /api/mcp`) are
  built and tested against a fake — but no Supabase project URL/keys
  exist in this repo, so the live end-to-end path (sign in → import →
  connect Claude to the hosted endpoint) has NOT been verified
  against a real project yet. See `docs/hosted-accounts.md` for the
  exact setup steps and what is still needed. Until then, the local
  stdio server is the verified path.
- **Approval happens in chat**, not in the app UI. There is no
  in-app proposals inbox yet; `list_proposals` is the inbox, via
  Claude.
- **Claude's web/desktop custom connector needs OAuth** for the
  one-click Connect flow; the hosted endpoint today takes a Bearer
  token, which Claude Code and Claude Desktop accept via config
  (see `docs/hosted-accounts.md`). The full OAuth authorization
  server for the Connectors Directory is the next piece, not this one
  — the directory is NOT submitted yet, by design.

## What changes for the user when this lands

Today (v0.5.0): open Claude Desktop / Claude Code, ask "audit my
onboarding map" or "what breaks if I move payment first?", and Claude
reads your real map from `maps/`, runs the same audit the app runs,
and explains it. Ask for a change and it proposes it with the
before/after audit — you approve in chat, Claude applies it, and the
map file is updated. Import that file in the app and the change is
there. No paste-in/paste-back, no new subscription.
