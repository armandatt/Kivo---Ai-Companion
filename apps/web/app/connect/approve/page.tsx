'use client'

// Approving changes an assistant proposed through Kivo Connect. Nothing has
// changed yet. Each change is shown by name and place (never an internal
// id): what it is, where it is now, what it becomes. Approve applies it here
// and then when Kivo kept the plan's changes (no note text in them); the
// learner goes back to the conversation and the assistant reads the result.
// Decline is recorded and the plan can never run.

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { AuthError, AuthNotice, AuthShell, authPrimaryButtonClass } from '@/components/auth/auth-shell'

type Counts = { subjects: number; topics: number; studiedTopics: number; notes: number; savedPages: number; sessions: number; tasks: number }
type Item = {
  action: string; kind: string; name: string; where: string | null; to: string | null; detail: string | null; destructive: boolean; text: string
  // A whole map (delete_map, 1 Dec): its tree and numbers; the learner chooses what happens to notes.
  tree?: Array<{ name: string; depth: number; topics: number; notes: number }>; counts?: Counts; choice?: 'notes'
  // Which one it is (2 Dec): short id, date, where it came from, same-named others.
  identity?: { shortId: string; created: string; source: { kind: string; label: string }; sameName: Array<{ shortId: string; created: string; topics: number }> }
}
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
type Plan = {
  planId: string; summary: string[]; items: Item[] | null; expiresAt: string; client: string
  approvedAt: string | null; declinedAt: string | null; appliesOnApproval: boolean; alwaysKinds?: string[]
  applied: { status: string | null; counts: Record<string, number> } | null; expired: boolean
  expiresLocal?: string; timeZone?: string
}
type Outcome = 'applied' | 'approved' | 'declined' | null

const VERB: Record<string, string> = {
  add: 'Add', describe: 'Explain', rename: 'Rename', move: 'Move', delete: 'Delete',
  create: 'Create', append: 'Add to', file: 'Move', link: 'Link',
  replace: 'Replace the text of', edit: 'Edit', restore: 'Restore',
}

// A whole map: what goes, in plain words ("IMD (older copy): 1 subject, 14 topics, 6 notes"), and its tree.
function MapRow({ item }: { item: Item }) {
  const c = item.counts!
  return (
    <li className="rounded-lg border border-coral-400/40 bg-coral-400/5 px-3 py-2.5" data-approve-map>
      <span className="text-xs font-semibold uppercase tracking-wide text-coral-300">{item.text.startsWith('Clear') ? 'Clear map (it stays, empty)' : 'Delete map'}</span>
      <p className="mt-0.5 font-medium text-ink-50">{item.name}</p>
      {item.identity && <p className="mt-0.5 text-xs text-ink-300" data-approve-identity>{item.identity.source.label} · id <code className="text-ink-200">{item.identity.shortId}</code></p>}
      <p className="mt-0.5 text-ink-200">{[plural(c.subjects, 'subject'), plural(c.topics, 'topic'), plural(c.notes, 'note')].join(', ')}{c.savedPages ? `, ${plural(c.savedPages, 'saved page')}` : ''}{c.sessions ? `, ${plural(c.sessions, 'session')} (kept)` : ''}</p>
      {item.identity && item.identity.sameName.length > 0 && (
        <p className="mt-1 rounded-md border border-amber-300/30 bg-amber-300/8 px-2 py-1 text-xs text-ink-100" data-approve-same-name>
          You have {item.identity.sameName.length === 1 ? 'another' : `${item.identity.sameName.length} others`} named like this: {item.identity.sameName.map(o => `created ${o.created}, ${plural(o.topics, 'topic')}, id ${o.shortId}`).join('; ')}. {item.identity.sameName.length === 1 ? 'That one stays.' : 'Those stay.'}
        </p>
      )}
      {c.studiedTopics > 0 && <p className="mt-0.5 text-ink-300">{plural(c.studiedTopics, 'topic')} you&rsquo;ve studied go too; your study sessions stay in your history.</p>}
      {item.tree && item.tree.length > 0 && (
        <details className="mt-1.5">
          <summary className="cursor-pointer text-ink-300">See everything inside</summary>
          <ul className="mt-1 space-y-0.5 text-ink-300">
            {item.tree.map((t, i) => <li key={i} style={{ paddingLeft: `${t.depth * 14}px` }}>{t.name} <span className="text-ink-400">· {plural(t.topics, 'topic')}{t.notes ? `, ${plural(t.notes, 'note')}` : ''}</span></li>)}
          </ul>
        </details>
      )}
    </li>
  )
}

