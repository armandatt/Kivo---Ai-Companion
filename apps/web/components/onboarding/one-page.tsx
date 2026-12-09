'use client'

// Onboarding v4 (Dec 2026): one page, two questions.
//   1. What are you learning right now?  their words and/or a chip, and an
//      optional syllabus, PDF or screenshot
//   2. Any deadline?                      a date, or No fixed deadline
// The goal builds the first Knowledge Map: Build with Nova opens with it
// already in the message box (and the file attached), nothing sent until
// they send it. The deadline goes to the planner as a dated exam. Everything
// else is defaulted or learned later (onboarding-answers.ts, v4). Importing
// a roadmap someone sent (.kio, or an older .kivo) stays one click away:
// it is how a batch shares its maps.
//
// The server checks and stores the answers (POST /api/onboarding, version 4)
// and finishing twice changes nothing.

import { useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, CalendarDays, FileUp, LayoutTemplate, Loader2, Paperclip, X } from 'lucide-react'
import { GOAL_KINDS, GOAL_KIND_LABEL, GOAL_TEXT_MAX, ONBOARDING_V4, type GoalKind } from '@repo/api/nova/product/onboarding-answers'
import { KivoMark } from '@/components/brand/kivo-brand'
import { takeAfterSignup } from '@/lib/auth/after-signup'
import { FIRST_BUILD_KEY, type FirstBuild } from '@/lib/onboarding/first-build'
import { cn } from '@/lib/utils'

const FILE_ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp'
const FILE_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
// What one Build with Nova message can carry (templates-api FILES_TOTAL_BYTES).
const FILE_MAX = 3 * 1024 * 1024

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const prettyDay = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })

