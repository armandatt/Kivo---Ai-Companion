'use client'

import { useCallback, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { TodayAction } from '@repo/api/nova/product/today.types'
import { sendSessionCommand } from './nova-api'

// Starting focus from anywhere (Dec 2026: focus never takes you away). One
// command to the session route; the page stays where it is and the floating
// timer (focus/focus-dock.tsx) picks the session up at once through the
// session bus. The session is filed on the topic it was started from, so no
// "What was this on?" question follows. While a start is in flight no
// second one is sent.
//
// One session at a time: a start while another is running changes nothing
// on the server, and the timer asks whether to switch (FOCUS_SWITCH_EVENT).
// `navigate: true` keeps the old behaviour (the Focus room) for the few
// places that ask for the full room.

export const FOCUS_SWITCH_EVENT = 'kivo:focus-switch'
export type FocusWanted = Pick<TodayAction, 'topicName' | 'subjectName' | 'durationMinutes'>
export type FocusSwitch = { running: string; wanted: FocusWanted }

const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()

export function useStartSession(opts: { navigate?: boolean } = {}) {
  const router = useRouter()
  const [starting, setStarting] = useState<string | null>(null)   // key of the block being started
  const [started, setStarted]   = useState<string | null>(null)   // key of the last one started here
  const [error, setError]       = useState<string | null>(null)
  const inFlight = useRef(false)

  const start = useCallback(async (action: FocusWanted, key: string = action.topicName) => {
    if (inFlight.current) return
    inFlight.current = true
    setStarting(key)
    setError(null)
    const res = await sendSessionCommand({
      action:         'start',
      topicName:      action.topicName,
      subjectName:    action.subjectName,
      plannedMinutes: action.durationMinutes,
    })
    inFlight.current = false
    setStarting(null)
    if (res.ok && res.session) {
      // Another session was already running: nothing changed; ask to switch.
      if (!same(res.session.topicName, action.topicName)) {
        window.dispatchEvent(new CustomEvent<FocusSwitch>(FOCUS_SWITCH_EVENT, { detail: { running: res.session.topicName ?? res.session.label ?? 'Focus', wanted: action } }))
        return
      }
      setStarted(key)
      if (opts.navigate) router.push('/focus')
      return
    }
    setError(res.ok ? 'The session did not start. Try again.' : res.message)
  }, [router, opts.navigate])

  return { start, starting, started, error }
}