function ItemRow({ item }: { item: Item }) {
  if (item.counts) return <MapRow item={item} />
  const arrow = item.action === 'rename' ? 'to' : item.action === 'link' ? 'to' : item.action === 'move' || item.action === 'file' ? 'to' : item.action === 'add' || item.action === 'create' ? 'in' : null
  return (
    <li className={`rounded-lg border px-3 py-2 ${item.destructive ? 'border-coral-400/40 bg-coral-400/5' : 'border-white/10'}`}>
      <div className="flex flex-wrap items-baseline gap-x-1.5">
        <span className={`text-xs font-semibold uppercase tracking-wide ${item.destructive ? 'text-coral-300' : 'text-ink-300'}`}>{VERB[item.action] ?? item.action} {item.kind}</span>
        <span className="font-medium text-ink-50">{item.name}</span>
      </div>
      {item.where && <p className="mt-0.5 text-ink-300">{item.action === 'move' || item.action === 'file' ? 'Now in' : 'In'} {item.where}</p>}
      {item.to && arrow && <p className="mt-0.5 text-ink-200">{arrow === 'to' ? (item.action === 'rename' ? 'New name: ' : 'To: ') : 'In: '}<span className="font-medium text-ink-50">{item.to}</span></p>}
      {item.detail && <p className="mt-0.5 text-ink-300">{item.detail}</p>}
    </li>
  )
}

