'use client'

// "Your creature is waiting for a name" on Home (Dec 2026), until it is named
// on the Creature page or the card is dismissed (this browser).

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, X } from 'lucide-react'

const DISMISSED = 'kio-creature-card-dismissed'

export function CreatureNameCard() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    try { if (window.localStorage.getItem(DISMISSED) === '1') return } catch { /* show it */ }
    let live = true
    fetch('/api/me').then(r => (r.ok ? r.json() : null)).then(d => { if (live && d?.creatureNamed === false) setShow(true) }).catch(() => {})
    return () => { live = false }
  }, [])
  if (!show) return null
  const dismiss = () => { setShow(false); try { window.localStorage.setItem(DISMISSED, '1') } catch { /* this visit */ } }
  return (
    <div className="mx-auto mb-3 flex w-full max-w-7xl items-center gap-3 rounded-2xl border border-white/10 bg-card px-4 py-3 pt-3 text-sm max-lg:mt-12" data-creature-name-card>
      <span aria-hidden className="text-lg">🥚</span>
      <p className="min-w-0 flex-1 text-foreground/80">Your creature is waiting for a name.</p>
      <Link href="/creature" className="inline-flex items-center gap-1.5 font-medium text-action-ink hover:underline">Name it <ArrowRight aria-hidden className="size-3.5" /></Link>
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="rounded-md p-1 text-foreground/45 hover:text-foreground"><X className="size-3.5" /></button>
    </div>
  )
}
