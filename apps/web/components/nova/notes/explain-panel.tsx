'use client'

// Explain into my notes (Dec 2026): Nova writes a study note, shown here as
// it is written, and added to the note only when the learner says so: as a
// new Nova section, or in place of the Nova section it rewrites. What goes in
// is ordinary note text (headings, lists, tables, callouts, code, maths,
// diagrams and interactive blocks), editable afterwards like anything else.

import { useEffect, useRef, useState } from 'react'
import { Loader2, Sparkles, X } from 'lucide-react'
import type { ExplainAction, ExplainResponse } from '@repo/api/nova/product/note-explain'
import { streamPost } from '../stream-post'
import { NovaMarkdown } from '../markdown/nova-markdown'
export { sectionMarkdown } from './explain-section'

export type ExplainJob = {
  action: ExplainAction
  passage?: string
  focus?: string
  // A rewrite: the Nova section it replaces, [at, to) in the note's text, and its text.
  replace?: { at: number; to: number; section: string }
}

export const ACTION_LABEL: Record<ExplainAction, string> = {
  write: 'Explain into my notes', regenerate: 'Regenerate section', simpler: 'Simpler', deeper: 'Go deeper', example: 'Add an example', diagram: 'Add a diagram',
}

export function ExplainPanel({ noteId, job, onClose, onAdd }: {
  noteId: string
  job: ExplainJob
  onClose: () => void
  // The callout to put in the note (and where: the section it replaces, or the end).
  onAdd: (callout: string, replace: ExplainJob['replace']) => Promise<boolean>
}) {
  const [live, setLive] = useState('')
  const [result, setResult] = useState<ExplainResponse | null>(null)
  const [adding, setAdding] = useState(false)
  const abort = useRef<AbortController | null>(null)

  useEffect(() => {
    const ctl = new AbortController()
    abort.current = ctl
    setLive(''); setResult(null)
    void streamPost<ExplainResponse>(`/api/nova/notes/${encodeURIComponent(noteId)}/explain`, {
      action: job.action, passage: job.passage, focus: job.focus, section: job.replace?.section,
    }, { signal: ctl.signal, onText: setLive }).then(r => {
      if (ctl.signal.aborted) return
      setResult('ok' in r && r.ok ? r : { ok: false, error: 'unavailable', message: 'message' in r && typeof r.message === 'string' ? r.message : 'That didn\'t work. Try again.' })
    })
    return () => ctl.abort()
  }, [noteId, job])

  const done = result?.ok ? result : null
  const shown = done ? `## ${done.title}\n\n${done.markdown}` : live
  const add = async () => {
    if (!done) return
    setAdding(true)
    const ok = await onAdd(done.callout, job.replace)
    setAdding(false)
    if (ok) onClose()
  }

  return (
    <div className="fixed inset-0 z-60 flex justify-end bg-black/40" role="dialog" aria-modal aria-label={ACTION_LABEL[job.action]} data-explain-panel>
      <div className="kivo-note-surface flex h-full w-full max-w-2xl flex-col bg-background shadow-2xl">
        <header className="flex items-center gap-2 border-b border-white/8 px-5 py-3">
          <Sparkles aria-hidden className="size-4 text-nova-ink" />
          <p className="flex-1 text-sm font-semibold">{ACTION_LABEL[job.action]}</p>
          <button type="button" onClick={() => { abort.current?.abort(); onClose() }} aria-label="Close" className="rounded-md p-1.5 text-foreground/60 hover:text-foreground"><X className="size-4" /></button>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5" data-explain-body>
          {!shown && !result && <p className="flex items-center gap-2 text-sm text-foreground/60"><Loader2 className="size-4 animate-spin" /> Nova is reading your note…</p>}
          {shown && <NovaMarkdown text={shown} streaming={!result} />}
          {result && !result.ok && <p role="alert" className="mt-4 text-sm text-red-400">{result.message}</p>}
        </div>
        <footer className="flex items-center gap-3 border-t border-white/8 px-5 py-3">
          <p className="flex-1 text-xs text-subtle">{done ? (job.replace ? 'Replaces the section Nova wrote. You can edit it after.' : 'Added at the end of the note as a section from Nova. You can edit it after.') : result ? '' : 'Writing… nothing is added until you say so.'}</p>
          <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-sm text-foreground/70 hover:text-foreground">Discard</button>
          <button type="button" disabled={!done || adding} onClick={() => void add()} className="inline-flex h-9 items-center gap-2 rounded-lg bg-action px-4 text-sm font-semibold text-action-foreground disabled:opacity-50" data-explain-add>
            {adding && <Loader2 className="size-4 animate-spin" />}{job.replace ? 'Replace section' : 'Add to note'}
          </button>
        </footer>
      </div>
    </div>
  )
}

// Under each Nova section in the note: ask for it again, another way.
export function NovaSectionBar({ onAsk }: { onAsk: (action: ExplainAction) => void }) {
  const actions: ExplainAction[] = ['regenerate', 'simpler', 'deeper', 'example', 'diagram']
  return (
    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-current/10 pt-2.5" data-nova-section-actions>
      {actions.map(a => (
        <button key={a} type="button" onClick={() => onAsk(a)} className="rounded-full border border-current/15 px-2.5 py-1 font-sans text-[11px] font-medium opacity-80 transition-opacity hover:opacity-100" data-nova-action={a}>{ACTION_LABEL[a]}</button>
      ))}
    </div>
  )
}

