'use client'

// The running session for everything that follows the learner around
// (floating timer, pop-out windows, tab title). Read from the server when a
// page opens, when the tab comes back, every 30 s while one is open, and at
// once when any place changes it (session-bus.ts); between readings the
// seconds are counted here, once a second, from the server's own figure.

import { useCallback, useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import type { NovaSessionCommand, NovaSessionResponse, NovaSessionView } from '@repo/api/nova/product/today.types'
import { fetchSession, sendSessionCommand } from '../nova-api'
import { onSessionChange } from '@/lib/focus/session-bus'
import { everySecond } from '@/lib/focus/ticker'

const SYNC_MS = 30_000

export function useFollowedSession() {
  const pathname = usePathname()
  const [state, setState] = useState<{ view: NovaSessionView; at: number } | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<{ minutes: number; what: string } | null>(null)

  const take = useCallback((r: NovaSessionResponse) => {
    if (!r.ok) return
    if (r.features) setEnabled(r.features.focusPip !== false)
    setState(r.session ? { view: r.session, at: Date.now() } : null)
    setNow(Date.now())
  }, [])
  const sync = useCallback(async () => take(await fetchSession()), [take])

  useEffect(() => { void sync() }, [pathname, sync])
  useEffect(() => {
    const onVisible = () => { if (!document.hidden) void sync() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    const off = onSessionChange(res => { if (res) take(res); else void sync() })
    return () => { document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', onVisible); off() }
  }, [sync, take])

  const running = state?.view.status === 'in_progress'
  useEffect(() => {
    if (!state) return
    const s = setInterval(() => { void sync() }, SYNC_MS)
    // The seconds keep coming in a hidden tab, so a popped-out timer never freezes.
    const stop = running ? everySecond(() => setNow(Date.now())) : null
    return () => { clearInterval(s); stop?.() }
  }, [state, running, sync])

  const elapsed = state ? state.view.elapsedSeconds + (running ? Math.max(0, Math.floor((now - state.at) / 1000)) : 0) : 0

  const command = useCallback(async (c: NovaSessionCommand) => {
    setBusy(true)
    const what = state?.view.topicName ?? state?.view.label ?? 'Focus'
    const r = await sendSessionCommand(c)
    setBusy(false)
    take(r)
    if (r.ok && c.action === 'end' && r.ended) { setSaved({ minutes: r.ended.minutes, what }); window.setTimeout(() => setSaved(null), 6000) }
    return r.ok
  }, [state, take])

  return { view: state?.view ?? null, elapsed, running, enabled, busy, saved, dismissSaved: () => setSaved(null), command, sync }
}
