import { useState } from 'react'
import type { Process } from '../model/types'
import { processToJson } from '../model/schema'
import { downloadText, encodeShareUrl, loadLibrary, saveLibrary, type SavedMap } from '../library/store'

interface Props {
  process: Process
  onLoad: (process: Process) => void
  onClose: () => void
}

export default function LibraryPanel({ process, onLoad, onClose }: Props) {
  const [maps, setMaps] = useState<SavedMap[]>(() => loadLibrary())
  const [name, setName] = useState(process.name)
  const [shareUrl, setShareUrl] = useState('')
  const [copied, setCopied] = useState(false)

  const persist = (next: SavedMap[]) => {
    setMaps(next)
    saveLibrary(next)
  }

  const saveCurrent = () => {
    const trimmed = name.trim() || process.name
    const entry: SavedMap = {
      id: `map-${Date.now().toString(36)}`,
      name: trimmed,
      process: JSON.parse(JSON.stringify(process)) as Process,
      updatedAt: new Date().toISOString(),
    }
    persist([entry, ...maps])
  }

  const share = async () => {
    const url = encodeShareUrl(process, window.location.href)
    setShareUrl(url)
    await navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/60 p-4 [padding-top:max(1rem,env(safe-area-inset-top,1rem))] [padding-bottom:max(1rem,env(safe-area-inset-bottom,1rem))]" onClick={onClose}>
      <div className="my-auto max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-none border-2 border-ink bg-card p-5 shadow-[4px_4px_0_#000000]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-wide">Map library</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close library" className="rounded-none border border-line px-2 py-1 text-sm">✕</button>
        </div>

        <div className="mt-4 flex gap-2">
          <input
            className="min-w-0 flex-1 rounded-none border-2 border-ink bg-paper px-3 py-2 text-sm"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Name for this map"
          />
          <button type="button" onClick={saveCurrent} className="rounded-none bg-signal px-4 py-2 text-sm font-bold text-ink shadow-[2px_2px_0_#000000]">Save current map</button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={share} className="rounded-none bg-ink px-3 py-1.5 text-xs font-bold text-paper">
            {copied ? 'Share link copied ✓' : 'Copy share link'}
          </button>
          <button type="button" onClick={() => downloadText(`${process.id}.reflow.json`, processToJson(process), 'application/json')} className="rounded-none border border-ink bg-paper px-3 py-1.5 text-xs font-semibold">
            Download JSON
          </button>
        </div>
        {shareUrl && (
          <p className="mt-2 break-all rounded-none bg-paper p-2 font-mono text-[11px] text-ink-soft">
            Share link — opening it loads this exact map: {shareUrl}
          </p>
        )}

        {maps.length === 0 ? (
          <p className="mt-4 rounded-none border border-dashed border-line bg-paper p-3 text-sm text-ink-soft">No saved maps yet. Save the current one above and it will live here.</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-2">
            {maps.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 rounded-none border border-line bg-paper px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{m.name}</p>
                  <p className="font-mono text-[11px] text-ink-soft">{m.process.steps.length} steps · saved {new Date(m.updatedAt).toLocaleString()}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button type="button" onClick={() => { onLoad(m.process); onClose() }} className="rounded-none bg-ink px-2 py-1 text-xs font-bold text-paper">Open</button>
                  <button
                    type="button"
                    onClick={() => persist([{ ...m, id: `map-${Date.now().toString(36)}`, name: `${m.name} (copy)`, updatedAt: new Date().toISOString() }, ...maps])}
                    className="rounded-none border border-line bg-card px-2 py-1 text-xs"
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = prompt('Rename map', m.name)
                      if (next) persist(maps.map((x) => (x.id === m.id ? { ...x, name: next, updatedAt: new Date().toISOString() } : x)))
                    }}
                    className="rounded-none border border-line bg-card px-2 py-1 text-xs"
                  >
                    Rename
                  </button>
                  <button type="button" onClick={() => persist(maps.filter((x) => x.id !== m.id))} className="rounded-none border border-line bg-card px-2 py-1 text-xs text-danger">Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
