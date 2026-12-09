import { useState } from 'react'
import type { Process } from '../model/types'
import { processToJson } from '../model/schema'
import { CLAUDE_AUDIT_PROMPT, sopDraft } from '../ai/prompts'
import { downloadText } from '../library/store'

export default function ExportPanel({ process }: { process: Process }) {
  const [tab, setTab] = useState<'json' | 'claude' | 'sop'>('claude')
  const [copied, setCopied] = useState(false)
  const json = processToJson(process)
  const prompt = CLAUDE_AUDIT_PROMPT(process.name, json)
  const sop = sopDraft(process.name, process.steps)
  const text = tab === 'json' ? json : tab === 'claude' ? prompt : sop

  const copy = async () => {
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <section className="rounded-none border-2 border-ink bg-card p-4 shadow-[2px_2px_0_#000000]">
      <h2 className="font-display text-base font-bold uppercase tracking-wide">Export — take it to an AI</h2>
      <p className="mt-0.5 text-xs text-ink-soft">Same portable JSON for Claude, ChatGPT and Reflow. No lock-in.</p>
      <p className="mt-0.5 text-xs text-ink-soft">To let Claude see this map in connected mode, download the JSON and save it into the repo&apos;s <span className="font-mono">maps/</span> folder — see <span className="font-mono">maps/README.md</span>.</p>
      <div className="mt-2 flex gap-1">
        {(['claude', 'json', 'sop'] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-none px-3 py-1 text-xs font-semibold ${tab === t ? 'bg-ink text-paper' : 'bg-paper text-ink-soft ring-1 ring-line'}`}>
            {t === 'claude' ? 'Claude prompt' : t === 'json' ? 'Process JSON' : 'SOP draft'}
          </button>
        ))}
      </div>
      <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-none bg-ink p-3 font-mono text-[11px] leading-relaxed text-paper">{text}</pre>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={copy} className="rounded-none bg-ink px-3 py-1.5 text-xs font-bold text-paper">{copied ? 'Copied ✓' : 'Copy'}</button>
        <button type="button" onClick={() => downloadText(`${process.id}.${tab === 'json' ? 'json' : 'txt'}`, text)} className="rounded-none border border-ink bg-paper px-3 py-1.5 text-xs font-semibold">Download</button>
      </div>
    </section>
  )
}
