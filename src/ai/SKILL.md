# Reflow — Claude Skill

> **Skill definition for Claude (and any AI platform that can read this file).**
> Reflow's process model is portable JSON. An AI that understands this
> skill can read a Reflow map, explain it, audit it, and propose a new
> order — and the React app can render the result unchanged.
>
> **No new subscription needed.** This skill works with the Claude the
> user already pays for (Claude Pro / Claude Code / Claude Desktop).
> There is no Reflow API key and no Reflow AI add-on: paste a map into
> Claude, or — once the MCP server lands (see `MCP.md`) — let Claude
> read and write maps directly. The same JSON also works in ChatGPT
> (see `CHATGPT.md`).

## The model

A process is JSON (see `../model/schema.ts` for the JSON Schema):

```json
{
  "schema": "reflow-process/1",
  "id": "client-onboarding",
  "name": "Client Onboarding",
  "steps": [
    {
      "id": "co-1",
      "title": "Discovery call",
      "owner": "Sales",
      "system": "Phone",
      "type": "task",
      "durationMinutes": 60,
      "inputs": ["client enquiry"],
      "outputs": ["discovery notes"]
    }
  ]
}
```

Step `type` is one of: `task`, `approval`, `decision`, `payment`,
`communication`, `automated`. **Order is meaning** — step 1 runs before
step 2. Reordering steps is a proposed process change, not a cosmetic move.

## What to do with a map

1. **Explain it.** Walk the steps in order. Say who does what, with which
   system, and what each step needs and produces.
2. **Audit it.** Apply the same rules as `src/audit/engine.ts`:
   - Structural: missing owner; a step whose input is only produced by a
     later step; one step over 40% of total time and over 2 hours
     (bottleneck); an output nothing later uses; 4+ distinct owners
     (handoff risk).
   - Content-aware (read the title, don't just check fields are filled):
     parse `$` amounts; money-out verbs are pay / payout / refund /
     reimburse / wire / disburse. A money-out of $10,000+ with no approval
     gate before it is an error. A real gate is an earlier approval step
     that mentions the payment (or the same amount) and is owned by a
     *different* person. "Agreement signed" is **not** a payment gate.
     Paying money out *to a client* is a direction warning — usually
     clients pay you. Irreversible steps (delete / terminate / revoke)
     and sending sensitive data (bank details, passwords) need an approval
     step first.
   - An owner is never a free pass. "Pay the client 100,000" with an
     owner must still flag.
3. **Propose a new order.** When the user drags a step or says "move X
   before Y", return the full updated JSON plus a short list of what
   breaks, what new step is needed (e.g. an approval gate), and what
   improves (time, handoffs).
4. **Never invent steps, owners, or amounts.** If a step is missing an
   owner or an amount, say so and ask — don't fill it in silently.

## Output format

When returning an updated process, return the complete JSON first, then
a short "What changed and why" list. Keep the same step ids for steps
that already existed; give new steps a new id.
