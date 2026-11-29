// The focus timer's arithmetic, shared by the floating timer, the pop-out
// windows and the tab title (29–30 Nov). Pure: tested on its own.

export type TimerPhase = 'running' | 'paused' | 'over'
export interface TimerView { status: string; plannedDurationMinutes: number; topicName: string | null; label?: string | null }

export const clockText = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export const whatOf = (v: Pick<TimerView, 'topicName' | 'label'>) => v.topicName ?? v.label ?? 'Focus'

// Where the session stands: over once a planned length has passed (paused wins).
export function phaseOf(v: TimerView, elapsed: number): TimerPhase {
  if (v.status !== 'in_progress') return 'paused'
  const planned = v.plannedDurationMinutes * 60
  return planned > 0 && elapsed >= planned ? 'over' : 'running'
}

// 0–1 of the planned length; an untimed session fills each 25 minutes, so the ring still moves.
export function progressOf(v: TimerView, elapsed: number): number {
  const planned = v.plannedDurationMinutes * 60
  if (planned > 0) return Math.min(1, Math.max(0, elapsed / planned))
  return (Math.max(0, elapsed) % 1500) / 1500
}

// What the big number shows: time left on a timed session, time so far when
// untimed, and "+mm:ss" past the planned length.
export function shownTime(v: TimerView, elapsed: number): { text: string; caption: string } {
  const planned = v.plannedDurationMinutes * 60
  if (planned <= 0) return { text: clockText(elapsed), caption: 'focused' }
  if (elapsed >= planned) return { text: `+${clockText(elapsed - planned)}`, caption: 'over plan' }
  return { text: clockText(planned - elapsed), caption: 'left' }
}

// The tab's title while a session is open.
export function tabTitle(v: TimerView, elapsed: number): string {
  const phase = phaseOf(v, elapsed)
  const t = shownTime(v, elapsed).text
  if (phase === 'paused') return `⏸ Paused · ${t}`
  if (phase === 'over') return `✓ Time’s up · ${whatOf(v)}`
  return `▶ ${t} · ${whatOf(v)}`
}

// The nearest corner to a point, for the draggable timer.
export type Corner = 'tl' | 'tr' | 'bl' | 'br'
export function nearestCorner(x: number, y: number, width: number, height: number): Corner {
  return `${y < height / 2 ? 't' : 'b'}${x < width / 2 ? 'l' : 'r'}` as Corner
}
