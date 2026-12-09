'use client'

// The interactive blocks a note can hold (Dec 2026; formats and checks in
// packages/api/src/nova/product/note-artifacts.ts). Each is drawn from the
// fenced block's text; one that does not read is shown as its text, never
// dropped. Nothing here is HTML from the note, except a widget, which runs
// in a sandboxed frame of its own (no network, no cookies or storage, no way
// into this page), only when the learner presses Run, and only when
// NOTE_WIDGETS is on.

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight, Code2, Play, RotateCcw, Square, X } from 'lucide-react'
import { readArtifact, type ChartSpec, type FlashcardsSpec, type QuizSpec, type StepsSpec, type TimelineSpec } from '@repo/api/nova/product/note-artifacts'

const frame = 'my-4 rounded-xl border border-[color:var(--note-rule)] bg-[color:var(--note-code-bg)]/40 p-4'
const label = 'text-[11px] font-semibold uppercase tracking-[0.08em] text-[color:var(--note-muted,currentColor)] opacity-70'

// ── Chart: a small SVG, drawn here (no chart library) ────────────────────────
const PALETTE = ['#2a9d8f', '#e76f51', '#7b6cf6', '#e9c46a', '#3a86ff', '#ef476f']
export function ChartBlock({ spec }: { spec: ChartSpec }) {
  const W = 560, H = 240, L = 44, B = 32, T = 12, R = 12
  const all = spec.series.flatMap(s => s.values)
  const lo = Math.min(0, ...all), hi = Math.max(...all, lo + 1)
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (hi - lo))
  const numericX = spec.type === 'scatter'
  const xs = spec.x.map(v => Number(v))
  const xlo = numericX ? Math.min(...xs) : 0, xhi = numericX ? Math.max(...xs, xlo + 1) : spec.x.length - 1
  const x = (i: number) => numericX ? L + (W - L - R) * ((xs[i]! - xlo) / (xhi - xlo || 1)) : L + (W - L - R) * ((i + 0.5) / spec.x.length)
  const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4)
  const bw = ((W - L - R) / spec.x.length) * 0.8 / spec.series.length
  return (
    <figure className={frame} data-artifact="chart">
      {spec.title && <figcaption className="mb-2 text-sm font-semibold">{spec.title}</figcaption>}
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={spec.title ?? 'Chart'}>
        {ticks.map(t => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity={0.12} /><text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize={10} fill="currentColor" fillOpacity={0.6}>{Math.round(t * 100) / 100}</text></g>)}
        {!numericX && spec.x.map((v, i) => <text key={i} x={x(i)} y={H - 10} textAnchor="middle" fontSize={10} fill="currentColor" fillOpacity={0.7}>{String(v).slice(0, 12)}</text>)}
        {spec.series.map((s, si) => spec.type === 'bar'
          ? s.values.map((v, i) => <rect key={`${si}-${i}`} x={x(i) - (bw * spec.series.length) / 2 + si * bw} y={Math.min(y(v), y(0))} width={bw - 2} height={Math.abs(y(v) - y(0))} rx={2} fill={PALETTE[si % PALETTE.length]}><title>{`${s.name}: ${v}`}</title></rect>)
          : spec.type === 'line'
            ? <polyline key={si} fill="none" stroke={PALETTE[si % PALETTE.length]} strokeWidth={2} points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
            : s.values.map((v, i) => <circle key={`${si}-${i}`} cx={x(i)} cy={y(v)} r={3.5} fill={PALETTE[si % PALETTE.length]}><title>{`${spec.x[i]}, ${v}`}</title></circle>))}
      </svg>
      {spec.series.length > 1 && <div className="mt-1 flex flex-wrap gap-3 text-xs">{spec.series.map((s, i) => <span key={s.name} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} />{s.name}</span>)}</div>}
    </figure>
  )
}

