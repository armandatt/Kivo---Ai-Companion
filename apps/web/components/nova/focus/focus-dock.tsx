'use client'

// The focus timer that travels with you (30 Nov). Mounted once in the
// dashboard shell, it follows the one running session (use-followed-session)
// and shows it wherever the learner goes:
//   floating timer   every page but Home and the Focus room (which show it
//                    themselves): ring, time, pause/resume, End with the
//                    rating, pop out, open the room; drag it to any corner,
//                    fold it to a pill
//   pop-out window   Chrome/Edge: Document Picture-in-Picture with the same
//                    controls; Safari: video Picture-in-Picture (pop-out.ts)
//   tab title/icon   "▶ 18:42 · Topic" and a progress ring
// FOCUS_PIP=off (server) turns all of it off but the plain timer.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Check, ChevronDown, ChevronUp, Maximize2, Pause, PictureInPicture2, Play, Square, X } from 'lucide-react'
import type { NovaSessionOutcome, NovaSessionView } from '@repo/api/nova/product/today.types'
import { cn } from '@/lib/utils'
import { nearestCorner, phaseOf, progressOf, shownTime, tabTitle, whatOf, type Corner, type TimerPhase } from '@/lib/focus/timer-math'
import { useFollowedSession } from './use-followed-session'
import { TimerRing } from './timer-ring'
import { copyStyles, documentPip, popOutKind, VideoPip, type PopOutKind } from './pop-out'
import { FOCUS_SWITCH_EVENT, type FocusSwitch } from '../use-start-session'
import { sendSessionCommand } from '../nova-api'
import { rememberFocusReturn } from '@/lib/focus/focus-return'

export const POP_OUT_EVENT = 'kivo:focus-pop-out'
const HIDDEN_ON = ['/home', '/focus']
const CORNER_KEY = 'kivo-focus-dock-corner', FOLD_KEY = 'kivo-focus-dock-folded'
const OUTCOMES: Array<{ value: NovaSessionOutcome; label: string }> = [
  { value: 'struggled', label: 'Struggled' }, { value: 'okay', label: 'Okay' }, { value: 'good', label: 'Good' }, { value: 'crushed_it', label: 'Crushed it' },
]
const read = (k: string) => { try { return window.localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { window.localStorage.setItem(k, v) } catch { /* this visit only */ } }

function ringIcon(share: number, phase: TimerPhase): string {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!
  g.lineWidth = 9; g.strokeStyle = 'rgba(127,127,127,0.35)'
  g.beginPath(); g.arc(32, 32, 25, 0, Math.PI * 2); g.stroke()
  g.strokeStyle = phase === 'paused' ? '#f5c26b' : '#2fbf9f'; g.lineCap = 'round'
  g.beginPath(); g.arc(32, 32, 25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.03, Math.min(1, share))); g.stroke()
  return c.toDataURL('image/png')
}

// ── The controls, shared by the floating timer and the pop-out window ────────
function Controls({ view, phase, busy, size, onCommand, onEnded, popOut, compact = false }: {
  view: NovaSessionView; phase: TimerPhase; busy: boolean; size: 'dock' | 'pip'
  onCommand: (c: 'pause' | 'resume') => void; onEnded: (o: NovaSessionOutcome) => void; popOut?: (() => void) | null; compact?: boolean
}) {
  const [ending, setEnding] = useState(false)
  useEffect(() => { if (view.status !== 'in_progress' && view.status !== 'paused') setEnding(false) }, [view.status])
  const pip = size === 'pip'
  if (ending) return (
    <div className="focus-swap" data-focus-rate>
      <div className="flex items-center justify-between">
        <p className={cn('font-medium text-foreground', pip ? 'text-sm' : 'text-xs')}>How did it go?</p>
        <button type="button" onClick={() => setEnding(false)} aria-label="Keep going" className="rounded-md p-1 text-foreground/50 hover:bg-white/[0.07] hover:text-foreground"><X className="size-3.5" /></button>
      </div>
      <div className={cn('mt-1.5 grid grid-cols-2 gap-1.5', pip && 'gap-2')}>
        {OUTCOMES.map(o => (
          <button key={o.value} type="button" disabled={busy} onClick={() => onEnded(o.value)}
            className={cn('focus-chip rounded-lg border border-border bg-white/[0.03] font-medium text-foreground/90 transition-colors hover:border-[var(--focus-run,#5fe0bd)]/60 hover:bg-white/[0.08] disabled:opacity-50', pip ? 'h-9 text-sm' : 'h-8 text-xs')}
            data-focus-outcome={o.value}>{o.label}</button>
        ))}
      </div>
    </div>
  )
  const btn = cn('inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-[background-color,transform] active:scale-[0.97] disabled:opacity-50', pip ? 'h-9 px-3 text-sm' : 'h-8 px-2.5 text-xs')
  const icon = cn('grid place-items-center rounded-lg text-foreground/60 transition-colors hover:bg-white/[0.07] hover:text-foreground', pip ? 'size-9' : 'size-8')
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" disabled={busy} onClick={() => onCommand(view.status === 'in_progress' ? 'pause' : 'resume')}
        className={cn(btn, 'bg-white/[0.07] text-foreground hover:bg-white/[0.12]')} data-focus-toggle>
        {view.status === 'in_progress' ? <><Pause className="size-3.5" /> Pause</> : <><Play className="size-3.5" /> Resume</>}
      </button>
      <button type="button" disabled={busy} onClick={() => setEnding(true)}
        className={cn(btn, phase === 'over' ? 'bg-[var(--focus-run,#5fe0bd)] text-[#06221c] hover:brightness-105' : 'text-foreground/75 hover:bg-white/[0.07] hover:text-foreground')} data-focus-end>
        <Square className="size-3" /> End
      </button>
      {!compact && <span className="flex-1" />}
      {popOut && <button type="button" onClick={popOut} aria-label="Pop out timer" title="Pop out: a small timer on top of other tabs and apps" className={icon} data-pop-out><PictureInPicture2 className="size-4" /></button>}
    </div>
  )
}

