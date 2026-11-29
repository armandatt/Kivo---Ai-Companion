'use client'

// A focus session that follows you (29 Nov, FOCUS_PIP): the tab's title and
// icon carry the clock, and "Pop out timer" opens a small always-on-top
// window (Document Picture-in-Picture, Chrome/Edge 116+) with Pause, Resume
// and End. Everything reads the one session the server records: synced when
// a page opens, when the tab comes back, and every 30 s while one runs; the
// seconds in between are counted here from that reading, once a second at
// most. Closing the window changes nothing about the session. The server
// turns all of it off with FOCUS_PIP=off (GET /api/nova/session features).

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import type { NovaSessionOutcome, NovaSessionView } from '@repo/api/nova/product/today.types'
import { fetchSession, sendSessionCommand } from './nova-api'

const SYNC_MS = 30_000
export const POP_OUT_EVENT = 'kivo:focus-pop-out'

type DPiP = { requestWindow: (o: { width: number; height: number }) => Promise<Window>; window: Window | null }
const dpip = (): DPiP | null => (typeof window !== 'undefined' && 'documentPictureInPicture' in window ? (window as unknown as { documentPictureInPicture: DPiP }).documentPictureInPicture : null)
export const canPopOut = () => dpip() !== null

export const clockText = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}
// The tab title while a session is open (pure, tested).
export function focusTitle(v: { status: string; topicName: string | null; label?: string | null }, elapsed: number): string {
  const what = v.topicName ?? v.label ?? 'Focus'
  return v.status === 'in_progress' ? `▶ ${clockText(elapsed)} · ${what}` : `⏸ Paused · ${clockText(elapsed)}`
}

// A progress ring for the favicon: share of the planned time, or a full ring untimed.
function ringIcon(share: number, paused: boolean): string {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!
  g.lineWidth = 10; g.strokeStyle = 'rgba(127,127,127,0.35)'
  g.beginPath(); g.arc(32, 32, 24, 0, Math.PI * 2); g.stroke()
  g.strokeStyle = paused ? '#f5c26b' : '#5fe0bd'; g.lineCap = 'round'
  g.beginPath(); g.arc(32, 32, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, Math.min(1, share))); g.stroke()
  return c.toDataURL('image/png')
}

