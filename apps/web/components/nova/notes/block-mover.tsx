'use client'

// Drag handles in the note's reader (Dec 2026): hover a block and a handle
// shows at its left; drag it onto another block to move it there (before it,
// or after it in the block's lower half). The move is a change to the note's
// text (note-format.ts moveBlock), saved like a checklist tick. Blocks are
// found by the place in the text the reader gives each one (data-at, data-to).

import { useRef, useState, type ReactNode } from 'react'
import { GripVertical } from 'lucide-react'

type Hover = { at: number; to: number; top: number; left: number }
const blockOf = (el: EventTarget | null, root: HTMLElement | null): HTMLElement | null => {
  let node = el instanceof HTMLElement ? el : null
  while (node && node !== root) {
    if (node.dataset.at !== undefined && node.dataset.to !== undefined && node.parentElement?.closest('[data-at]') == null) return node
    node = node.parentElement
  }
  return null
}

export function BlockMover({ children, onMove, enabled }: { children: ReactNode; onMove: (at: number, to: number, before: number) => void; enabled: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<Hover | null>(null)
  const [drop, setDrop] = useState<{ y: number; before: number } | null>(null)
  const dragging = useRef<{ at: number; to: number } | null>(null)

  const place = (el: HTMLElement): Hover => {
    const box = root.current!.getBoundingClientRect(), r = el.getBoundingClientRect()
    return { at: Number(el.dataset.at), to: Number(el.dataset.to), top: r.top - box.top, left: r.left - box.left }
  }
  if (!enabled) return <>{children}</>
  return (
    <div ref={root} className="relative"
      onMouseMove={e => { if (dragging.current) return; const el = blockOf(e.target, root.current); setHover(el ? place(el) : null) }}
      onMouseLeave={() => { if (!dragging.current) setHover(null) }}
      onDragOver={e => {
        if (!dragging.current) return
        const el = blockOf(e.target, root.current)
        if (!el) return
        e.preventDefault()
        const r = el.getBoundingClientRect(), box = root.current!.getBoundingClientRect()
        const lower = e.clientY > r.top + r.height / 2
        setDrop({ y: (lower ? r.bottom : r.top) - box.top, before: lower ? Number(el.dataset.to) : Number(el.dataset.at) })
      }}
      onDrop={e => {
        const from = dragging.current
        if (!from || !drop) return
        e.preventDefault()
        dragging.current = null; setDrop(null); setHover(null)
        onMove(from.at, from.to, drop.before)
      }}
      data-block-mover>
      {children}
      {hover && (
        <button type="button" draggable aria-label="Drag to move this block" title="Drag to move"
          onDragStart={e => { dragging.current = { at: hover.at, to: hover.to }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'kio-block') }}
          onDragEnd={() => { dragging.current = null; setDrop(null) }}
          style={{ top: hover.top + 2, left: hover.left - 26 }}
          className="absolute z-10 grid size-6 cursor-grab place-items-center rounded-md text-foreground/35 hover:bg-white/5 hover:text-foreground/70 active:cursor-grabbing max-lg:hidden" data-block-handle>
          <GripVertical className="size-4" />
        </button>
      )}
      {drop && <div aria-hidden className="pointer-events-none absolute inset-x-0 h-0.5 rounded bg-action" style={{ top: drop.y - 1 }} />}
    </div>
  )
}
