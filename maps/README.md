# maps/ — the shared map store (source of truth)

This directory is where Reflow maps live as files, so the **MCP server and
the web app can both use the same maps** — not just the three bundled
samples.

## What lives here

| File | What it is |
|---|---|
| `maps/<id>.json` | One map per file, portable Reflow JSON (schema `reflow-process/1` — the same JSON the app exports and imports). Committed to the repo (private). |
| `maps/.proposals.json` | Staged write-with-approval proposals (pending / approved / rejected). **Gitignored — transient.** The MCP server reads/writes it; don't edit it by hand. |
| `maps/README.md` | This file. |

## How the pieces fit

- **MCP server** (`src/mcp/`, `npm run mcp`): reads `maps/*.json` on every
  tool call — a file dropped in here is visible to the next call, no
  restart. It always lists the three bundled samples too
  (`src/data/samples.ts`); a file whose id matches a sample wins, which
  is how an approved change to a sample map is stored (the bundled
  sample itself is never edited).
- **Approved proposals** write here: approving a reorder/add-step writes
  `maps/<id>.json`; approving a branch writes `maps/<id>--<branch>.json`.
  Writes are atomic (temp file + rename).
- **Web app** (Vercel, static, no backend): it cannot read this directory
  directly. The bridge is the portable JSON it already exports/imports:
  - **App → MCP:** in the app, open the Export rail tab → JSON tab →
    Download. Save the file as `maps/<id>.json` in the repo (the filename
    must match the map's id). Claude can now see it via `list_maps`.
  - **MCP → App:** after an approval, the map is in `maps/<id>.json`.
    In the app, ☰ Views → Import → Import JSON file, and pick that file.
    (The app's own Library/autosave in localStorage is untouched — the
    file store is an additional source, not a replacement.)
- **Invalid files** are skipped on list (named on stderr) and throw a
  clear error on get — one bad file never breaks the server.

## Rules

- One map per file; the filename is `<id>.json` and must match the `id`
  inside the JSON. Ids are letters, digits, `-` and `_` only.
- Never edit `.proposals.json` by hand — use `list_proposals` /
  `approve_proposal` / `reject_proposal` in Claude.
- Maps here are real user data in a private repo. Don't publish this
  directory anywhere else.