export function FocusFollow() {
  const pathname = usePathname()
  const [state, setState] = useState<{ view: NovaSessionView; at: number } | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [pip, setPip] = useState<Window | null>(null)
  const [ending, setEnding] = useState(false)
  const [busy, setBusy] = useState(false)
  const baseTitle = useRef<string | null>(null)
  const baseIcon = useRef<string | null>(null)

  const sync = useCallback(async () => {
    const r = await fetchSession()
    if (!r.ok) return
    setEnabled(r.features?.focusPip !== false)
    setState(r.session ? { view: r.session, at: Date.now() } : null)
    if (!r.session) setEnding(false)
  }, [])

  useEffect(() => { void sync() }, [pathname, sync])
  useEffect(() => {
    const onVisible = () => { if (!document.hidden) void sync() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [sync])
  const running = state?.view.status === 'in_progress'
  useEffect(() => {
    if (!state) return
    const s = setInterval(() => { void sync() }, SYNC_MS)
    const t = running ? setInterval(() => setNow(Date.now()), 1000) : null
    return () => { clearInterval(s); if (t) clearInterval(t) }
  }, [state, running, sync])

  const elapsed = state ? state.view.elapsedSeconds + (running ? Math.max(0, Math.floor((now - state.at) / 1000)) : 0) : 0

  // The tab's title and icon, and back as they were when the session is over.
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel~="icon"]')
    if (!enabled || !state) {
      if (baseTitle.current !== null) { document.title = baseTitle.current; baseTitle.current = null }
      if (baseIcon.current !== null && link) { link.href = baseIcon.current; baseIcon.current = null }
      return
    }
    if (baseTitle.current === null) baseTitle.current = document.title.replace(/^(▶|⏸) [^·]*· ?/, '')
    document.title = focusTitle(state.view, elapsed)
    if (link) {
      if (baseIcon.current === null) baseIcon.current = link.href
      const planned = state.view.plannedDurationMinutes * 60
      link.href = ringIcon(planned > 0 ? elapsed / planned : 1, !running)
    }
  }, [enabled, state, elapsed, running])

  // Pop out: from the Focus room or the running-session pill.
  const popOut = useCallback(async () => {
    const api = dpip()
    if (!api || !state || !enabled) return
    if (api.window) { api.window.focus(); return }
    const w = await api.requestWindow({ width: 300, height: 190 })
    w.document.title = 'Kivo focus'
    w.document.body.style.cssText = 'margin:0;background:#0b0d12;color:#f3f5f7;font-family:system-ui,-apple-system,sans-serif'
    w.addEventListener('pagehide', () => setPip(null))
    setPip(w)
  }, [state, enabled])
  useEffect(() => {
    const on = () => { void popOut() }
    window.addEventListener(POP_OUT_EVENT, on)
    return () => window.removeEventListener(POP_OUT_EVENT, on)
  }, [popOut])
  // The session ended elsewhere: the window has nothing left to show.
  useEffect(() => { if (pip && !state) { pip.close(); setPip(null) } }, [pip, state])

  const command = async (body: Parameters<typeof sendSessionCommand>[0]) => {
    setBusy(true)
    const r = await sendSessionCommand(body)
    setBusy(false)
    if (r.ok) setState(r.session ? { view: r.session, at: Date.now() } : null)
    if (r.ok && body.action === 'end') setEnding(false)
  }

  if (!enabled || !pip || !state) return null
  const v = state.view
  const btn = 'flex:1;height:34px;border-radius:10px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.06);color:inherit;font:600 13px system-ui;cursor:pointer'
  const css = (s: string) => Object.fromEntries(s.split(';').filter(Boolean).map(d => { const [k, ...val] = d.split(':'); return [k!.trim().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()), val.join(':').trim()] }))
  return createPortal(
    <div style={css('padding:14px 16px;display:flex;flex-direction:column;gap:10px;height:100vh;box-sizing:border-box')} data-focus-pip>
      <div style={css('font-size:12px;opacity:0.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis')}>{v.topicName ?? v.label ?? 'Focus'}</div>
      <div style={css('font:600 38px ui-monospace,SFMono-Regular,monospace;letter-spacing:-0.02em')}>{clockText(elapsed)}{!running && <span style={css('font:600 12px system-ui;color:#f5c26b;margin-left:8px')}>Paused</span>}</div>
      {ending ? (
        <div style={css('display:grid;grid-template-columns:1fr 1fr;gap:6px')}>
          {(['struggled', 'okay', 'good', 'crushed_it'] as NovaSessionOutcome[]).map(o => (
            <button key={o} type="button" disabled={busy} onClick={() => void command({ action: 'end', outcome: o })} style={css(btn)}>{o === 'crushed_it' ? 'Crushed it' : o[0]!.toUpperCase() + o.slice(1)}</button>
          ))}
        </div>
      ) : (
        <div style={css('display:flex;gap:8px')}>
          <button type="button" disabled={busy} onClick={() => void command({ action: running ? 'pause' : 'resume' })} style={css(btn)}>{running ? 'Pause' : 'Resume'}</button>
          <button type="button" disabled={busy} onClick={() => setEnding(true)} style={css(btn)}>End</button>
        </div>
      )}
      {ending && <div style={css('font-size:11px;opacity:0.6')}>How did it go? Then say what it was on in Kivo.</div>}
    </div>,
    pip.document.body,
  )
}

// The button that opens it, where the session is shown (hidden where unsupported).
export function PopOutButton({ className, label = 'Pop out timer' }: { className?: string; label?: string }) {
  const [ok, setOk] = useState(false)
  useEffect(() => setOk(canPopOut()), [])
  if (!ok) return null
  return <button type="button" onClick={() => window.dispatchEvent(new Event(POP_OUT_EVENT))} className={className} data-pop-out>{label}</button>
}
