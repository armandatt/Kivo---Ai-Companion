'use client'

// The timer in a small window of its own (/focus/mini, 30 Nov): the pop-out
// for a browser with no Picture-in-Picture for it (Firefox; Safari when a
// stream can't be popped out). Same face, same session, same controls; it
// follows changes made anywhere else at once (session-bus.ts).

import { useEffect } from 'react'
import { tabTitle } from '@/lib/focus/timer-math'
import { useFollowedSession } from './use-followed-session'
import { PipFace } from './focus-dock'

export function MiniTimer() {
  const s = useFollowedSession()
  useEffect(() => { document.body.classList.add('focus-pip-body') }, [])
  useEffect(() => { document.title = s.view ? tabTitle(s.view, s.elapsed) : 'Kivo focus' }, [s.view, s.elapsed])
  return <PipFace view={s.view} elapsed={s.elapsed} busy={s.busy} saved={s.saved} onCommand={c => void s.command({ action: c })} onEnded={o => void s.command({ action: 'end', outcome: o })} />
}
