# Reflow

**A living, draggable process map. Drag steps around and Reflow works out what breaks.**

Most process maps are pictures. They go stale the moment the work changes,
and they can't tell you that you just broke your own workflow. Reflow is
different: the map *is* the process. Reorder a step and the audit, the SOP
and the export update with it.

Live: https://reflow-treys-projects-ed9dea7a.vercel.app (public link, no login)

## The core loop

1. **Start guided, never blank** — pick a template (AI Consulting Engagement,
   Client Onboarding, Order Fulfillment, Content Approval), paste in an SOP, or paste steps
   one-per-line. Reflow lays the flow out for you.
2. **See it your way** — Flow (connected nodes on a spine, with start/end
   and + between steps), Lanes (swimlanes by owner — drag a step to another
   lane to reassign it), or List (the plain order). Same map, three views.
3. **Drag, or just say it** — drag a step with mouse or touch, tap + between
   steps, or type in the AI chat: "move payment before contract",
   "add an approval step before paying the client", "what breaks if I
   delete QA?"
4. **Read what breaks** — a health score plus specific flags, not vibes.
5. **Optimize it** — hit **⚡ Optimize flow** in the header. Reflow
   searches reorderings with the real audit engine and applies the
   highest-health valid ordering (never before an input or a payment
   gate), shows health X → Y and what moved, with Undo. Already
   optimal? It says so and changes nothing.
6. **Try a what-if** — branch the map, edit the branch, compare it
   side-by-side, promote it to Main when it wins.
7. **Take it to an AI** — export the map + prompt, or share a link that
   loads that exact map.

Views, templates, Library, Branches and Import all live in one
**☰ Views** menu in the header — only the title, health, Optimize
and Undo are out in the open, so the page doesn't repeat itself.

## Use it with the AI you already pay for

**Reflow has no AI subscription, no API key, and no paid AI tier.**
It integrates with the Claude and ChatGPT subscriptions the user already
has. The portable JSON (`src/model/schema.ts`) is the integration
contract — the same map file opens in Reflow, in Claude, and in ChatGPT,
with no Reflow-only lock-in.

| | Claude subscriber | ChatGPT subscriber |
|---|---|---|
| **Today** | Paste the map + prompt into Claude (Pro / Code / Desktop). Skill: `src/ai/SKILL.md`. | Paste the map + prompt into ChatGPT. Custom GPT instructions: `src/ai/CHATGPT.md`. |
| **In the app** | Chat panel → **Paste-in** tab: copy map + prompt, paste the reply back, Reflow validates the JSON, shows the diff, re-audits it. Same flow for ChatGPT. | Same Paste-in flow. |
| **Local (no key)** | Chat panel → **Local** tab: a rule-based assistant that parses commands, applies them, and runs the same audit engine. Works offline. | Same Local tab. |
| **Later** | **Connected mode via MCP — write-with-approval, live locally (v0.5.0) and hosted (v0.6.0).** Local: run `npm run mcp`, connect it in Claude Desktop / Claude Code (see `src/ai/MCP.md` and `.mcp.json`). Hosted: `POST /api/mcp` with your Reflow token (see `docs/hosted-accounts.md`). Tools: `list_maps`, `get_map`, `audit_map`, `explain_step`, `what_breaks_if`, `compare_branches`, `list_proposals` (read-only) + `propose_reorder`, `propose_add_step`, `propose_create_branch`, `propose_create_map` (stage only — create-map drafts preview in Reflow at `#d=<previewHash>` before anything saves) + `approve_proposal` / `reject_proposal` (apply only after you approve in chat). Real maps live in `maps/*.json`, shared with the app via Export/Import JSON. No direct mutation tools. | **Connected mode via GPT Action** — ChatGPT calls Reflow directly. Action surface: `src/ai/CHATGPT.md`. Not live yet, and not faked. |

What changes when Connected lands: no more paste-in/paste-back — you ask
Claude or ChatGPT to "audit my onboarding map" and it reads the live map,
proposes the change, and Reflow shows the diff and the new audit for
approval. Same JSON, same audit, still no new subscription. (Write-with-
approval MCP is already there for Claude — see above. It stages every
change as a proposal and applies it only after you approve in chat.)

## The audit — smart, not just structural

An owner is never a free pass. The audit reads what a step *means*:

