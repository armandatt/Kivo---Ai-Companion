// The focus timer's ring: progress of the planned length (an untimed session
// fills each 25 minutes), teal while running, amber when paused, a soft
// pulse once the planned time is up. Drawn the same in the floating timer
// and the pop-out window.

import type { TimerPhase } from '@/lib/focus/timer-math'

export function TimerRing({ size, stroke, progress, phase, children }: { size: number; stroke: number; progress: number; phase: TimerPhase; children?: React.ReactNode }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const color = phase === 'paused' ? 'var(--focus-paused, #f5c26b)' : 'var(--focus-run, #5fe0bd)'
  return (
    <span className="focus-ring relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} data-phase={phase}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="absolute inset-0 -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.14} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - progress)} className="focus-ring-arc" />
      </svg>
      {children}
    </span>
  )
}
