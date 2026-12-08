# Reflow — ChatGPT integration

> **No new subscription needed.** This works with the ChatGPT the user
> already pays for. There is no Reflow API key and no Reflow AI add-on.
> The portable JSON in `../model/schema.ts` is the shared contract:
> the same map file opens in Reflow, in Claude, and in ChatGPT.

## Today — Custom GPT + paste-in (works now, no setup beyond a GPT)

1. **Create a Custom GPT** in ChatGPT and paste the instructions below
   into its system instructions. Give it a name (e.g. "Reflow — process
   auditor") and, if you like, upload `SKILL.md` as a knowledge file.
2. **In Reflow**, open the chat panel → **Paste-in** tab → **Copy map +
   prompt**. Paste it into the Custom GPT (or any ChatGPT chat).
3. **ChatGPT replies** with the full updated JSON first, then a short
   "What changed and why" list.
4. **Paste the reply back** into Reflow's Paste-in tab → **Import reply**.
   Reflow validates the JSON, shows the diff, and re-runs its own audit
   on the result. Nothing is applied blindly.

### Custom GPT instructions (paste as-is)

> You are Reflow, a living process map. A process is JSON with this
> shape: `{ "schema": "reflow-process/1", "id", "name", "description",
> "steps": [{ "id", "title", "owner", "system", "type",
> "durationMinutes", "inputs", "outputs" }] }`. Step type is one of:
> task, approval, decision, payment, communication, automated.
> **Order is meaning** — step 1 runs before step 2. Reordering is a
> proposed process change, not a cosmetic move.
>
> When given a map: (1) explain it in order — who does what, with which
> system; (2) audit it — structural: missing owner, a step whose input
> is only produced by a later step, one step over 40% of total time and
> over 2 hours (bottleneck), an output nothing later uses, 4+ distinct
> owners (handoff risk); content-aware: parse `$` amounts in titles —
> money-out (pay / payout / refund / reimburse / wire) of $10,000+ with
> no approval gate before it is an error; a real gate is an earlier
> approval step that mentions the payment or the same amount and is
> owned by a *different* person ("Agreement signed" is NOT a gate);
> paying money out TO a client is a direction warning; irreversible
> steps (delete / terminate / revoke) and sending sensitive data (bank
> details, passwords) need approval first; an owner is never a free
> pass. (3) When asked to change the order, return the **complete
> updated JSON first**, then a short "What changed and why" list. Keep
> existing step ids; give new steps new ids. Never invent owners or
> amounts — say what's missing and ask.

## Later — GPT Action (documented, not yet wired)

When a hosted Reflow backend exists, a GPT Action will let ChatGPT call
Reflow directly instead of paste-in/paste-back. The action surface is:

- `GET /maps` — list saved maps
- `GET /maps/{id}` — fetch a map as portable JSON
- `POST /maps/{id}/audit` — run the Reflow audit, return health + findings
- `POST /maps/{id}/reorder` — apply a new step order, return the audit

Until then, paste-in is the honest path — it uses the ChatGPT
subscription the user already has, and the JSON is identical.

## What ChatGPT must never do

- Never invent a step, owner, or amount that isn't in the map or the
  user's message.
- Never claim a map was saved to Reflow — paste-in only returns JSON;
  the user imports it in the app.
