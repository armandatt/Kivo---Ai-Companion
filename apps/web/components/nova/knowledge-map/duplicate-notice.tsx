'use client'

// "Possible duplicates" beside the map switcher (2 Dec). Maps that look like
// copies of each other (GET /api/nova/knowledge-map/duplicates: same name once
// "(imported)" is set aside, or most topics the same), with what tells them
// apart and which one looks like the original. Read-only: Delete opens the
// map's own Delete map dialog, which shows everything first. Dismissing a
// group hides it in this browser only.

import { useEffect, useState } from 'react'
import { Copy, X } from 'lucide-react'
import { cn } from '@/lib/utils'

type Ident = { shortId: string; created: string; source: { label: string } } | null
type Dup = { subjectId: string; name: string; topics: number; studiedTopics: number; notes: number; sessions: number; identity: Ident }
type Group = { reason: 'same_name' | 'same_topics'; overlap: number; original: Dup; copies: Dup[] }
const KEY = 'kivo-dismissed-duplicates'
const groupKey = (g: Group) => [g.original.subjectId, ...g.copies.map(c => c.subjectId)].sort().join(',')
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

export function DuplicateNotice({ onOpen, onDelete, refreshKey }: { onOpen: (subjectId: string) => void; onDelete: (subjectId: string, name: string) => void; refreshKey?: unknown }) {
  const [groups, setGroups] = useState<Group[]>([])
  const [open, setOpen] = useState(false)
  const [dismissed, setDismissed] = useState<string[]>(() => { try { return JSON.parse(window.localStorage.getItem(KEY) ?? '[]') } catch { return [] } })
  useEffect(() => {
    let live = true
    fetch('/api/nova/knowledge-map/duplicates', { cache: 'no-store' }).then(r => r.json()).then((b: { ok: boolean; groups?: Group[] }) => { if (live && b.ok) setGroups(b.groups ?? []) }).catch(() => {})
    return () => { live = false }
  }, [refreshKey])
  const shown = groups.filter(g => !dismissed.includes(groupKey(g)))
  if (shown.length === 0) return null
  const dismiss = (g: Group) => { const next = [...dismissed, groupKey(g)]; setDismissed(next); try { window.localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* storage unavailable */ } }
  const line = (m: Dup) => [m.identity?.source.label, plural(m.topics, 'topic'), m.notes ? plural(m.notes, 'note') : null, m.sessions ? plural(m.sessions, 'session') : null, m.identity ? `id ${m.identity.shortId}` : null].filter(Boolean).join(' · ')
  const copies = shown.reduce((n, g) => n + g.copies.length, 0)
  return (
    <div className="relative" data-duplicate-notice>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-300/10 px-3 text-xs font-medium text-amber-100 hover:bg-amber-300/15">
        <Copy aria-hidden className="size-3.5" /> {plural(copies, 'possible duplicate')}
      </button>
      {open && (
        <div className="absolute left-0 top-10 z-30 w-[min(26rem,calc(100vw-2rem))] space-y-3 rounded-xl border border-white/10 bg-popover p-3 shadow-float" role="dialog" aria-label="Possible duplicate maps">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs text-foreground/70">These maps look like copies of each other. Nothing is deleted unless you choose to.</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="text-subtle hover:text-foreground"><X className="size-3.5" /></button>
          </div>
          {shown.map(g => (
            <div key={groupKey(g)} className="space-y-1.5 rounded-lg border border-white/8 p-2.5 text-xs" data-duplicate-group>
              <p className="text-foreground/55">{g.reason === 'same_name' ? 'Same name' : `${Math.round(g.overlap * 100)}% of topics the same`}</p>
              {[g.original, ...g.copies].map((m, i) => (
                <div key={m.subjectId} className={cn('flex items-start justify-between gap-2 rounded-md px-2 py-1.5', i === 0 ? 'bg-keppel-400/8' : 'bg-white/[0.03]')}>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{m.name} {i === 0 && <span className="ml-1 rounded bg-keppel-400/15 px-1.5 py-px text-[10px] font-semibold text-keppel-200">looks original</span>}</p>
                    <p className="text-foreground/55">{line(m)}</p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button type="button" onClick={() => { setOpen(false); onOpen(m.subjectId) }} className="rounded-md px-2 py-1 text-foreground/70 hover:bg-white/8 hover:text-foreground">Open</button>
                    {i > 0 && <button type="button" onClick={() => { setOpen(false); onDelete(m.subjectId, m.name) }} className="rounded-md px-2 py-1 text-red-300 hover:bg-red-500/10" data-duplicate-delete>Delete…</button>}
                  </div>
                </div>
              ))}
              <button type="button" onClick={() => dismiss(g)} className="text-foreground/50 hover:text-foreground">Not duplicates, hide this</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
