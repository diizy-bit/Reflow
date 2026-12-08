import { useState } from 'react'
import type { Process } from '../model/types'
import { newStep, stepFromLine } from '../model/types'

interface Props {
  onLoad: (process: Process) => void
}

export default function LoadProcess({ onLoad }: Props) {
  const [text, setText] = useState('')

  const load = () => {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
    if (lines.length === 0) return
    onLoad({
      id: 'my-process',
      name: 'My Process',
      description: 'Pasted in from text — one step per line.',
      steps: lines.map((line, i) => stepFromLine(line, i)),
    })
    setText('')
  }

  const blank = () => {
    onLoad({ id: 'my-process', name: 'My Process', description: 'Blank process.', steps: [newStep(0)] })
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-bold text-slate-900">Load your own process</h2>
      <p className="mt-1 text-xs text-slate-500">Paste steps one per line — Reflow builds a draggable map from them. Give steps owners and amounts in the inspector to see the smart audit work.</p>
      <textarea
        className="mt-2 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'Discovery call\nSend proposal\nPay the client 100,000'}
      />
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={load} className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white">Build map from text</button>
        <button type="button" onClick={blank} className="rounded bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700">Start blank</button>
      </div>
    </section>
  )
}
