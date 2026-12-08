import { useState } from 'react'
import type { Process } from '../model/types'
import { processToJson } from '../model/schema'
import { CLAUDE_AUDIT_PROMPT } from '../ai/prompts'
import { applyChat, type ChatOutcome } from '../ai/chat'
import { diffProcesses, extractProcessFromReply, type MapDiff } from '../ai/pasteback'

interface Message {
  role: 'user' | 'reflow'
  text: string
}

type Mode = 'local' | 'paste' | 'connected'

interface Props {
  process: Process
  onChatApplied: (outcome: ChatOutcome) => void
  onLoadProcess: (process: Process) => void
}

const SUGGESTIONS = [
  'Move Collect payment before Provision account',
  'Add an approval step before Pay the client 100,000',
  'What breaks if I delete step 3?',
  'Who owns step 2?',
  'How healthy is this process?',
]

export default function ChatPanel({ process, onChatApplied, onLoadProcess }: Props) {
  const [mode, setMode] = useState<Mode>('local')
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'reflow',
      text: 'Local assistant — no key, works offline. I move, add, delete and audit steps, and I simulate "what breaks if…" before anything changes. For a real Claude or ChatGPT read, use the Paste-in tab.',
    },
  ])
  const [input, setInput] = useState('')
  const [copied, setCopied] = useState('')
  const [replyText, setReplyText] = useState('')
  const [pasteError, setPasteError] = useState('')
  const [pasteDiff, setPasteDiff] = useState<{ process: Process; diff: MapDiff } | null>(null)

  const send = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const outcome = applyChat(process, trimmed)
    setMessages((m) => [...m, { role: 'user', text: trimmed }, { role: 'reflow', text: outcome.reply }])
    setInput('')
    if (outcome.applied) onChatApplied(outcome)
  }

  const copy = async (label: string, text: string) => {
    await navigator.clipboard.writeText(text)
    setCopied(label)
    setTimeout(() => setCopied(''), 1500)
  }

  const importReply = () => {
    setPasteError('')
    setPasteDiff(null)
    try {
      const next = extractProcessFromReply(replyText)
      setPasteDiff({ process: next, diff: diffProcesses(process, next) })
    } catch (e) {
      setPasteError(e instanceof Error ? e.message : 'Could not read a process from that reply.')
    }
  }

  const prompt = CLAUDE_AUDIT_PROMPT(process.name, processToJson(process))

  return (
    <section className="rounded-none border-2 border-ink bg-card p-4 shadow-[2px_2px_0_#000000]">
      <h2 className="font-display text-base font-bold uppercase tracking-wide">AI chat</h2>
      <p className="mt-0.5 text-xs text-ink-soft">
        Works with the Claude and ChatGPT you already pay for. No Reflow AI subscription, no API key stored here.
      </p>

      <div className="mt-3 flex gap-1" role="tablist" aria-label="AI chat mode">
        {(
          [
            ['local', 'Local'],
            ['paste', 'Paste-in'],
            ['connected', 'Connected'],
          ] as [Mode, string][]
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={`rounded-none px-3 py-1.5 text-xs font-semibold ${
              mode === m ? 'bg-ink text-paper' : 'bg-paper text-ink-soft ring-1 ring-line'
            }`}
          >
            {label}
            {m === 'connected' ? ' · soon' : ''}
          </button>
        ))}
      </div>

      {mode === 'local' && (
        <div className="mt-3">
          <div className="flex max-h-72 flex-col gap-2 overflow-y-auto rounded-none border border-line bg-paper p-3">
            {messages.map((msg, i) => (
              <div key={i} className={`max-w-[92%] whitespace-pre-wrap rounded-none px-3 py-2 text-sm leading-relaxed ${msg.role === 'user' ? 'self-end bg-ink text-paper' : 'self-start border border-line bg-card text-ink'}`}>
                {msg.text}
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" onClick={() => send(s)} className="rounded-none border border-line bg-paper px-2.5 py-1 text-[11px] text-ink-soft hover:border-ink hover:text-ink">
                {s}
              </button>
            ))}
          </div>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              send(input)
            }}
          >
            <input
              className="min-w-0 flex-1 rounded-none border-2 border-ink bg-paper px-3 py-2 text-sm"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Try "move payment before contract"…'
              aria-label="Ask the local assistant"
            />
            <button type="submit" className="rounded-none bg-signal px-4 py-2 text-sm font-bold text-[#0E1113] shadow-[2px_2px_0_#000000]">Send</button>
          </form>
          <p className="mt-2 text-[11px] text-ink-soft">
            Local mode parses commands and runs the same audit engine as the canvas. It never calls an AI service.
          </p>
        </div>
      )}

      {mode === 'paste' && (
        <div className="mt-3 flex flex-col gap-2 text-sm">
          <p className="text-xs leading-relaxed text-ink-soft">
            <strong className="text-ink">1.</strong> Copy the map + prompt, paste it into your Claude or ChatGPT chat.
            <strong className="text-ink"> 2.</strong> Paste their reply back below and import it — Reflow validates the JSON, shows the diff, and re-audits it.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => copy('prompt', prompt)} className="rounded-none bg-ink px-3 py-1.5 text-xs font-bold text-paper">
              {copied === 'prompt' ? 'Copied ✓' : 'Copy map + prompt'}
            </button>
            <button type="button" onClick={() => copy('json', processToJson(process))} className="rounded-none border border-ink bg-paper px-3 py-1.5 text-xs font-semibold">
              {copied === 'json' ? 'Copied ✓' : 'Copy JSON only'}
            </button>
          </div>
          <label className="block text-xs font-semibold text-ink-soft">
            Paste Claude / ChatGPT's reply here
            <textarea
              className="mt-1 w-full rounded-none border-2 border-ink bg-paper px-2 py-1.5 font-mono text-xs"
              rows={5}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="```json
{ ...updated process... }
```"
            />
          </label>
          {pasteError && <p className="rounded-none bg-danger/10 p-2 text-xs text-danger">{pasteError}</p>}
          <button type="button" onClick={importReply} className="self-start rounded-none bg-signal px-3 py-1.5 text-xs font-bold text-[#0E1113] shadow-[2px_2px_0_#000000]">
            Read reply &amp; show diff
          </button>
          {pasteDiff && (
            <div className="rounded-none border border-line bg-paper p-3 text-xs leading-relaxed">
              <p className="font-bold">Diff vs current map</p>
              <p>Added: {pasteDiff.diff.added.length ? pasteDiff.diff.added.join(', ') : '—'}</p>
              <p>Removed: {pasteDiff.diff.removed.length ? pasteDiff.diff.removed.join(', ') : '—'}</p>
              <p>Moved: {pasteDiff.diff.moved.length ? pasteDiff.diff.moved.join(', ') : '—'}</p>
              <button
                type="button"
                onClick={() => {
                  onLoadProcess(pasteDiff.process)
                  setPasteDiff(null)
                  setReplyText('')
                }}
                className="mt-2 rounded-none bg-pine px-3 py-1.5 text-xs font-bold text-[#0E1113]"
              >
                Apply this version to the canvas
              </button>
            </div>
          )}
        </div>
      )}

      {mode === 'connected' && (
        <div className="mt-3 rounded-none border border-dashed border-line bg-paper p-3 text-sm leading-relaxed">
          <p className="font-bold">Connected mode — coming next, not live yet.</p>
          <p className="mt-1 text-xs text-ink-soft">
            This is where Claude (via MCP) and ChatGPT (via a GPT Action) will read and write your maps directly — still using the subscriptions you
            already pay for, still no Reflow AI key. The contract is written up in <code className="font-mono">src/ai/MCP.md</code> and{' '}
            <code className="font-mono">src/ai/CHATGPT.md</code>. Until then, Local and Paste-in are the real paths — nothing here is faked as a live connection.
          </p>
        </div>
      )}
    </section>
  )
}
