# Reflow — hosted accounts + Claude connector (v0.6.0)

> **Status: built and tested against fakes; live verification pending
> Trey's Supabase project.** The code, the SQL, the Account panel, and
> the hosted endpoint are in the repo and covered by tests
> (137/137). Nothing here is submitted to the Claude Connectors
> Directory yet — test as a custom connector first.

## The idea in one paragraph

Local-first stays the default: maps live in your browser until you
choose otherwise. Sign up for a Reflow account and your maps can live
in your own private space in Supabase — private to you, on any device
— and Claude can reach them through a hosted MCP endpoint that checks
your login on every call. Nobody else's maps are ever visible to you
or to your Claude, unless a map's owner explicitly marks that one map
public.

## Architecture

```
Browser (React, Vercel)                Supabase (Trey's project)
  localStorage maps ──► Account panel ──► reflow_maps (owner_id, RLS)
  (default, private)    "Import my      reflow_proposals (owner_id, RLS)
                         local maps"      Auth (email + Google)
                              │
Claude ──► POST /api/mcp ──► Bearer token verified on every call
(Vercel function,          (supabase.auth.getUser) ──► only YOUR rows
 Streamable HTTP)          Tools run server-side; writes flush to Supabase
```

- **Frontend:** the same React app, deployed on Vercel from GitHub
  `main` (auto-deploy, already live).
- **Database + Auth:** Supabase Postgres + Supabase Auth. Tables and
  Row Level Security are in
  `supabase/migrations/001_accounts_maps.sql`.
- **Hosted MCP:** `api/mcp.mjs` (bundled from `api-src/mcp.ts` by
  `npm run build:api` — Vercel compiles `api/*.ts` in isolation and
  does not bundle `../src/` imports, so the function ships as one
  self-contained bundle) → `src/mcp/http.ts`. Stateless
  Streamable HTTP. It snapshots the caller's maps + proposals,
  runs the call against the same MCP server as the local stdio
  server (all 13 tools, same annotations), then flushes any writes
  back to Supabase. No token → 401. Another user's token → their
  private maps are invisible ("Unknown map").
- **Local MCP:** `src/mcp/stdio.ts` is untouched and keeps working
  exactly as before, reading `maps/*.json`.

## Setup — what Trey has to do (one-time)

No Supabase project URL or keys exist in this repo, and none are
invented here. These are the exact inputs needed:

1. **Supabase project** (Trey already has an account). Create/use a
   project for Reflow.
2. **Run the migration.** Supabase → SQL Editor → New query → paste
   `supabase/migrations/001_accounts_maps.sql` → Run. This creates
   `reflow_maps` and `reflow_proposals` with Row Level Security on.
3. **Auth providers.** Supabase → Authentication → Providers: Email
   is on by default. For "Continue with Google", enable Google and
   add a Google Cloud OAuth client id/secret (created in Google
   Cloud Console). If Google isn't enabled, email sign-in still
   works and the Google button shows Supabase's error.
4. **Vercel env vars** (Project → Settings → Environment Variables,
   all four — the two `VITE_` ones are public, the other two are
   server-only; never put the `service_role` key anywhere):

   | Variable | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | Supabase project URL |
   | `VITE_SUPABASE_ANON_KEY` | Supabase anon (public) key |
   | `SUPABASE_URL` | Same project URL |
   | `SUPABASE_ANON_KEY` | Same anon key |

5. **Redeploy** (a push to `main`, or Redeploy in Vercel). Then
   verify: open the live site → Account → create an account →
   sign in → "Import my local maps" → the maps appear in Supabase
   (Table Editor → `reflow_maps`, filtered to your user).

## Using accounts in the app

- Header → **Account**. Signed out: email/password sign up or sign
  in, or Continue with Google.
- **Signing in uploads nothing.** Your maps stay local until you
  click **Import my local maps**. Import copies local maps into
  your private cloud space and never overwrites a cloud map — an id
  that already exists in the cloud is skipped and reported.
- **Load my cloud maps** copies cloud maps you don't already have
  into this browser's library.
- **Copy my MCP token** copies your current Supabase session token
  for your own Claude config (below). It expires with your session;
  signing out revokes it. Never share it with anyone.
- Sign out any time — your local maps stay in the browser.

## Connecting Claude (custom connector — test this first)

The hosted endpoint is `POST https://<your-app>/api/mcp`
(`GET` on the same URL returns server info, for a health check).
It needs `Authorization: Bearer <your Reflow access token>`.

**Claude Code** (in any folder — no repo clone needed):

```bash
claude mcp add --transport http --scope user \
  --header "Authorization: Bearer <paste your token from the Account panel>" \
  reflow https://<your-app>/api/mcp
```

Then ask: `list my Reflow maps`, `audit the client onboarding map`.