// Colours here are white with transparency, not the theme's foreground with
// one: the timer is drawn straight into <body> (always the dark tokens), and
// a foreground/[n] class came out solid, so Pause read light on light.

// ── The pop-out window's page (Document Picture-in-Picture) ──────────────────
export function PipFace({ view, elapsed, busy, saved, onCommand, onEnded }: { view: NovaSessionView | null; elapsed: number; busy: boolean; saved: { minutes: number; what: string } | null; onCommand: (c: 'pause' | 'resume') => void; onEnded: (o: NovaSessionOutcome) => void }) {
  if (!view) return (
    <div className="focus-swap grid h-screen place-items-center p-5 text-center" data-focus-pip-saved>
      <div>
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-[var(--focus-run,#5fe0bd)]/15 text-[var(--focus-run,#5fe0bd)]"><Check className="size-6" /></span>
        <p className="mt-3 text-base font-semibold text-foreground">{saved ? `Saved · ${saved.minutes} min` : 'Session ended'}</p>
        <p className="mt-1 text-xs text-foreground/55">{saved ? `${saved.what}. Say what it was on in Kio.` : 'Nothing is running.'}</p>
      </div>
    </div>
  )
  const phase = phaseOf(view, elapsed)
  const t = shownTime(view, elapsed)
  return (
    <div className="flex h-screen flex-col justify-between gap-3 p-4" data-focus-pip>
      <div className="flex items-center gap-4">
        <TimerRing size={92} stroke={8} progress={progressOf(view, elapsed)} phase={phase}>
          <span className={cn('size-2.5 rounded-full', phase === 'paused' ? 'bg-[var(--focus-paused,#f5c26b)]' : 'focus-live-dot bg-[var(--focus-run,#5fe0bd)]')} />
        </TimerRing>
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-foreground/60">{whatOf(view)}</p>
          <p role="timer" className={cn('font-mono text-[2.6rem] font-semibold leading-none tracking-[-0.03em] tabular-nums text-foreground transition-opacity', phase === 'paused' && 'opacity-60')}>{t.text}</p>
          <p className={cn('mt-1.5 text-xs font-medium', phase === 'paused' ? 'text-[var(--focus-paused,#f5c26b)]' : phase === 'over' ? 'text-[var(--focus-run,#5fe0bd)]' : 'text-foreground/50')}>{phase === 'paused' ? 'Paused' : phase === 'over' ? 'Time’s up · end when you’re ready' : t.caption}</p>
        </div>
      </div>
      <Controls view={view} phase={phase} busy={busy} size="pip" onCommand={onCommand} onEnded={onEnded} />
    </div>
  )
}

export function FocusDock() {
  const pathname = usePathname()
  const s = useFollowedSession()
  const { view, elapsed, enabled } = s
  const [kind, setKind] = useState<PopOutKind>(null)
  const [mounted, setMounted] = useState(false)
  const [pip, setPip] = useState<Window | null>(null)
  const [videoOpen, setVideoOpen] = useState(false)
  const video = useRef<VideoPip | null>(null)
  const [corner, setCorner] = useState<Corner>('br')
  const [folded, setFolded] = useState(false)
  const [drag, setDrag] = useState<{ dx: number; dy: number } | null>(null)
  const [snapping, setSnapping] = useState(false)
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const dropped = useRef<{ left: number; top: number } | null>(null)
  const [drops, setDrops] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const baseTitle = useRef<string | null>(null)
  const baseIcon = useRef<string | null>(null)
  // A start from another place while this session runs (Dec 2026): switch?
  const [ask, setAsk] = useState<FocusSwitch | null>(null)
  const [switching, setSwitching] = useState(false)
  useEffect(() => {
    const on = (e: Event) => setAsk((e as CustomEvent<FocusSwitch>).detail)
    window.addEventListener(FOCUS_SWITCH_EVENT, on)
    return () => window.removeEventListener(FOCUS_SWITCH_EVENT, on)
  }, [])
  // The running session ends (saved, no rating) and the new one starts.
  const switchTo = async (w: FocusSwitch['wanted']) => {
    setSwitching(true)
    const ended = await s.command({ action: 'end', outcome: null })
    if (ended) await sendSessionCommand({ action: 'start', topicName: w.topicName, subjectName: w.subjectName, plannedMinutes: w.durationMinutes })
    setSwitching(false); setAsk(null)
  }

  useEffect(() => {
    setKind(popOutKind()); setMounted(true)
    const c = read(CORNER_KEY); if (c === 'tl' || c === 'tr' || c === 'bl' || c === 'br') setCorner(c)
    setFolded(read(FOLD_KEY) === '1')
  }, [])

  const phase = view ? phaseOf(view, elapsed) : 'paused'

  // ── Tab title and icon ──
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel~="icon"]')
    if (!enabled || !view) {
      if (baseTitle.current !== null) { document.title = baseTitle.current; baseTitle.current = null }
      if (baseIcon.current !== null && link) { link.href = baseIcon.current; baseIcon.current = null }
      return
    }
    if (baseTitle.current === null) baseTitle.current = document.title.replace(/^(▶|⏸|✓) [^·]*· ?/, '')
    document.title = tabTitle(view, elapsed)
    if (link) {
      if (baseIcon.current === null) baseIcon.current = link.href
      link.href = ringIcon(progressOf(view, elapsed), phase)
    }
  }, [enabled, view, elapsed, phase])
  // A page change sets its own title; take the clock back on the next second.
  useEffect(() => { baseTitle.current = null }, [pathname])

  // ── Safari's pop-out: prepared ahead, so the click can open it at once ──
  useEffect(() => {
    if (!enabled || kind !== 'video' || !view) return
    if (!video.current) video.current = new VideoPip({ onPause: () => void s.command({ action: 'pause' }), onResume: () => void s.command({ action: 'resume' }), onClosed: () => setVideoOpen(false) })
  }, [enabled, kind, view, s])
  useEffect(() => { if (view && video.current) video.current.sync(view, elapsed) }, [view, elapsed])
  useEffect(() => {
    if (view) return
    if (pip && !s.saved) { pip.close(); setPip(null) }
    if (video.current) { video.current.destroy(); video.current = null; setVideoOpen(false) }
  }, [view, pip, s.saved])
  // The "saved" card in the pop-out goes after a moment.
  useEffect(() => { if (pip && !view && s.saved) { const t = window.setTimeout(() => { pip.close(); setPip(null) }, 3500); return () => window.clearTimeout(t) } }, [pip, view, s.saved])

  // The last way out: a small window of its own (still inside the click).
  const openWindow = () => {
    const w = 360, h = 232
    const win = window.open('/focus/mini', 'kivo-focus-timer', `popup=yes,width=${w},height=${h},left=${window.screenX + window.outerWidth - w - 24},top=${window.screenY + 80}`)
    win?.focus()
  }
  const popOut = useCallback(() => {
    if (!enabled || !view) return
    if (kind === 'video' && video.current && video.current.supported()) { video.current.sync(view, elapsed); void video.current.request().then(() => setVideoOpen(true)).catch(() => openWindow()); return }
    const api = documentPip()
    if (!api) { openWindow(); return }
    if (api.window) { api.window.focus(); return }
    void api.requestWindow({ width: 360, height: 214 }).then(w => {
      copyStyles(w)
      w.document.title = 'Kio focus'
      w.addEventListener('pagehide', () => setPip(null))
      setPip(w)
    }).catch(() => {})
  }, [enabled, view, elapsed, kind])
  useEffect(() => {
    const on = () => popOut()
    window.addEventListener(POP_OUT_EVENT, on)
    return () => window.removeEventListener(POP_OUT_EVENT, on)
  }, [popOut])

  // ── Dragging to a corner ──
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button,a')) return
    start.current = { x: e.clientX, y: e.clientY, moved: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const st = start.current
    if (!st) return
    const dx = e.clientX - st.x, dy = e.clientY - st.y
    if (!st.moved && Math.hypot(dx, dy) < 5) return
    st.moved = true; setSnapping(false); setDrag({ dx, dy })
  }
  const onPointerUp = () => {
    const st = start.current
    start.current = null
    if (!st?.moved || !box.current) { setDrag(null); return }
    // Where it was dropped (drag included), then its corner; the layout
    // effect below animates from the one to the other.
    const r = box.current.getBoundingClientRect()
    dropped.current = { left: r.left, top: r.top }
    const next = nearestCorner(r.left + r.width / 2, r.top + r.height / 2, window.innerWidth, window.innerHeight)
    setSnapping(false); setDrag(null); setCorner(next); write(CORNER_KEY, next); setDrops(n => n + 1)
  }
  useLayoutEffect(() => {
    const from = dropped.current
    if (!from || !box.current) return
    dropped.current = null
    const to = box.current.getBoundingClientRect()
    setDrag({ dx: from.left - to.left, dy: from.top - to.top })
    const id = requestAnimationFrame(() => requestAnimationFrame(() => { setSnapping(true); setDrag(null) }))
    return () => cancelAnimationFrame(id)
  }, [drops])
  const toggleFold = (v: boolean) => { setFolded(v); write(FOLD_KEY, v ? '1' : '0') }

  const portal = pip ? createPortal(<PipFace view={view} elapsed={elapsed} busy={s.busy} saved={s.saved} onCommand={c => void s.command({ action: c })} onEnded={o => void s.command({ action: 'end', outcome: o })} />, pip.document.body) : null

  const hiddenHere = HIDDEN_ON.some(p => pathname === p || pathname.startsWith(`${p}/`))
  const canPop = enabled
  const place = { tl: 'left-4 top-4 lg:top-4', tr: 'right-4 top-14 lg:top-4', bl: 'left-4 bottom-4', br: 'right-4 bottom-4' }[corner]
  const style = drag ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined

  // Just ended here: a moment to say it was saved.
  // Drawn straight into <body>: a transformed ancestor would make "fixed" relative to it.
  const onBody = (node: React.ReactNode) => (mounted ? createPortal(node, document.body) : null)
  if (!view) {
    return <>{portal}{s.saved && !hiddenHere && onBody(
      <div className={cn('focus-dock fixed z-50 w-[min(19rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card p-3.5 shadow-float', place)} role="status" data-focus-dock-saved>
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--focus-run,#5fe0bd)]/15 text-[var(--focus-run,#5fe0bd)]"><Check className="size-4.5" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">Saved · {s.saved.minutes} min</p>
            <p className="truncate text-xs text-foreground/55">{s.saved.what} · <Link href="/progress#recent-sessions" className="underline-offset-2 hover:underline">Recent sessions</Link></p>
          </div>
          <button type="button" onClick={s.dismissSaved} aria-label="Dismiss" className="rounded-md p-1 text-foreground/45 hover:text-foreground"><X className="size-3.5" /></button>
        </div>
      </div>
    )}</>
  }
  if (hiddenHere) return portal

  const t = shownTime(view, elapsed)
  const progress = progressOf(view, elapsed)
  const caption = phase === 'paused' ? 'Paused' : phase === 'over' ? 'Time’s up' : t.caption

  return (
    <>
      {portal}
      {onBody(<div ref={box} role="region" aria-label={`Focus timer: ${whatOf(view)}`} style={style}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onTransitionEnd={() => setSnapping(false)}
        data-snapping={snapping && !drag ? 'true' : undefined} data-phase={phase} data-focus-dock={folded ? 'folded' : 'open'} data-corner={corner}
        className={cn('focus-dock fixed z-50 touch-none select-none border border-border bg-card shadow-float', drag ? 'cursor-grabbing' : 'cursor-grab', place,
          folded ? 'rounded-full py-1.5 pl-1.5 pr-2' : 'w-[min(19rem,calc(100vw-2rem))] rounded-2xl p-3', phase === 'over' && 'focus-dock-over')}>
        {ask && !folded && (
          <div className="mb-2.5 rounded-xl border border-border bg-white/[0.04] p-2.5 text-xs" role="alertdialog" aria-label="Switch topic" data-focus-switch>
            <p className="leading-snug text-foreground/80">You&apos;re focusing on <span className="font-semibold text-foreground">{ask.running}</span>. Switch to <span className="font-semibold text-foreground">{ask.wanted.topicName}</span>?</p>
            <div className="mt-2 flex gap-1.5">
              <button type="button" disabled={switching} onClick={() => void switchTo(ask.wanted)} className="h-7 rounded-lg bg-[var(--focus-run,#5fe0bd)] px-2.5 font-semibold text-[#06221c] disabled:opacity-50" data-focus-switch-yes>Switch</button>
              <button type="button" disabled={switching} onClick={() => setAsk(null)} className="h-7 rounded-lg px-2.5 font-medium text-foreground/70 hover:bg-white/[0.07]">Keep going</button>
            </div>
            <p className="mt-1.5 text-[11px] text-foreground/50">Switching saves what you&apos;ve done so far.</p>
          </div>
        )}
        {folded ? (
          <div className="flex items-center gap-2">
            <TimerRing size={34} stroke={3.5} progress={progress} phase={phase}>
              <button type="button" disabled={s.busy} onClick={() => void s.command({ action: view.status === 'in_progress' ? 'pause' : 'resume' })} aria-label={view.status === 'in_progress' ? 'Pause' : 'Resume'} className="grid size-7 place-items-center rounded-full text-foreground/80 hover:text-foreground">
                {view.status === 'in_progress' ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              </button>
            </TimerRing>
            <span role="timer" className={cn('font-mono text-[15px] font-semibold tabular-nums text-foreground', phase === 'paused' && 'opacity-60')}>{t.text}</span>
            <button type="button" onClick={() => toggleFold(false)} aria-label="Open the timer" className="grid size-7 place-items-center rounded-full text-foreground/55 hover:bg-white/[0.07] hover:text-foreground"><ChevronUp className="size-4" /></button>
          </div>
        ) : (
          <div className="focus-swap">
            <div className="flex items-center gap-3">
              <TimerRing size={52} stroke={4.5} progress={progress} phase={phase}>
                <span className={cn('size-2 rounded-full', phase === 'paused' ? 'bg-[var(--focus-paused,#f5c26b)]' : 'focus-live-dot bg-[var(--focus-run,#5fe0bd)]')} />
              </TimerRing>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-foreground/60">{whatOf(view)}</p>
                <p role="timer" aria-label={`${t.text} ${caption}`} className={cn('font-mono text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] tabular-nums text-foreground transition-opacity', phase === 'paused' && 'opacity-60')}>{t.text}</p>
                <p className={cn('text-[11px] font-medium', phase === 'paused' ? 'text-[var(--focus-paused,#f5c26b)]' : phase === 'over' ? 'text-[var(--focus-run,#5fe0bd)]' : 'text-foreground/45')}>{caption}</p>
              </div>
              <div className="flex flex-col items-center self-start">
                <button type="button" onClick={() => toggleFold(true)} aria-label="Fold the timer" className="grid size-7 place-items-center rounded-lg text-foreground/45 hover:bg-white/[0.07] hover:text-foreground"><ChevronDown className="size-4" /></button>
                <Link href="/focus" onClick={rememberFocusReturn} aria-label="Open the Focus room" className="grid size-7 place-items-center rounded-lg text-foreground/45 hover:bg-white/[0.07] hover:text-foreground"><Maximize2 className="size-3.5" /></Link>
              </div>
            </div>
            <div className="mt-2.5">
              <Controls view={view} phase={phase} busy={s.busy} size="dock" onCommand={c => void s.command({ action: c })} onEnded={o => void s.command({ action: 'end', outcome: o })} popOut={canPop && !pip && !videoOpen ? popOut : null} />
            </div>
          </div>
        )}
      </div>)}
    </>
  )
}

// A "Pop out timer" button for pages that show the session themselves (the
// Focus room, Home); hidden where the browser has no way to pop out.
export function PopOutButton({ className, label = 'Pop out timer' }: { className?: string; label?: string }) {
  const [ok, setOk] = useState(false)
  useEffect(() => setOk(true), [])
  if (!ok) return null
  return <button type="button" onClick={() => window.dispatchEvent(new Event(POP_OUT_EVENT))} className={className} data-pop-out><PictureInPicture2 className="size-4" /> {label}</button>
}
