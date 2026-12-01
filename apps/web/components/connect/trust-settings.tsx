'use client'

// What assistants may change without asking (29 Nov; connect/trust.ts), and
// the changes they made that way (connect/activity.ts), each with Undo.
// Settings apply to all assistants or to one; one assistant's own choice wins.

import { useCallback, useEffect, useState } from 'react'
import { Loader2, RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { since } from './assistants-model'

type Kind = 'note_edit' | 'note_delete' | 'restructure'
type Scope = 'all' | 'claude' | 'chatgpt' | 'other'
type Trust = Record<Kind, boolean>
type Activity = { id: string; client: string; action: Kind; op: string; title: string; createdAt: string; undoable: boolean; undoneAt: string | null }
type View = { scopes: Record<Scope, Trust>; own: Array<{ scope: Scope; action: Kind; allow: boolean }>; activity: Activity[] }

const ROWS: Array<{ kind: Kind; label: string; note: string }> = [
  { kind: 'note_edit', label: 'Edit a note', note: 'A version is saved first; Undo puts it back.' },
  { kind: 'note_delete', label: 'Delete a note', note: 'It goes to Recently deleted for 30 days.' },
  { kind: 'restructure', label: 'Move or rename notes and topics', note: 'Undo puts the name or filing back.' },
]
const SCOPES: Array<{ id: Scope; label: string }> = [{ id: 'all', label: 'All assistants' }, { id: 'claude', label: 'Claude' }, { id: 'chatgpt', label: 'ChatGPT' }]
const VERB: Record<string, string> = { replace_note_body: 'Rewrote', edit_note_text: 'Edited', delete_note: 'Deleted', rename_note: 'Renamed', file_note: 'Refiled', rename_topic: 'Renamed', rename_subject: 'Renamed', move_topic: 'Moved', move_subject: 'Moved' }

async function call(path: string, body?: unknown): Promise<(View & { ok: true; message?: string; activity: Activity[] }) | { ok: false; message: string }> {
  try {
    const r = await fetch(path, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    return await r.json()
  } catch { return { ok: false, message: 'Kivo couldn’t be reached. Try again.' } }
}

export function TrustSettings() {
  const [view, setView] = useState<View | null>(null)
  const [scope, setScope] = useState<Scope>('all')
  const [said, setSaid] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const load = useCallback(async () => { const v = await call('/api/connect/trust'); if (v.ok) setView(v); else setSaid(v.message) }, [])
  useEffect(() => { void load() }, [load])

  async function set(kind: Kind, allow: boolean) {
    setBusy(kind)
    const v = await call('/api/connect/trust', { scope, action: kind, allow })
    setBusy(null)
    if (v.ok) setView(v); else setSaid(v.message)
  }
  async function undo(a: Activity) {
    setBusy(a.id)
    const r = await call(`/api/connect/activity/${encodeURIComponent(a.id)}`, {})
    setBusy(null)
    setSaid(r.message ?? null)
    if (r.ok && view) setView({ ...view, activity: r.activity })
  }

  const trust = view?.scopes[scope]
  return (
    <>
      <section className="mt-10" aria-labelledby="trust-title" data-trust-settings>
        <h2 id="trust-title" className="text-xs font-semibold uppercase tracking-[0.14em] text-foreground/50">What assistants can do without asking</h2>
        <div role="tablist" aria-label="Which assistant" className="mt-3 inline-flex rounded-xl border border-white/10 p-0.5">
          {SCOPES.map(s => (
            <button key={s.id} type="button" role="tab" aria-selected={scope === s.id} onClick={() => setScope(s.id)}
              className={cn('h-8 rounded-[10px] px-3 text-xs font-medium transition-colors', scope === s.id ? 'bg-white/10 text-foreground' : 'text-foreground/55 hover:text-foreground')}>{s.label}</button>
          ))}
        </div>
        {!trust ? <div aria-busy="true" className="mt-3 h-36 animate-pulse rounded-xl bg-white/5" /> : (
          <ul className="mt-3 divide-y divide-white/6 rounded-2xl border border-white/8">
            {ROWS.map(r => (
              <li key={r.kind} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" data-trust-row={r.kind}>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-foreground">{r.label}</span>
                  <span className="block text-xs text-foreground/50">{r.note}{scope !== 'all' && !view!.own.some(o => o.scope === scope && o.action === r.kind) ? ' · same as all assistants' : ''}</span>
                </span>
                <span className="inline-flex rounded-lg border border-white/10 p-0.5" role="radiogroup" aria-label={r.label}>
                  {([false, true] as const).map(allow => (
                    <button key={String(allow)} type="button" role="radio" aria-checked={trust[r.kind] === allow} disabled={busy === r.kind} onClick={() => void set(r.kind, allow)}
                      className={cn('h-7 rounded-md px-2.5 text-xs font-medium', trust[r.kind] === allow ? 'bg-nova/20 text-foreground' : 'text-foreground/55 hover:text-foreground')} data-allow={String(allow)}>
                      {allow ? 'Allow always' : 'Ask each time'}
                    </button>
                  ))}
                </span>
              </li>
            ))}
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm"><span className="text-foreground">More than 10 items at once</span><span className="text-xs text-foreground/55">Always asks</span></li>
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm"><span className="text-foreground">Deleting or clearing a subject, topic or whole map</span><span className="text-xs text-foreground/55">Always asks</span></li>
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm"><span className="text-foreground">Deleting anything for good</span><span className="text-xs text-foreground/55">Never through an assistant</span></li>
          </ul>
        )}
        <p className="mt-2 text-xs text-foreground/45">Claude and ChatGPT also ask before using a tool, in their own app. That setting is theirs, not Kivo’s.</p>
      </section>

      <section className="mt-10" aria-labelledby="activity-title" data-connect-activity>
        <h2 id="activity-title" className="text-xs font-semibold uppercase tracking-[0.14em] text-foreground/50">Activity</h2>
        {said && <p role="status" className="mt-2 text-sm text-foreground/75">{said}</p>}
        {view && view.activity.length === 0 && <p className="mt-3 text-sm text-foreground/50">Changes an assistant makes without asking show up here, with Undo.</p>}
        <ul className="mt-2 divide-y divide-white/6">
          {view?.activity.map(a => (
            <li key={a.id} className="flex items-center gap-3 py-2.5 text-sm" data-activity={a.id}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-foreground">{VERB[a.op] ?? 'Changed'} “{a.title}”</span>
                <span className="block text-xs text-foreground/50">{a.client} · {since(a.createdAt)}{a.undoneAt ? ' · undone' : ''}</span>
              </span>
              {a.undoable && (
                <button type="button" disabled={busy === a.id} onClick={() => void undo(a)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/12 px-2.5 text-xs font-medium text-foreground/80 hover:bg-white/5 disabled:opacity-60" data-undo>
                  {busy === a.id ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <RotateCcw aria-hidden className="size-3.5" />} Undo
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