export function TimelineBlock({ spec }: { spec: TimelineSpec }) {
  return (
    <figure className={frame} data-artifact="timeline">
      {spec.title && <figcaption className="mb-3 text-sm font-semibold">{spec.title}</figcaption>}
      <ol className="relative ml-2 border-l border-[color:var(--note-rule)]">
        {spec.events.map((e, i) => (
          <li key={i} className="mb-3 ml-4 last:mb-0">
            <span aria-hidden className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-[#2a9d8f]" />
            <p className="text-xs font-semibold opacity-70">{e.when}</p>
            <p className="text-sm font-medium">{e.what}</p>
            {e.detail && <p className="text-sm opacity-80">{e.detail}</p>}
          </li>
        ))}
      </ol>
    </figure>
  )
}

export function FlashcardsBlock({ spec }: { spec: FlashcardsSpec }) {
  const [i, setI] = useState(0)
  const [back, setBack] = useState(false)
  const card = spec.cards[i]!
  const go = (d: number) => { setI(n => (n + d + spec.cards.length) % spec.cards.length); setBack(false) }
  return (
    <figure className={frame} data-artifact="flashcards">
      <div className="flex items-center justify-between"><span className={label}>Flashcards</span><span className="text-xs opacity-60">{i + 1} / {spec.cards.length}</span></div>
      <button type="button" onClick={() => setBack(b => !b)} aria-label={back ? 'Show the question' : 'Show the answer'}
        className="mt-2 grid min-h-28 w-full place-items-center rounded-lg border border-[color:var(--note-rule)] px-4 py-5 text-center text-[15px] leading-relaxed transition-colors hover:bg-black/[0.03]" data-card-side={back ? 'back' : 'front'}>
        <span>{back ? card.back : card.front}</span>
      </button>
      <div className="mt-2 flex items-center justify-between text-xs">
        <button type="button" onClick={() => go(-1)} className="inline-flex items-center gap-1 opacity-70 hover:opacity-100"><ChevronLeft className="size-3.5" /> Previous</button>
        <span className="opacity-55">Tap the card to turn it</span>
        <button type="button" onClick={() => go(1)} className="inline-flex items-center gap-1 opacity-70 hover:opacity-100">Next <ChevronRight className="size-3.5" /></button>
      </div>
    </figure>
  )
}

// A quiz: each answer is checked here and, when the note says where, logged
// as a Tutor check (memory strength does not read it yet).
export function QuizBlock({ spec, onAnswer }: { spec: QuizSpec; onAnswer?: (question: string, correct: boolean) => void }) {
  const [picked, setPicked] = useState<Record<number, number>>({})
  const score = Object.entries(picked).filter(([q, c]) => spec.questions[Number(q)]!.answer === c).length
  return (
    <figure className={frame} data-artifact="quiz">
      <div className="flex items-center justify-between"><span className={label}>Quick check</span>{Object.keys(picked).length > 0 && <span className="text-xs opacity-70">{score} / {Object.keys(picked).length} right</span>}</div>
      <ol className="mt-2 space-y-4">
        {spec.questions.map((q, qi) => {
          const chosen = picked[qi]
          return (
            <li key={qi}>
              <p className="text-sm font-medium">{qi + 1}. {q.q}</p>
              <div className="mt-2 grid gap-1.5">
                {q.choices.map((c, ci) => {
                  const state = chosen === undefined ? null : ci === q.answer ? 'right' : ci === chosen ? 'wrong' : null
                  return (
                    <button key={ci} type="button" disabled={chosen !== undefined}
                      onClick={() => { setPicked(p => ({ ...p, [qi]: ci })); onAnswer?.(q.q, ci === q.answer) }}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${state === 'right' ? 'border-[#2a9d8f] bg-[#2a9d8f]/10' : state === 'wrong' ? 'border-[#e76f51] bg-[#e76f51]/10' : 'border-[color:var(--note-rule)] hover:bg-black/[0.03]'}`}
                      data-choice={ci} data-state={state ?? ''}>
                      {state === 'right' ? <Check className="size-3.5 shrink-0" /> : state === 'wrong' ? <X className="size-3.5 shrink-0" /> : <span className="size-3.5 shrink-0" />}{c}
                    </button>
                  )
                })}
              </div>
              {chosen !== undefined && q.why && <p className="mt-1.5 text-sm opacity-80">{q.why}</p>}
            </li>
          )
        })}
      </ol>
      {Object.keys(picked).length > 0 && <button type="button" onClick={() => setPicked({})} className="mt-3 inline-flex items-center gap-1 text-xs opacity-70 hover:opacity-100"><RotateCcw className="size-3" /> Try again</button>}
    </figure>
  )
}

export function StepsBlock({ spec }: { spec: StepsSpec }) {
  const [i, setI] = useState(0)
  const s = spec.steps[i]!
  return (
    <figure className={frame} data-artifact="steps">
      <div className="flex items-center justify-between"><span className={label}>{spec.title ?? 'Step by step'}</span><span className="text-xs opacity-60">Step {i + 1} of {spec.steps.length}</span></div>
      <div className="mt-2 h-1 rounded-full bg-black/10"><div className="h-1 rounded-full bg-[#2a9d8f] transition-[width]" style={{ width: `${((i + 1) / spec.steps.length) * 100}%` }} /></div>
      <p className="mt-3 text-[15px] font-semibold">{s.title}</p>
      <p className="mt-1 text-sm leading-relaxed opacity-85">{s.text}</p>
      {s.state && <pre className="mt-2 overflow-x-auto rounded-lg bg-black/[0.05] px-3 py-2 font-mono text-[13px]">{s.state}</pre>}
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={i === 0} onClick={() => setI(n => n - 1)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-[color:var(--note-rule)] px-3 text-xs disabled:opacity-40"><ChevronLeft className="size-3.5" /> Back</button>
        <button type="button" disabled={i === spec.steps.length - 1} onClick={() => setI(n => n + 1)} className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#2a9d8f] px-3 text-xs font-semibold text-white disabled:opacity-40">Next <ChevronRight className="size-3.5" /></button>
      </div>
    </figure>
  )
}

// ── Widgets: sandboxed, off unless NOTE_WIDGETS is on ────────────────────────
// sandbox="allow-scripts" without allow-same-origin: an opaque origin, so no
// cookies, storage or reach into this page; the CSP refuses every network
// request, font, frame and form. It runs only after Run, and Stop removes it.
export const WIDGET_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'"
export function widgetDocument(html: string): string {
  // Light, whatever the page around it: the widget draws its own colours.
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${WIDGET_CSP}"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><style>html,body{background:#fff;color:#111;font-family:system-ui,sans-serif;margin:0;padding:12px}</style></head><body>${html}</body></html>`
}
let widgetsOn: Promise<boolean> | null = null
export const noteWidgetsEnabled = () => (widgetsOn ??= fetch('/api/features', { cache: 'no-store' }).then(r => r.json()).then(d => d?.noteWidgets === true).catch(() => false))

export function WidgetBlock({ html }: { html: string }) {
  const [on, setOn] = useState<boolean | null>(null)
  const [running, setRunning] = useState(false)
  const [code, setCode] = useState(false)
  useEffect(() => { void noteWidgetsEnabled().then(setOn) }, [])
  const doc = useMemo(() => widgetDocument(html), [html])
  return (
    <figure className={frame} data-artifact="widget">
      <div className="flex items-center gap-2">
        <span className={label}>Interactive · Created by Nova</span>
        <span className="flex-1" />
        <button type="button" onClick={() => setCode(c => !c)} className="inline-flex items-center gap-1 text-xs opacity-70 hover:opacity-100" aria-pressed={code}><Code2 className="size-3.5" /> {code ? 'Hide code' : 'View code'}</button>
        {on && (running
          ? <button type="button" onClick={() => setRunning(false)} className="inline-flex items-center gap-1 text-xs opacity-80 hover:opacity-100"><Square className="size-3" /> Stop</button>
          : <button type="button" onClick={() => setRunning(true)} className="inline-flex items-center gap-1 rounded-md bg-[#2a9d8f] px-2 py-1 text-xs font-semibold text-white" data-widget-run><Play className="size-3" /> Run</button>)}
      </div>
      {on === false && <p className="mt-2 text-sm opacity-70">Interactive widgets are turned off. Its code is kept with the note.</p>}
      {on && running && <iframe title="Interactive widget" sandbox="allow-scripts" srcDoc={doc} referrerPolicy="no-referrer" className="mt-3 h-80 w-full rounded-lg border border-[color:var(--note-rule)] bg-white" data-widget-frame />}
      {code && <pre className="mt-3 max-h-80 overflow-auto rounded-lg bg-black/[0.05] px-3 py-2 font-mono text-[12px]">{html}</pre>}
    </figure>
  )
}

/** The block for a fenced artifact, or null when its text does not read. */
export function artifactBlock(lang: string, text: string, key: string, onQuizAnswer?: (question: string, correct: boolean) => void): ReactNode | null {
  const a = readArtifact(lang, text)
  if (!a) return null
  switch (a.kind) {
    case 'kio-chart':      return <ChartBlock key={key} spec={a.spec} />
    case 'kio-timeline':   return <TimelineBlock key={key} spec={a.spec} />
    case 'kio-flashcards': return <FlashcardsBlock key={key} spec={a.spec} />
    case 'kio-quiz':       return <QuizBlock key={key} spec={a.spec} onAnswer={onQuizAnswer} />
    case 'kio-steps':      return <StepsBlock key={key} spec={a.spec} />
    case 'kio-widget':     return <WidgetBlock key={key} html={a.html} />
  }
}
