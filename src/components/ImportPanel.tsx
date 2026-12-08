import { useState } from 'react'
import type { Process } from '../model/types'
import { docToProcess } from '../ai/importDoc'
import { processFromJson } from '../model/schema'

interface Props {
  onLoad: (process: Process) => void
  onClose: () => void
}

export default function ImportPanel({ onLoad, onClose }: Props) {
  const [text, setText] = useState('')
  const [result, setResult] = useState<{ process: Process; skipped: string[]; guessedOwners: number } | null>(null)
  const [error, setError] = useState('')
  const [fileName, setFileName] = useState('')

  const buildFromDoc = () => {
    setError('')
    const out = docToProcess(text, 'Imported process')
    if (out.process.steps.length === 0) {
      setError('No steps found — paste numbered or bulleted steps, one per line.')
      return
    }
    setResult(out)
  }

  const importJsonFile = async (file: File) => {
    setError('')
    setFileName(file.name)
    try {
      const raw = await file.text()
      onLoad(processFromJson(raw))
      onClose()
    } catch {
      setError(`"${file.name}" is not a Reflow process JSON file.`)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/60 p-4" onClick={onClose}>
      <div className="mt-10 w-full max-w-lg rounded-none border-2 border-ink bg-card p-5 shadow-[4px_4px_0_#000000]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-wide">Import a process</h2>
            <p className="mt-1 text-xs text-ink-soft">Paste an SOP or a list of steps — Reflow builds a draggable map from it. Owners and systems are guessed from keywords where the text gives a clue, and left blank otherwise.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close import" className="rounded-none border border-line px-2 py-1 text-sm">✕</button>
        </div>

        <textarea
          className="mt-4 w-full rounded-none border-2 border-ink bg-paper px-3 py-2 font-mono text-xs leading-relaxed"
          rows={7}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'1. Discovery call (Sales, 60 min)\n2. Send proposal by email\n3. Agreement signed in DocuSign\n4. Collect payment via Stripe\n5. Provision account'}
          aria-label="Paste SOP text"
        />
        {error && <p className="mt-2 rounded-none bg-danger/10 p-2 text-xs text-danger">{error}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={buildFromDoc} className="rounded-none bg-signal px-4 py-1.5 text-sm font-bold text-[#0E1113] shadow-[2px_2px_0_#000000]">Build map from text</button>
          <label className="cursor-pointer rounded-none border border-ink bg-paper px-3 py-1.5 text-xs font-semibold">
            Import JSON file
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void importJsonFile(f)
              }}
            />
          </label>
          {fileName && <span className="self-center font-mono text-[11px] text-ink-soft">{fileName}</span>}
        </div>

        {result && (
          <div className="mt-3 rounded-none border border-line bg-paper p-3 text-sm">
            <p className="font-bold">{result.process.steps.length} steps parsed · {result.guessedOwners} owners guessed</p>
            <ol className="mt-2 list-decimal pl-5 text-xs leading-relaxed">
              {result.process.steps.map((s) => (
                <li key={s.id}>
                  {s.title} <span className="font-mono text-ink-soft">— {s.owner || 'no owner'} · {s.system} · {s.type} · {s.durationMinutes} min</span>
                </li>
              ))}
            </ol>
            {result.skipped.length > 0 && <p className="mt-2 text-xs text-ink-soft">Skipped as headings: {result.skipped.join(' · ')}</p>}
            <button
              type="button"
              onClick={() => {
                onLoad(result.process)
                onClose()
              }}
              className="mt-3 rounded-none bg-pine px-4 py-1.5 text-xs font-bold text-[#0E1113]"
            >
              Load this map
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