async function base64Of(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

// The first message to Nova, in the learner's own words.
export function firstMessage(text: string, kind: GoalKind | null, deadline: string | null): string {
  const what = text.trim() || (kind ? GOAL_KIND_LABEL[kind] : '')
  if (!what) return ''
  return `${what}${deadline ? `. My deadline is ${prettyDay(deadline)}.` : ''}`
}

export default function OnboardingOnePage() {
  const router = useRouter()
  const [text, setText] = useState('')
  const [kind, setKind] = useState<GoalKind | null>(null)
  const [deadline, setDeadline] = useState('')
  const [noDeadline, setNoDeadline] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [saving, setSaving] = useState<null | 'build' | 'import' | 'template'>(null)
  const [error, setError] = useState<{ field: 'goal' | 'deadline' | null; message: string } | null>(null)
  const picker = useRef<HTMLInputElement>(null)

  const hasGoal = text.trim().length > 0 || kind !== null
  const deadlineValue = noDeadline ? null : deadline || null
  const answered = hasGoal && (noDeadline || deadline !== '')

  function choose(f: File | undefined) {
    setFileError(null)
    if (!f) return
    if (!FILE_TYPES.includes(f.type)) { setFileError('A PDF, or a PNG, JPEG or WebP image.'); return }
    if (f.size > FILE_MAX) { setFileError('That file is over 3 MB. You can add a bigger one with Nova next.'); return }
    setFile(f)
  }

  async function finish(start: 'build' | 'import' | 'template') {
    if (saving) return
    setSaving(start)
    setError(null)
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version: ONBOARDING_V4, start,
          goal: { text: text.trim() || null, kind },
          deadline: start === 'build' ? deadlineValue : (deadline && !noDeadline ? deadline : null),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      })
      if (res.status === 401) { window.location.href = '/signin?from=/onboarding'; return }
      const result = await res.json().catch(() => null) as { success?: boolean; error?: string; field?: 'goal' | 'deadline' } | null
      if (!res.ok || !result?.success) {
        setError({ field: result?.field ?? null, message: result?.error ?? "That didn't save. Your answers are still here; try again." })
        return
      }
      const after = takeAfterSignup()
      if (start === 'import') { router.push(after ?? '/map/import'); return }
      if (start === 'template') { router.push(after ?? '/templates'); return }
      // Build with Nova opens with the goal in the box and the file attached.
      const handoff: FirstBuild = { text: firstMessage(text, kind, deadlineValue), file: null }
      if (file) handoff.file = { name: file.name, type: file.type, data: await base64Of(file) }
      try { window.sessionStorage.setItem(FIRST_BUILD_KEY, JSON.stringify(handoff)) } catch {
        // Too big for this tab's storage: the words go, the file is added again there.
        try { window.sessionStorage.setItem(FIRST_BUILD_KEY, JSON.stringify({ ...handoff, file: null, fileLeft: file?.name ?? null })) } catch { /* storage off */ }
      }
      router.push(after ?? '/build')
    } catch {
      setError({ field: null, message: "Couldn't reach Kio. Check your connection; your answers are still here." })
    } finally {
      setSaving(null)
    }
  }

  const submit = (e: FormEvent) => { e.preventDefault(); if (answered) void finish('build') }
  const chip = (on: boolean) => cn('rounded-full border px-3.5 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
    on ? 'border-action bg-action/15 text-foreground' : 'border-white/15 text-foreground/75 hover:border-white/30 hover:text-foreground')

  return (
    <div className="kivo-app">
      <div className="kivo-dark min-h-screen bg-background text-foreground">
        <form onSubmit={submit} className="mx-auto flex min-h-screen w-full max-w-xl flex-col px-4 pb-10 pt-6 sm:px-6 sm:pt-10" data-onboarding="v4">
          <header><KivoMark size={24} className="text-foreground/85" /></header>

          <section className="pt-10 sm:pt-14" aria-labelledby="q-goal">
            <h1 id="q-goal" className="text-[1.9rem] font-semibold leading-tight tracking-[-0.02em] sm:text-[2.3rem]">What are you learning right now?</h1>
            <p className="mt-2 text-[15px] leading-relaxed text-foreground/70">Nova builds your first Knowledge Map from this. Say it however you like.</p>
            <textarea value={text} onChange={e => { setText(e.target.value); setError(null) }} rows={3} maxLength={GOAL_TEXT_MAX}
              placeholder="e.g. Operating Systems and DBMS for my 5th semester at AKTU" aria-labelledby="q-goal" aria-invalid={error?.field === 'goal'}
              className="mt-5 w-full resize-none rounded-xl border border-white/15 bg-card px-4 py-3 text-[16px] leading-relaxed text-foreground placeholder:text-foreground/40 focus:border-action focus:outline-none" data-goal-text />
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Or choose one">
              {GOAL_KINDS.map(k => (
                <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(kind === k ? null : k); setError(null) }} className={chip(kind === k)} data-goal-kind={k}>{GOAL_KIND_LABEL[k]}</button>
              ))}
            </div>
            <div className="mt-4">
              <input ref={picker} type="file" accept={FILE_ACCEPT} hidden onChange={e => { choose(e.target.files?.[0]); e.target.value = '' }} data-goal-file-input />
              {file ? (
                <span className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-card px-3 py-1.5 text-sm text-foreground/85" data-goal-file>
                  <Paperclip aria-hidden className="size-3.5" /> {file.name}
                  <button type="button" onClick={() => setFile(null)} aria-label={`Remove ${file.name}`} className="rounded p-0.5 text-foreground/55 hover:text-foreground"><X className="size-3.5" /></button>
                </span>
              ) : (
                <button type="button" onClick={() => picker.current?.click()} className="inline-flex items-center gap-2 text-sm font-medium text-foreground/70 underline decoration-white/25 underline-offset-4 hover:text-foreground">
                  <Paperclip aria-hidden className="size-3.5" /> Attach a syllabus, PDF or screenshot <span className="text-foreground/45">(optional)</span>
                </button>
              )}
              {fileError && <p role="alert" className="mt-1.5 text-xs text-red-400">{fileError}</p>}
            </div>
          </section>

          <section className="pt-10" aria-labelledby="q-deadline">
            <h2 id="q-deadline" className="text-[1.4rem] font-semibold tracking-[-0.01em]">Any deadline?</h2>
            <p className="mt-1.5 text-[15px] text-foreground/70">Your next exam or due date. The planner puts what&apos;s due first.</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <label className={cn('inline-flex h-11 items-center gap-2 rounded-xl border bg-card px-3.5', noDeadline ? 'border-white/10 opacity-50' : 'border-white/15 focus-within:border-action')}>
                <CalendarDays aria-hidden className="size-4 text-foreground/60" />
                <span className="sr-only">Deadline date</span>
                <input type="date" min={today()} value={deadline} disabled={noDeadline} onChange={e => { setDeadline(e.target.value); setError(null) }}
                  aria-invalid={error?.field === 'deadline'} className="bg-transparent text-[15px] text-foreground [color-scheme:dark] focus:outline-none" data-deadline />
              </label>
              <button type="button" aria-pressed={noDeadline} onClick={() => { setNoDeadline(v => !v); setError(null) }} className={chip(noDeadline)} data-no-deadline>No fixed deadline</button>
            </div>
          </section>

          {error && <p role="alert" className="mt-6 text-sm text-red-400">{error.message}</p>}

          <div className="mt-10">
            <button type="submit" disabled={!answered || saving !== null}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-action px-6 text-[15px] font-semibold text-action-foreground transition-colors hover:bg-action-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50 sm:w-auto" data-onboarding-build>
              {saving === 'build' ? <><Loader2 aria-hidden className="size-4 animate-spin" /> Saving…</> : <>Build my first map <ArrowRight aria-hidden className="size-4" /></>}
            </button>
            <p className="mt-3 text-xs text-subtle">Nova drafts it with you; nothing is created until you approve it. Name, language and the rest can wait: change them any time in Settings.</p>
          </div>

          <nav className="mt-auto flex flex-wrap gap-x-6 gap-y-2 pt-12 text-sm" aria-label="Other ways to start">
            <button type="button" disabled={saving !== null} onClick={() => void finish('import')} className="inline-flex items-center gap-2 font-medium text-foreground/80 hover:text-foreground disabled:opacity-50" data-onboarding-import>
              {saving === 'import' ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <FileUp aria-hidden className="size-4" />} Import a roadmap (.kio or .kivo)
            </button>
            <button type="button" disabled={saving !== null} onClick={() => void finish('template')} className="inline-flex items-center gap-2 text-foreground/65 hover:text-foreground disabled:opacity-50" data-onboarding-template>
              {saving === 'template' ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <LayoutTemplate aria-hidden className="size-4" />} Start from a template
            </button>
          </nav>
        </form>
      </div>
    </div>
  )
}
