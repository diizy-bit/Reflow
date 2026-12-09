import { useState } from 'react'
import type { Process } from '../model/types'
import { docToProcess } from '../ai/importDoc'
import { extractProcessFromReply } from '../ai/pasteback'
import { processFromJson } from '../model/schema'

interface Props {
  onLoad: (process: Process) => void
  onClose: () => void
}

const IMPORT_SAMPLE = `1. Discovery call (Sales, 60 min)
2. Send proposal & SOW by email
3. Client signs SOW in DocuSign
4. Approve payment of $100,000 (Finance Director)
5. Pay subcontractor $100,000 via Bank
6. Build the AI solution (Engineering)
7. Review with client
8. Deploy & handover
9. Collect final payment via Stripe`

export default function ImportPanel({ onLoad, onClose }: Props) {
  const [text, setText] = useState('')
  const [result, setResult] = useState<{ process: Process; skipped: string[]; guessedOwners: number } | null>(null)
  const [error, setError] = useState('')
  const [fileName, setFileName] = useState('')

  const buildFromDoc = () => {
    setError('')
    setResult(null)
    // Pasted JSON? A Reflow process JSON (or a fenced ```json block
    // from Claude) is a map, not SOP lines — read it as a map.
    const trimmed = text.trim()
    if (trimmed.startsWith('{') || trimmed.startsWith('```')) {
      try {
        const process = extractProcessFromReply(trimmed)
        setResult({ process, skipped: [], guessedOwners: 0 })
        return
      } catch {
        setError('That looks like JSON, but Reflow could not read it as a process. Check it is a Reflow process JSON — or paste steps one per line instead.')
        return
      }
    }
    const out = docToProcess(text, 'Imported process')
    if (out.process.steps.length === 0) {
      setError('No steps found — paste numbered or bulleted steps, one per line.')
      return
    }
    setResult(out)
  }

  const importFile = async (file: File) => {
    setError('')
    setResult(null)
    setFileName(file.name)
    try {
      const raw = await file.text()
      if (file.name.toLowerCase().endsWith('.json')) {
        onLoad(processFromJson(raw))
        onClose()
        return
      }
      // .txt / .md SOP file: treat it as pasted doc text, show the
      // preview first so a messy file never silently becomes a map.
      setText(raw)
      const out = docToProcess(raw, file.name.replace(/\.(txt|md)$/i, ''))
      if (out.process.steps.length === 0) {
        setError(`"${file.name}" has no steps Reflow could read — paste numbered or bulleted steps, one per line.`)
        return
      }
      setResult(out)
    } catch {
      setError(`"${file.name}" is not a Reflow process JSON file.`)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/60 p-4 [padding-top:max(1rem,env(safe-area-inset-top,1rem))] [padding-bottom:max(1rem,env(safe-area-inset-bottom,1rem))]" onClick={onClose}>
      <div className="my-auto max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-none border-2 border-ink bg-card p-5 shadow-[4px_4px_0_#000000]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-wide">Import a process</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close import" className="rounded-none border border-line px-2 py-1 text-sm">✕</button>
        </div>

        <p className="mt-2 text-xs text-ink-soft">
          Three ways in: paste steps one per line (numbered, bulleted, or plain), paste a Reflow
          process JSON, or pick a file — .json for a Reflow map, .txt / .md for an SOP doc.
          Nothing loads until you preview it and hit “Load this map”. Messy files are reported,
          never silently swallowed: headings are skipped and listed, owners are guessed and shown.
        </p>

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
          <button type="button" onClick={buildFromDoc} className="min-h-11 rounded-none bg-signal px-4 py-1.5 text-sm font-bold text-ink shadow-[2px_2px_0_#000000]">Build map from text</button>
          <button
            type="button"
            onClick={() => {
              setText(IMPORT_SAMPLE)
              setError('')
              setResult(null)
            }}
            className="min-h-11 rounded-none border-2 border-ink bg-paper px-3 py-1.5 text-xs font-bold"
          >
            Paste the sample
          </button>
          <label className="flex min-h-11 cursor-pointer items-center rounded-none border border-ink bg-paper px-3 py-1.5 text-xs font-semibold">
            Import file (.json / .txt / .md)
            <input
              type="file"
              accept=".json,.txt,.md,application/json,text/plain,text/markdown"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void importFile(f)
                e.target.value = ''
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
              className="mt-3 rounded-none bg-pine px-4 py-1.5 text-xs font-bold text-ink"
            >
              Load this map
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
