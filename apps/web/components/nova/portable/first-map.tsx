'use client'

// The Knowledge Map's empty state (28 Nov): shown by the map page itself
// (app/(dashboard)/map/page.tsx) every time it has no map to draw, decided by
// mapPageState from the server's answer, never by onboarding. Two ways in:
//   Build with Nova         the existing Build with Nova (/build)
//   Import a Knowledge Map  a .kivo file; the same ImportSection, pipeline and
//                           job as /map/import; on success the page opens the
//                           imported map, on failure this stays with Try again
// (1 Dec: redesigned; the import opens across the full width.)

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Check, FileUp, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ImportSection } from './portable-maps'

const NOVA_STEPS = ['Paste a syllabus, notes or a screenshot', 'Nova drafts subjects, topics and tasks', 'You review and approve: nothing is made before']
const IMPORT_POINTS = ['See everything inside before it’s added', 'Same map again? Update it, never a duplicate', 'Your progress stays private']

export function FirstMapChoice() {
  const [importing, setImporting] = useState(false)
  if (importing) {
    return (
      <div className="mx-auto w-full max-w-3xl pb-16 pt-2" data-first-map data-first-import>
        <button type="button" onClick={() => setImporting(false)} className="inline-flex items-center gap-1.5 text-sm text-foreground/55 transition-colors hover:text-foreground">
          <ArrowLeft aria-hidden className="size-3.5" /> Back
        </button>
        <h2 className="mt-3 text-[1.6rem] font-semibold leading-tight tracking-[-0.03em] text-foreground">Import a Knowledge Map</h2>
        <p className="mt-1.5 text-[15px] text-foreground/65">Choose the <code>.kio</code> file someone sent you (an older <code>.kivo</code> works too). It becomes your own copy to change as you like.</p>
        <div className="mt-5"><ImportSection /></div>
      </div>
    )
  }
  return (
    <div className="mx-auto w-full max-w-5xl pb-16 pt-2" data-first-map>
      <header className="max-w-2xl">
        <p className="text-[13px] font-medium uppercase tracking-[0.08em] text-subtle">Knowledge Map</p>
        <h2 className="mt-2 text-[1.85rem] font-semibold leading-[1.1] tracking-[-0.03em] text-foreground sm:text-[2.2rem]">Your Knowledge Map starts here.</h2>
        <p className="mt-3 text-[15px] leading-relaxed text-foreground/65">Create a map with Nova from what you’re studying, or bring in one a senior or your batch already made.</p>
      </header>

      <div className="mt-8 grid gap-5 lg:grid-cols-[1.15fr_1fr]">
        <Link href="/build" data-first-nova data-first-nova-open
          className="group relative flex flex-col overflow-hidden rounded-3xl border border-nova/35 bg-nova/[0.07] p-6 transition-[transform,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:border-nova/55 hover:bg-nova/[0.1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:p-7 motion-reduce:transition-none motion-reduce:hover:translate-y-0">
          <span aria-hidden className="pointer-events-none absolute -right-20 -top-20 size-56 rounded-full bg-nova/20 blur-3xl" />
          <div className="flex items-center justify-between">
            <span aria-hidden className="grid size-11 place-items-center rounded-2xl bg-nova/15 text-nova-ink"><Sparkles className="size-5" /></span>
            <span className="rounded-full bg-nova/15 px-2.5 py-1 text-[11px] font-semibold text-nova-ink">Recommended</span>
          </div>
          <h3 className="mt-5 text-xl font-semibold tracking-tight text-foreground">Build with Nova</h3>
          <p className="mt-2 text-[14px] leading-relaxed text-foreground/70">Tell Nova what you’re working on: a course, an exam, a goal. You shape the map together.</p>
          <ol className="mt-5 space-y-2.5 border-t border-foreground/[0.08] pt-4">
            {NOVA_STEPS.map((p, i) => (
              <li key={p} className="flex items-start gap-2.5 text-[13px] leading-snug text-foreground/75">
                <span aria-hidden className="mt-px grid size-5 shrink-0 place-items-center rounded-full bg-nova/15 text-[11px] font-semibold tabular-nums text-nova-ink">{i + 1}</span>{p}
              </li>
            ))}
          </ol>
          <span aria-hidden className="min-h-7 flex-1" />
          <span className="inline-flex h-11 items-center justify-center gap-2 self-start rounded-xl bg-action px-5 text-[14px] font-semibold text-action-foreground transition-colors group-hover:bg-action-hover">
            Start with Nova <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
          </span>
        </Link>

        <button type="button" onClick={() => setImporting(true)} data-first-import-open
          className={cn('group flex flex-col rounded-3xl border border-border bg-card/70 p-6 text-left transition-[transform,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:border-foreground/25 hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:p-7 motion-reduce:transition-none motion-reduce:hover:translate-y-0')}>
          <span aria-hidden className="grid size-11 place-items-center rounded-2xl bg-keppel-400/12 text-keppel-600 dark:text-keppel-300"><FileUp className="size-5" /></span>
          <h3 className="mt-5 text-xl font-semibold tracking-tight text-foreground">Import a Knowledge Map</h3>
          <p className="mt-2 text-[14px] leading-relaxed text-foreground/70">Got a <code>.kio</code> file? Bring the whole map in, with its notes, saved pages and tasks.</p>
          <ul className="mt-5 space-y-2.5 border-t border-foreground/[0.08] pt-4">
            {IMPORT_POINTS.map(p => (
              <li key={p} className="flex items-start gap-2.5 text-[13px] leading-snug text-foreground/75"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-keppel-600 dark:text-keppel-300" />{p}</li>
            ))}
          </ul>
          <span aria-hidden className="min-h-7 flex-1" />
          <span className="inline-flex h-11 items-center justify-center gap-2 self-start rounded-xl border border-border px-5 text-[14px] font-semibold text-foreground transition-colors group-hover:bg-foreground/[0.05]">
            Choose a .kio file <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
          </span>
        </button>
      </div>
    </div>
  )
}