function Approve() {
  const id = useSearchParams().get('plan') ?? ''
  const [plan, setPlan] = useState<Plan | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'approve' | 'approve_always' | 'decline' | null>(null)
  const [outcome, setOutcome] = useState<Outcome>(null)
  const [result, setResult] = useState<Plan['applied']>(null)
  const [notes, setNotes] = useState<'keep' | 'delete'>('keep')

  useEffect(() => {
    fetch(`/api/connect/plans/${encodeURIComponent(id)}`, { cache: 'no-store' })
      .then(async r => {
        if (r.status === 401) { window.location.href = `/signin?from=${encodeURIComponent(`/connect/approve?plan=${id}`)}`; return }
        const b = await r.json()
        if (b.ok) setPlan(b.plan); else setError(b.message ?? 'There is no such plan.')
      })
      .catch(() => setError("Couldn't reach Kivo. Reload to try again."))
  }, [id])

  async function send(action: 'approve' | 'approve_always' | 'decline') {
    setBusy(action); setError('')
    const r = await fetch(`/api/connect/plans/${encodeURIComponent(id)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...(asksNotes ? { notes } : {}) }) }).catch(() => null)
    const b = r ? await r.json().catch(() => null) : null
    if (b?.ok) { setOutcome(b.status); if (b.result) setResult(b.result) }
    else setError(b?.message ?? (action !== 'decline' ? "Couldn't approve. Nothing was changed." : "Couldn't record that. Nothing was changed."))
    setBusy(null)
  }

  const asksNotes = !!plan?.items?.some(i => i.choice === 'notes')
  if (error && !plan) return <AuthShell title="Review changes"><AuthError>{error}</AuthError></AuthShell>
  if (!plan) return <AuthShell title="Review changes"><p className="text-sm text-ink-300">Loading the plan…</p></AuthShell>

  const items: Item[] = plan.items ?? plan.summary.map(s => ({ action: '', kind: '', name: s, where: null, to: null, detail: null, destructive: s.startsWith('DELETE') || s.startsWith('Delete'), text: s }))
  const destructive = items.some(i => i.destructive)
  const done: Outcome = outcome ?? (plan.applied ? 'applied' : plan.declinedAt ? 'declined' : plan.approvedAt ? 'approved' : null)
  const applied = result ?? plan.applied
  const n = items.length

  return (
    <AuthShell title={`${plan.client} wants to change your Kivo`} subtitle={done ? undefined : `${n} change${n === 1 ? '' : 's'}. Nothing has changed yet.`}>
      <div className="space-y-4 text-sm text-ink-200">
        <ul className="max-h-96 space-y-2 overflow-y-auto">
          {items.map((it, i) => <ItemRow key={i} item={it.action ? it : { ...it, action: '', kind: '' }} />)}
        </ul>
        {done === 'applied' ? (
          <AuthNotice>
            Done{applied?.status === 'completed_with_warnings' ? ', with warnings' : ''}. Go back to {plan.client}: it can read the result, so you don&rsquo;t need to ask again.
          </AuthNotice>
        ) : done === 'approved' ? (
          <AuthNotice>Approved. Go back to {plan.client} and tell it to go ahead; it will apply exactly these changes once.</AuthNotice>
        ) : done === 'declined' ? (
          <AuthNotice>Declined. Nothing was changed, and {plan.client} can&rsquo;t apply this plan.</AuthNotice>
        ) : plan.expired ? (
          <AuthError>This plan has expired. Ask {plan.client} to preview the changes again.</AuthError>
        ) : (
          <>
            {asksNotes && (
              <fieldset className="space-y-2" data-approve-notes>
                <legend className="mb-1 font-medium text-ink-50">The notes in {items.filter(i => i.choice === 'notes').length === 1 ? 'this map' : 'these maps'}</legend>
                {([['keep', 'Keep my notes', 'They move to Unfiled in Notes.'], ['delete', 'Delete notes too', 'They go to Recently deleted with the map.']] as const).map(([v, label, hint]) => (
                  <label key={v} className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 ${notes === v ? 'border-white/30 bg-white/5' : 'border-white/10'}`}>
                    <input type="radio" name="notes" value={v} checked={notes === v} onChange={() => setNotes(v)} className="mt-1" />
                    <span><span className="font-medium text-ink-50">{label}</span><span className="block text-ink-300">{hint}</span></span>
                  </label>
                ))}
              </fieldset>
            )}
            {destructive && <AuthError>{asksNotes ? 'This deletes a whole map. It goes to Recently deleted on Kivo for 30 days, and Restore brings everything back.' : 'This deletes something. A deleted note goes to Recently deleted on Kivo for 30 days.'}</AuthError>}
            {error && <AuthError>{error}</AuthError>}
            <div className="flex gap-2">
              <button type="button" disabled={busy !== null} onClick={() => send('approve')} className={`${authPrimaryButtonClass} flex-1`}>
                {busy === 'approve' ? 'Applying…' : plan.appliesOnApproval ? (destructive ? 'Approve and delete' : 'Approve and apply') : 'Approve'}
              </button>
              <button type="button" disabled={busy !== null} onClick={() => send('decline')} className="flex-1 rounded-lg border border-white/15 px-4 py-2.5 font-medium text-ink-100 hover:bg-white/5 disabled:opacity-50">
                {busy === 'decline' ? 'Declining…' : 'Decline'}
              </button>
            </div>
            {plan.appliesOnApproval && (plan.alwaysKinds?.length ?? 0) > 0 && (
              <button type="button" disabled={busy !== null} onClick={() => send('approve_always')} className="w-full rounded-lg border border-white/15 px-4 py-2.5 text-sm font-medium text-ink-100 hover:bg-white/5 disabled:opacity-50" data-approve-always>
                {busy === 'approve_always' ? 'Applying…' : `Approve and always allow this kind of change from ${plan.client}`}
              </button>
            )}
            <p className="text-ink-300">Expires {plan.expiresLocal ?? new Date(plan.expiresAt).toLocaleString()}. You can change what assistants may do without asking on the AI Assistants page.</p>
          </>
        )}
      </div>
    </AuthShell>
  )
}

export default function Page() {
  return <Suspense><Approve /></Suspense>
}