**Claude Desktop** — Settings → Developer → Edit Config
(`claude_desktop_config.json`), add:

```json
{
  "mcpServers": {
    "reflow": {
      "type": "http",
      "url": "https://<your-app>/api/mcp",
      "headers": { "Authorization": "Bearer <paste your token>" }
    }
  }
}
```

Restart Claude Desktop. The token expires with your Reflow session,
so you will need to paste a fresh one after signing in again — that
is the known rough edge until the OAuth flow lands.

**claude.ai web / one-click Connect:** not yet. The web directory
flow needs a full OAuth authorization server (Claude signs the user
in through Reflow and gets its own token). The hosted endpoint is
built for that — the OAuth server is the next piece, and the
Connectors Directory is deliberately NOT submitted yet.

## Create a process from nothing (v0.6.0)

Claude can draft a whole new map, not just edit existing ones, with
the same write-with-approval pattern (`reflow.propose_create_map`).
Example prompt for Claude:

```text
Create a new Reflow map called "Vendor Payout" from this SOP:
1. Sales signs the agreement in DocuSign (30 min, outputs signed agreement)
2. Finance pays the client 100,000 by bank transfer (30 min, needs signed agreement)
Draft the steps, audit the draft, and stage it as a proposal — don't save it yet.
```

Claude drafts the steps, runs the real audit, and stages the draft.
There is no before map, so the proposal reports `before: null` and
the draft's own health — the SOP above scores **57/100 with 2
errors** (ungated $100,000 payment), so Claude should flag that
before you approve. A gated draft scores 86/100.

**Preview it in Reflow first.** The proposal returns a
`previewHash`; Claude gives you the link
`<app origin>/#d=<previewHash>`. Opening it shows the draft as a
full timeline in Reflow — cards, flow, arrows, audit score — under a
"Draft preview — not saved yet" banner. Nothing is stored until you
hit **Save draft** in the app or say "yes, apply it" in chat.
Discard it (or close the tab) and it is gone. Say "no" in chat and
the draft is dropped, nothing ever saved. Full flow and rules:
`src/ai/MCP.md` → "Create a process from nothing".

## Updates — how easy is it?

Server-side by design, so a deploy updates everyone at once:

- **Tool changes / bug fixes / new tools:** push to GitHub `main` →
  Vercel auto-deploys → live on the user's next Claude session.
  Nobody reinstalls anything, nobody pulls the repo, nobody's maps
  are touched.
- **Listing metadata** (directory name, description, icon): edit in
  the Claude developer portal (`claude.ai/directory/manage`) when
  listed; that is the only part that goes through the portal.
- **Removing a tool:** deploy the change; Claude's next session
  lists the new tool set. Existing proposals in Supabase are
  unaffected.

## Security model (the short version)

- Every map and proposal row carries `owner_id`. RLS policies:
  owners can do everything to their own rows; anyone can *read* a
  row whose `is_public = true` (off by default, per-map, explicit).
  Proposals are never public.
- The MCP endpoint verifies the Bearer token with
  `supabase.auth.getUser(token)` on every call, and the Supabase
  client it uses carries that token, so RLS sees the caller as that
  user. Code-level owner filters are a second layer, not the only one.
- Write-with-approval still applies hosted: no direct mutation
  tools exist. Proposals stage, `approve_proposal` is the only
  writer, and it re-audits and refuses stale proposals.
- Tokens are Supabase session tokens: short-lived, revocable by
  signing out. No Reflow password or API key is stored in the repo.

## Costs (list prices, Dec 2026 — verify before budgeting)

- Vercel Hobby: $0 (personal/non-commercial only). As a product:
  Pro is $20/month per deploying seat, including $20 of usage credit.
- Supabase Free: $0 (500 MB DB, 50k monthly users; projects pause
  after a week idle — not for launch). Pro: $25/month (8 GB, 100k
  users, no pausing, daily backups).
- Realistic launch total: ~$45/month (Vercel Pro + Supabase Pro).
  The MCP endpoint runs inside that — no separate server bill.
  Users bring their own Claude/ChatGPT subscription; Reflow pays
  nothing per AI call.

## Verification checklist (run after setup)

- [ ] `npm test` — 137/137 (includes RLS isolation with a fake db,
      auth gating, and the HTTP end-to-end test).
- [ ] `npm run build` passes; `npm run mcp:build` passes.
- [ ] Live site returns HTTP 200; Account → sign up → sign in works.
- [ ] Import local maps → rows appear in Supabase, owned by you.
- [ ] `curl https://<your-app>/api/mcp` → 200 with server info.
- [ ] `curl -X POST https://<your-app>/api/mcp` with no token → 401.
- [ ] Claude Code custom connector: `list my Reflow maps` works;
      a second account cannot see the first account's private map.
- [ ] Create-from-nothing: propose → approve saves a new owned map;
      reject drops the draft.
