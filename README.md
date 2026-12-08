# Reflow

**A living, draggable process map. Drag steps around and Reflow works out what breaks.**

Most process maps are pictures. They go stale the moment the work changes,
and they can't tell you that you just broke your own workflow. Reflow is
different: the map *is* the process. Reorder a step and the audit, the SOP
and the export update with it.

## The core loop

1. **Describe a process** — paste steps one-per-line, load a sample, or paste
   in an SOP and let an AI build the first version (see `src/ai/SKILL.md`).
2. **See it as a map** — draggable steps with owner, system, type, duration,
   inputs and outputs. Drag works with mouse *and* touch (`@dnd-kit`,
   pointer-based — not HTML5 drag, which fails on phones).
3. **Drag a step, or add one** — the audit re-runs on the new order.
4. **Read what breaks** — a health score plus specific flags, not vibes.
5. **Approve it** — save a snapshot (a what-if version) and export the
   updated SOP and a Claude audit prompt from the same model.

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

Scoring: start at 100, each error −18, each warning −7, floor 0.

Verified reference cases (also unit-tested in
`src/audit/__tests__/engine.test.ts`):

- `"Pay the client 100,000"` with owner Finance → **57/100**, 2 errors
  (high-value money-out + money-out with no approval gate) + direction warning.
- Same step preceded by `"Approve payment of $100,000"` by a different
  owner → **86/100**, 0 errors.
- `"Collect payment"` → **100/100**, clean.

## Run it

```bash
npm install
npm run dev      # local dev server
npm run build    # typecheck + production build
npm test         # vitest — audit engine tests
```

Requires Node 20+.

## Project layout

```
src/
  model/       Portable process JSON schema — the single source of truth
               (step: id, title, owner, system, type, durationMinutes, inputs, outputs)
  audit/       Audit engine (structural + content-aware) + amount parsing + tests
  components/  Draggable canvas, step inspector, audit panel, snapshots,
               export panel, guided tests, load-your-own-process
  data/        Sample processes: Client Onboarding, Order Fulfillment, Content Approval
  ai/          SKILL.md — how Claude (or any AI) reads/writes the same JSON,
               plus the Claude audit prompt + SOP generator
```

## The AI-platform story

The process model is **portable JSON** — it is not locked to Claude.

- **Today:** export Process JSON + a ready-to-paste Claude audit prompt, or
  an SOP draft, from the Export panel. Any AI that can read the Skill in
  `src/ai/SKILL.md` can explain, audit and re-order a map.
- **Next — Claude Skill:** ship `src/ai/SKILL.md` as a real Skill so any
  Claude chat can read/write Reflow maps in the same schema.
- **Next — MCP server:** a server that stores maps, versions them, and
  exposes `list / get / reorder / audit` tools, so Claude Code and Claude
  Desktop can load a saved map and propose changes against it.
- **Later:** the same JSON works in ChatGPT (Custom GPT / Canvas) and
  Gemini — the model is the product, the AI host is interchangeable.

## Status

0.1.0 — working React app with the verified audit engine, three sample
processes, snapshots, guided tests and export. Private repo; not published.
