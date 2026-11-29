'use client'

// "How this is calculated" (MASTERY_V2, 29 Nov): the memory-strength formula
// with the learner's own numbers, from the engine's own working
// (engines/memory-strength.ts memoryWorking), so what is shown is what the
// bar is. Explained in full at /docs/memory-strength.

import Link from 'next/link'
import { MEMORY_LABEL_TEXT, memoryWorking, type MemoryStrength } from '@repo/api/nova/engines/memory-strength'

export function MemoryWorking({ m }: { m: MemoryStrength }) {
  const w = memoryWorking(m)
  if (!w) return <p className="text-xs leading-relaxed text-subtle" data-memory-working>No finished focus session of 10 minutes or more on this yet, so there is no memory strength: it shows as New.</p>
  return (
    <div className="space-y-1.5 rounded-xl border border-white/8 bg-white/[0.02] p-3 text-[12.5px] leading-relaxed text-foreground/80" data-memory-working>
      <h3 className="text-xs font-semibold text-foreground">How this is calculated</h3>
      <p><span className="font-semibold text-foreground">Memory strength: {m.percent}%</span> ({MEMORY_LABEL_TEXT[m.label]}{m.early ? ', early estimate' : ''}): how likely you are to remember this today. It fades over time and gets stronger each time you study.</p>
      <p className="font-mono text-[11.5px] text-foreground/70">{w.formula}</p>
      <p>For you: {w.mine}</p>
      <ul className="list-disc space-y-0.5 pl-4 text-foreground/70">{w.growth.map(g => <li key={g}>{g}</li>)}</ul>
      <p>{w.review} Only finished focus sessions of 10 minutes or more count. Ratings are your own, so this is an estimate, not a test score. Whether you call the topic Completed is separate and never changes this.</p>
      <Link href="/docs/memory-strength" className="inline-block text-xs font-medium text-nova-ink hover:underline">More about memory strength</Link>
    </div>
  )
}
