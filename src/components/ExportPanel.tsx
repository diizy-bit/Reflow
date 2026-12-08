import { useState } from 'react'
import type { Process } from '../model/types'
import { processToJson } from '../model/schema'
import { CLAUDE_AUDIT_PROMPT, sopDraft } from '../ai/prompts'

function download(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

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
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-bold text-slate-900">Export — take it to an AI</h2>
      <div className="mt-2 flex gap-1">
        {(['claude', 'json', 'sop'] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`rounded px-3 py-1 text-xs font-medium ${tab === t ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}>
            {t === 'claude' ? 'Claude prompt' : t === 'json' ? 'Process JSON' : 'SOP draft'}
          </button>
        ))}
      </div>
      <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">{text}</pre>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={copy} className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white">{copied ? 'Copied ✓' : 'Copy'}</button>
        <button type="button" onClick={() => download(`${process.id}.${tab === 'json' ? 'json' : 'txt'}`, text)} className="rounded bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700">Download</button>
      </div>
    </section>
  )
}