| Check | What it catches |
|---|---|
| Missing owner | A step nobody is accountable for |
| Input before producer | A step that needs an input only a later step produces |
| Bottleneck | One step over 2 hours and over 40% of total time |
| Unused output | Work that produces something nothing later uses |
| Many handoffs | 4+ distinct owners (info — coordination risk) |
| **High-value money-out** | Pay / refund / wire of **$10,000+** |
| **Money-out, no approval gate** | Money leaving with no approval step before it |
| **Direction** | Paying money out *to a client* — usually clients pay you |
| Irreversible | Delete / terminate / revoke with no approval first |
| Sensitive data | Sending/sharing bank details, passwords, etc. |

A real payment gate is an earlier approval step that mentions the payment
(or the same amount) **and is owned by a different person**. "Agreement
signed" is *not* a payment gate, and approving your own payment doesn't count.
Approval-type steps never count as money-out themselves ("Approve payment
of $100,000" approves a payment; it doesn't move money).

Scoring: start at 100, each error −18, each warning −7, floor 0.

Verified reference cases (also unit-tested in
`src/audit/__tests__/engine.test.ts`):

- `"Pay the client 100,000"` with owner Finance → **57/100**, 2 errors
  (high-value money-out + money-out with no approval gate) + direction warning.
- Same step preceded by `"Approve payment of $100,000"` by a different
  owner → **86/100**, 0 errors. (The chat does this too: "add an approval
  step before Pay the client 100,000" defaults the approver to Manager.)
- `"Collect payment"` → **100/100**, clean.

## Saving, sharing, branches

- **Autosave** — the current workspace saves to the browser automatically.
- **Library** — save named maps, rename, duplicate, delete, switch.
- **Share link** — the whole process JSON is encoded in the URL hash
  (`#m=…`), so opening the link loads that exact map. No server, no account.
- **Import** — paste SOP text (numbered, bulleted, or plain lines);
  owners/systems/types/durations are guessed from keywords where the text
  gives a clue, left blank otherwise. Or import a Reflow JSON file.
- **Branches** — branch the current map, edit independently, compare
  (health, cycle time, handoffs, errors/warnings, added/removed/moved
  steps), promote to Main when it wins.

## Brand — Direction C, The Control Room (Dec 8, 2026)

Trey picked from four brand sheets: **C and D were the favourites** —
D's logo, D's colours, C's vibe. The first attempt was a hybrid,
"Control Room by night": D's dark console + mint, C's Swiss structure.
**It failed in full.** Trey: the dark was too flashbang, the dark on
the light is bad — D was good on a sheet, but seeing it in full
doesn't work. So the hybrid was dropped and **C is now the whole
brand, light mode**.

- **The skin:** white background `#FFFFFF`, black text/structure
  `#111111`, acid yellow `#FFE600` as the ONE signal accent — used
  sparingly, as a highlight on buttons, badges and the START cap,
  never as a whole block or background. Light warm-grey wells
  `#F2F2EF`, hairlines `#D8D8D0`, secondary text `#5A5A55`.
- **The logo:** D's mark, remade in C — the `r_` terminal prompt
  Trey liked best, now acid yellow on a black square tile
  (`src/brand/Logo.tsx`), so it reads on white.
- **The vibe (C):** Swiss discipline. Square corners everywhere
  (no border radius), one type family used hard, hierarchy from size
  and weight alone, a strict square grid on the canvas, blunt copy
  ("Move the step. See what breaks." / "Two faults. Fix them.").
  Black inverted blocks are used only for small elements (selected
  tabs, code export, END cap) — never as the page.
- **Type:** Archivo (display + UI, 600–900, uppercase headings) and
  JetBrains Mono for data — amounts, scores, diffs, labels.
- **Voice:** blunt and factual. "Diff: +1 step, −43 health. Cause:
  ungated payment." Never "Supercharge your workflow synergy."
- **States:** warning amber `#FFB454` for approvals/faults, hard red
  `#D92D20` for errors (readable on white).
- Deliberately avoided: purple/blue gradients, glassmorphism,
  rounded-everything, Inter-on-white, generic AI dark-mode clichés,
  and the full-dark "flashbang" look.

Tokens live in `src/brand/tokens.ts` and `src/index.css` (`@theme`).
The v0.2 warm-paper look (Direction A) and the v0.2.1 dark hybrid
are both fully replaced.

## Run it

```bash
npm install
npm run dev      # local dev server
npm run build    # typecheck + production build
npm test         # vitest — audit engine, chat parser, import, branches, MCP tools
npm run mcp      # build + start the MCP server (write-with-approval) on stdio
npm run mcp:build # bundle the MCP server to packages/mcp/dist/server.js
```

Requires Node 20+. Deploys automatically from GitHub `main` to Vercel.
The MCP server is local, not deployed — it runs on your machine next to
Claude Desktop / Claude Code. See `src/ai/MCP.md` for the exact
Claude Desktop config and the `.mcp.json` Claude Code setup.

## Project layout

```
src/
  brand/       Logo + brand tokens (palette, type)
  model/       Portable process JSON schema — the single source of truth
               (step: id, title, owner, system, type, durationMinutes, inputs, outputs)
               + branches (what-if versions, compare, promote)
  audit/       Audit engine (structural + content-aware) + amount parsing + tests
  ai/          Chat intent parser (local, no key), SOP import parser,
               paste-back (read a Claude/ChatGPT reply into a map),
               SKILL.md (Claude), CHATGPT.md (Custom GPT + GPT Action),
               MCP.md (connected-mode contract), Claude audit prompt + SOP generator
  library/     localStorage library + autosave + share-link encode/decode
  mcp/         MCP server (v0.5.0): the five read-only tools plus
               compare_branches + list_proposals (read-only), the
               propose_* staging tools, and approve/reject_proposal —
               stdio entry (stdio.ts), SDK transport (server.ts), pure
               handlers (tools.ts), proposals (proposals.ts), file-backed
               shared store (fileStore.ts, maps/*.json). NO direct
               mutation tools. Built by scripts/build-mcp.mjs
               to packages/mcp/dist/server.js (gitignored build artifact).
  maps/        Shared map store: one portable-JSON file per map
               (maps/<id>.json) + README.md. The server reads these;
               the app bridges via Export/Import JSON.
               maps/.proposals.json is gitignored working state.
  components/  Canvas views (Timeline default, Flow / Lanes / List),
               step nodes, AI chat panel (Local / Paste-in / Connected),
               audit panel, step inspector, library / import / branch
               panels, export, tests
  data/        Sample processes: AI Consulting Engagement, Client Onboarding, Order Fulfillment, Content Approval
```

## Status

0.6.1 — Demo polish (Dec 9, 2026): AI Consulting Engagement is the first map a visitor sees (93 → 39 on a bad drag, Optimize back to 93); Import is front-and-centre with a sample, JSON paste, and .txt/.md files; Connected chat tab and Export now say MCP is live; Account no longer shows setup instructions to visitors.
0.6.0 — Hosted multi-user accounts + hosted remote MCP + create-from-nothing with draft preview (Dec 9, 2026).
Supabase Auth (email + Google) with per-user private maps enforced by
Row Level Security (`supabase/migrations/001_accounts_maps.sql`);
local-first is unchanged — maps stay in the browser until you sign in
and explicitly import them. Hosted MCP at `POST /api/mcp`
(Streamable HTTP, Bearer token verified on every call; no token →
401, another user's token → their private maps are invisible).
Thirteen tools: the twelve from v0.5.0 plus `propose_create_map`,
which drafts a whole new map from a description/doc and stages it —
nothing saves until you approve. Every create-map proposal carries a
`previewHash`: open `<app>/#d=<previewHash>` and the draft renders
as a full timeline in Reflow under a "Draft preview — not saved yet"
banner (autosave skipped); Save draft stores it, Discard drops it.
Setup and custom-connector steps: `docs/hosted-accounts.md`. The
live end-to-end path still needs Trey's Supabase project wired up
(URL + anon key in Vercel, migration run) — until then the local
stdio server is the verified path. 142 tests.
0.5.0 — Write-with-approval MCP + shared map store (Dec 9, 2026).
`src/mcp/` now exposes your real maps: one portable-JSON file per map
in `maps/*.json`, read on every tool call, plus the four bundled
samples (a file with a sample's id wins). Twelve tools over stdio: the
five original read-only tools, `compare_branches` and `list_proposals`
(read-only), `propose_reorder` / `propose_add_step` /
`propose_create_branch` (stage a change with the real before/after
audit — the map is NOT touched), and `approve_proposal` /
`reject_proposal` (the only path that writes a map file, and only
after you approve in chat). Approval re-runs the real audit and
refuses stale proposals whose map moved on. No direct mutation tools
exist, by design and by test. Reference cases hold: ungated "Pay the
client 100,000" → 57/100, gated → 86/100, payment moved before its
gate → 32/100; staging a gate into the ungated map → 79/100 (errors
gone; the gate's output is unused until the pay step consumes it).
The web app bridges via Export/Import JSON (it is static, so it can't
read `maps/` directly). 109 tests.
0.4.0 — Read-only MCP server (Dec 8, 2026). `src/mcp/` exposes the
sample maps and the audit engine to Claude Desktop / Claude Code over
stdio, using the Claude subscription the user already pays for — no
API key, no Reflow AI tier. Five tools, all read-only and annotated
so (`list_maps`, `get_map`, `audit_map`, `explain_step`,
`what_breaks_if` — the last simulates a move on a copy and reports
the new audit; nothing is applied). `audit_map` reproduces the
reference cases exactly: ungated "Pay the client 100,000" → 57/100,
same step with a different-owner approval before it → 86/100.
Run it with `npm run mcp`; connect it with `.mcp.json` (Claude Code)
or the config in `src/ai/MCP.md` (Claude Desktop). Honest limit:
only the four bundled sample maps — user maps live in the browser's
localStorage, which a local server cannot read. No write tools yet;
write-with-approval is the next piece. 86 tests.
0.3.5 — Tour Step 3 desktop scroll fix (Dec 8, 2026). Step 3 used to scroll all the way to the bottom on desktop: its target was the tiny health badge in the header, and the scroll-offset helper had an inverted sign (a target above the viewport returned a large positive offset). Fixed the sign — a target above the viewport now scrolls UP, a target below it scrolls DOWN — clamped the final scroll position to the document, and retargeted Step 3 to the Live audit panel itself, which centres in the viewport on desktop and above the docked card on a folded Duo.
0.3.4 — Tour Step 1 + true modal (Dec 8, 2026). Step 1 no longer targets the whole canvas: it spotlights the first step card (Step 2 moves to the second card), so on desktop the spotlight is small and START stays visible, and the camera scrolls with an explicit offset so on a narrow phone (iPhone Duo folded) the target lands centred ABOVE the docked card instead of under it — folded-out/wide behaviour unchanged. While the tour is open it is a true modal: the overlay blocks all clicks/drags, wheel/touch scrolling and scroll keys are blocked, Tab is trapped in the tour card, and header/main/footer are inert — only Next / Back / Skip / Done, Esc, and tour arrow keys work. Clicking the dim no longer closes the tour.
0.3.3 — Tour camera fixed (Dec 8, 2026). The tour spotlight now
actually follows: it polls for late-mounting targets (the chat panel
after the rail switches), smooth-scrolls the target to the CENTRE of
the viewport, re-measures on scroll/resize and via ResizeObserver,
and re-centres if the user scrolls away. The spotlight is a real
cutout (box-shadow dims everything outside it) with a pulsing ring
and a numbered badge on the target; the card sits NEAR the target
with an arrow pointing at it (docked at the bottom on phones) and a
"Look at …" cue plus a "Next: …" preview, so it is always clear
where to look. The chat step now targets the chat panel, not the tab
row; the whole-canvas spotlight is capped at 55% of viewport height.
0.3.2 — Professional polish + guided tour (Dec 8, 2026). The
"Try these tests" panel, the first-run hint banner, and all scattered
explainer notes are gone — the page is clean, features are
self-evident from their labels. In their place: a proper first-run
guided tour (6 steps: map → reorder → audit → Optimize → AI chat →
save/share/branch), one highlighted element at a time, progress
indicator, Skip, replayable from ☰ Views → Take the tour. Connected
mode stays as a labelled chat mode, with no tutorial text around it.
0.3.1 — Redundancy cut + Views menu + Optimize flow (Dec 8, 2026). The
template name appears once (the editable title in the header); the
template picker, view switcher, Library / Branches / Import all live
in one ☰ Views menu. A prominent **Optimize flow** button searches
reorderings with the real audit engine and applies the highest-health
valid ordering (never moves a step before its input or a money-out
step before its approval gate), with a before → after summary and
Undo; if already optimal it says so and changes nothing. Vertical
Timeline is still the default view, Direction C brand unchanged.
(one column top-to-bottom on a single spine, audit rail as the one
side panel — the calm fix for the overstimulating full page; Flow /
Lanes / List stay as secondary views). Direction C brand (white /
black / acid yellow, D logo remade in C), AI chat (Local + Paste-in,
Connected documented), library + share links, SOP import, branches
with compare/promote, 39 tests. Private repo; Vercel site public.
