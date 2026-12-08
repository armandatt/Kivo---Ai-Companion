'use client'

// Naming the creature, the first time the Creature page is opened (Dec 2026):
// one-page onboarding no longer asks. Keeping the default counts as naming
// it, so this is asked once. Saved by the existing rename route.

import { useState, type FormEvent } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { CREATURE_NAME_MAX, DEFAULT_CREATURE_NAME } from '@repo/api/nova/product/onboarding-answers'

export async function saveCreatureName(name: string): Promise<boolean> {
  try {
    const r = await fetch('/api/creature-rename', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) })
    return r.ok
  } catch { return false }
}

export function NameCreature({ onNamed }: { onNamed: (name: string) => void }) {
  const [name, setName] = useState(DEFAULT_CREATURE_NAME)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const clean = name.trim()

  async function save(e?: FormEvent, value = clean) {
    e?.preventDefault()
    if (!value || saving) return
    setSaving(true); setError(null)
    const ok = await saveCreatureName(value)
    setSaving(false)
    if (ok) onNamed(value); else setError("That didn't save. Try again.")
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-90 flex justify-center px-4" data-name-creature>
      <form onSubmit={save} className="pointer-events-auto w-full max-w-sm rounded-2xl border border-white/15 bg-black/75 p-5 text-white shadow-2xl backdrop-blur-md">
        <p className="flex items-center gap-2 text-sm font-semibold"><Sparkles aria-hidden className="size-4 text-lime-300" /> Your creature is waiting for a name</p>
        <p className="mt-1 text-xs leading-relaxed text-white/60">It lives in this world and grows as you study. Nova is still Nova.</p>
        <label htmlFor="creature-name" className="sr-only">Creature name</label>
        <input id="creature-name" value={name} maxLength={CREATURE_NAME_MAX} onChange={e => setName(e.target.value)} autoFocus
          className="mt-3 h-11 w-full rounded-xl border border-white/20 bg-white/5 px-3.5 text-[15px] text-white focus:border-lime-300/70 focus:outline-none" />
        {error && <p role="alert" className="mt-2 text-xs text-red-300">{error}</p>}
        <div className="mt-3 flex items-center gap-2">
          <button type="submit" disabled={!clean || saving} className="inline-flex h-10 items-center gap-2 rounded-xl bg-lime-300 px-4 text-sm font-semibold text-black disabled:opacity-50">
            {saving && <Loader2 aria-hidden className="size-4 animate-spin" />} Name it
          </button>
          {clean !== DEFAULT_CREATURE_NAME && (
            <button type="button" disabled={saving} onClick={() => void save(undefined, DEFAULT_CREATURE_NAME)} className="h-10 rounded-xl px-3 text-sm text-white/70 hover:text-white">Keep {DEFAULT_CREATURE_NAME}</button>
          )}
        </div>
      </form>
    </div>
  )
}
