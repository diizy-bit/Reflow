# Reflow — demo script (2 minutes)

Live link: https://reflow-treys-projects-ed9dea7a.vercel.app

For Trey, on his phone, meeting the friend who gave the idea (runs AI consulting).
No computer needed — everything below is tap / drag on the phone. If the tour
pops up on first load, hit **Skip** — the tour is for later, the demo is 30 seconds.

## 0:00–0:20 — Open: "This is your world"

Open the link. The first map is **AI Consulting Engagement** — Discovery →
Proposal & SOW → Client signs → Approve payment → Pay subcontractor $100,000 →
Build → Review → Deploy → Collect final payment.

Say: *"This is a whole client engagement, not a diagram. Every step has an
owner, a system, and a time — and the audit on the right is live. Right now
it's 93 out of 100, with one warning: verify that $100,000 payment before it
goes out."*

## 0:20–0:50 — Drag: "Move the step. See what breaks."

Hold the drag handle (⠿) on **Pay subcontractor $100,000** and drag it up
above **Approve payment of $100,000**. Or tap the step, then the ↑ arrow.

Say: *"Now I'm paying a hundred grand before anyone approved it."*
Watch the audit: **93 → 39**, 3 errors — high-value money-out, no approval
gate, and it needs "payment approved" from a step that hasn't run yet.

## 0:50–1:10 — Optimize: "…and it fixes itself"

Hit **⚡ Optimize flow** (top of the screen).

Say: *"Same steps, new order only."* The audit goes **39 → 93**, approval
back before the payment, errors gone. Hit **Undo** if you want to show it
reversing — the before → after is listed under the button.

## 1:10–1:30 — Claude: "It works in your Claude, too"

One line, don't demo the whole thing live: *"Claude can do the same thing
through the Reflow connector — it reads your maps, audits them, and proposes
changes. Nothing applies until you approve it. And it can build a whole map
from scratch: you describe what you do, it drafts it, you see it visualized
here with its audit score, and it only saves when you say save."*

If they ask to see it: AI chat tab → **Connected** explains the setup.

## 1:30–2:00 — "Now upload one of yours" (30 seconds)

This is the beat that matters — his maps, not ours.

1. Tap **Import** (top of the screen, yellow button — or Views → Import).
2. Pick one of three ways:
   - **Paste steps one per line** — numbered, bulleted, or plain lines. Tap
     **Paste the sample** first to see the format, then replace it with his.
   - **Paste a Reflow JSON** — a process JSON, or a ```json block from Claude.
   - **Import file** — a `.json` Reflow map, or a `.txt` / `.md` SOP doc.
3. Hit **Build map from text**. He gets a preview first: step count, owners
   guessed, headings skipped and listed. Nothing loads until he hits
   **Load this map**.

What if the file is messy? Say it plainly: *"Messy is fine — headings get
skipped and listed, owners are guessed and shown in the preview, and you can
fix any step on the canvas after it loads. If it's not a Reflow JSON, it tells
you that instead of silently loading the wrong thing."*

## Close — the ask

*"What I want from you is one real process — the one you audit most often.
Give me that, I'll put it in Reflow, and next time you audit it you drag the
steps instead of re-explaining it to Claude."*

## If something goes wrong live

- **Tour covers the screen:** Skip, top right. It only auto-opens once.
- **A drag doesn't start on the phone:** hold the ⠿ handle for a beat, then
  drag — a quick swipe scrolls the page instead. The ↑ / ↓ arrows on a step
  do the same move with a tap.
- **Score doesn't move:** the audit only re-runs on a real reorder — check
  the step actually moved (the toast at the bottom says the new health).
- **Import shows "No steps found":** the paste needs one step per line —
  try **Paste the sample**, then swap in his text line by line.
