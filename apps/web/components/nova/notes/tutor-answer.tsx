'use client'

// A Tutor v2 answer (NOVA_TUTOR_V2, Dec 2026): one Markdown answer drawn by
// NovaMarkdown, in the notes' typography; the sources it used as numbers
// ([1], [2]) beside the sentences and as chips under it, each opening the
// exact passage (the note's own passage is shown in the note, lit; another
// note or a saved page opens); "Exam-style answer" when it is one; at most
// one refresher offer, worded here from what code checked (a topic of
// theirs that is Shaky or not started); and the follow-up chips: Simpler ·
// Go deeper · Example · Exam answer · Quiz me. Each chip sends the question
// and this answer with it, so the follow-up builds on it. Each is one Nova
// request: said once, the first time a chip is used.

import Link from 'next/link'
import { useState } from 'react'
import { BookMarked, FileText, Globe, GraduationCap, Layers, ListChecks, RotateCcw, Sparkles, Timer, Wand2 } from 'lucide-react'
import type { NoteAssistSource } from '@repo/api/nova/product/note-assist.types'
import type { ExamMarks, TutorReply } from '@repo/api/nova/product/note-tutor.types'
import type { NoteRef } from '@repo/api/nova/product/note-outline'
import { NovaMarkdown } from '../markdown/nova-markdown'
import type { TutorAsk } from './tutor-session'

const CHIP_NOTE_KEY = 'kivo-tutor-chip-credit-seen'
const chipClass = 'inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-xs text-foreground/75 transition-colors hover:border-nova/50 hover:text-foreground disabled:opacity-50'

export const sourceHref = (s: NoteAssistSource) => (s.kind === 'note' ? `/notes/${encodeURIComponent(s.recordId)}` : `/saved?page=${encodeURIComponent(s.recordId)}`)
const seenChipNote = () => { try { return window.localStorage.getItem(CHIP_NOTE_KEY) === '1' } catch { return true } }
const markChipNote = () => { try { window.localStorage.setItem(CHIP_NOTE_KEY, '1') } catch { /* private window: say it again next time */ } }

// The numbered sources of an answer, from what code checked (reply.cited).
export function numberedSources(reply: TutorReply): Array<{ n: number; source: NoteAssistSource; refs: NoteRef[] }> {
  return (reply.cited ?? []).flatMap((id, i) => {
    const source = reply.sources.find(s => s.id === id)
    if (!source) return []
    return [{ n: i + 1, source, refs: id === 'S1' ? reply.sections[0]?.refs ?? [] : [] }]
  })
}

// What a chip sends: its mode, the question and this answer, the passage.
export type ChipKind = 'simpler' | 'deeper' | 'example' | 'exam' | 'quiz'
export function chipAsk(reply: TutorReply, question: string, kind: ChipKind, marks?: ExamMarks): TutorAsk {
  const followUpOf = { question, answer: reply.sections[0]?.text ?? '' }
  const passage = reply.passage?.text
  switch (kind) {
    case 'simpler': return { mode: 'simpler', label: 'Simpler', followUpOf, passage }
    case 'deeper':  return { mode: 'deeper', label: 'Go deeper', followUpOf, passage }
    case 'example': return { mode: 'example', label: 'Example', followUpOf, passage }
    case 'exam':    return { mode: 'exam', marks: marks ?? 5, label: `Exam answer · ${marks ?? 5} marks`, followUpOf, passage }
    case 'quiz':    return { mode: 'practice', label: 'Quiz me', followUpOf, passage }
  }
}

export function TutorAnswer({ reply, question, busy, showRefresher, onAsk, onReveal, onFocus }: {
  reply: TutorReply
  // What the learner asked, for the follow-ups (the bubble's line).
  question: string
  busy: boolean
  showRefresher: boolean
  onAsk: (ask: TutorAsk) => void
  onReveal: (ref: NoteRef) => void
  onFocus?: () => void
}) {
  const [marksOpen, setMarksOpen] = useState(false)
  const [chipNote, setChipNote] = useState(false)
  const answer = reply.sections[0]?.text ?? ''
  const numbered = numberedSources(reply)
  const chip = (kind: ChipKind, marks?: ExamMarks) => {
    if (!seenChipNote()) { markChipNote(); setChipNote(true) }
    setMarksOpen(false)
    onAsk(chipAsk(reply, question, kind, marks))
  }

  // [S2] in the text: its number, opening the source.
  const cite = (label: string, key: string) => {
    const at = numbered.find(x => x.source.id === label)
    if (!at) return null
    const mark = <sup className="nova-cite mx-px font-sans text-[10px] font-semibold">[{at.n}]</sup>
    if (at.source.id === 'S1') {
      const ref = at.refs[0]
      return ref
        ? <button key={key} type="button" onClick={() => onReveal(ref)} title={`Show in your note: “${ref.excerpt}”`} className="text-nova-ink hover:underline" data-cite={at.n}>{mark}</button>
        : <span key={key} className="text-nova-ink" title={at.source.title} data-cite={at.n}>{mark}</span>
    }
    return <Link key={key} href={sourceHref(at.source)} title={at.source.title} className="text-nova-ink no-underline hover:underline" data-cite={at.n}>{mark}</Link>
  }

  return (
    <div className="space-y-3" data-tutor-answer>
      {reply.examMarks && (
        <p className="inline-flex items-center gap-1.5 rounded-full bg-nova/12 px-2.5 py-0.5 text-[11px] font-semibold text-nova-ink" data-exam-marks={reply.examMarks}>
          <GraduationCap className="size-3.5" aria-hidden /> Exam-style answer · {reply.examMarks} marks
        </p>
      )}
      {reply.refresher && showRefresher && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-amber-300/[0.07] px-3 py-2 text-xs text-foreground/80" data-tutor-refresher={reply.refresher.state}>
          <span>This builds on <strong className="font-semibold text-foreground">{reply.refresher.topic}</strong>, which is {reply.refresher.state === 'shaky' ? 'Shaky' : 'not started yet'} for you. Quick refresher?</span>
          <span className="flex gap-1.5">
            <button type="button" className={chipClass} disabled={busy} onClick={() => onAsk({ mode: 'explain', message: `Give me a two-line refresher on ${reply.refresher!.topic}.` })} data-refresher-ask>
              <RotateCcw className="size-3" aria-hidden /> Refresher
            </button>
            <Link className={chipClass} href={`/map?focus=${encodeURIComponent(`topic:${reply.refresher.topicId}`)}`} data-refresher-map>On the map</Link>
          </span>
        </div>
      )}

      <NovaMarkdown text={answer} cite={cite} />

      {numbered.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5" data-tutor-source-chips>
          {numbered.flatMap(({ n, source, refs }) => {
            const label = source.kind === 'resource' ? `Saved page · ${source.title}` : source.title
            // One chip per place in the note: two passages under one heading are one chip.
            if (source.id === 'S1' && refs.length) return refs.filter((r, i) => refs.findIndex(x => (x.heading ?? x.excerpt) === (r.heading ?? r.excerpt)) === i).map(r => (
              <button key={`${n}-${r.hash}`} type="button" onClick={() => onReveal(r)} title={`Show in your note: “${r.excerpt}”`}
                className="inline-flex max-w-full items-center gap-1 rounded-md bg-nova/[0.08] px-2 py-0.5 text-[11px] font-medium text-nova-ink hover:bg-nova/15" data-source-chip={n}>
                <BookMarked className="size-3 shrink-0" aria-hidden /><span className="truncate">[{n}] {label} · {r.heading ?? r.excerpt}</span>
              </button>
            ))
            if (source.id === 'S1') return [<span key={n} className="inline-flex items-center gap-1 rounded-md bg-nova/[0.08] px-2 py-0.5 text-[11px] font-medium text-nova-ink" data-source-chip={n}><BookMarked className="size-3" aria-hidden />[{n}] {label}</span>]
            const Icon = source.kind === 'resource' ? Globe : FileText
            return [(
              <Link key={n} href={sourceHref(source)} className="inline-flex max-w-full items-center gap-1 rounded-md bg-nova/[0.08] px-2 py-0.5 text-[11px] font-medium text-nova-ink no-underline hover:bg-nova/15" data-source-chip={n}>
                <Icon className="size-3 shrink-0" aria-hidden /><span className="truncate">[{n}] {label}</span>
              </Link>
            )]
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 pt-1" data-tutor-chips>
        <button type="button" className={chipClass} disabled={busy} onClick={() => chip('simpler')} data-chip="simpler"><Sparkles className="size-3" aria-hidden /> Simpler</button>
        <button type="button" className={chipClass} disabled={busy} onClick={() => chip('deeper')} data-chip="deeper"><Layers className="size-3" aria-hidden /> Go deeper</button>
        <button type="button" className={chipClass} disabled={busy} onClick={() => chip('example')} data-chip="example"><Wand2 className="size-3" aria-hidden /> Example</button>
        <span className="relative">
          <button type="button" className={chipClass} disabled={busy} aria-expanded={marksOpen} onClick={() => setMarksOpen(o => !o)} data-chip="exam"><GraduationCap className="size-3" aria-hidden /> Exam answer</button>
          {marksOpen && (
            <span className="absolute left-0 top-full z-10 mt-1 flex gap-1 rounded-lg border border-white/10 bg-background p-1 shadow-lg" role="group" aria-label="Marks" data-exam-picker>
              {([2, 5, 10] as ExamMarks[]).map(m => (
                <button key={m} type="button" className="rounded-md px-2.5 py-1 text-xs font-medium text-foreground/80 hover:bg-nova/15 hover:text-foreground" onClick={() => chip('exam', m)} data-marks={m}>{m} marks</button>
              ))}
            </span>
          )}
        </span>
        <button type="button" className={chipClass} disabled={busy} onClick={() => chip('quiz')} data-chip="quiz"><ListChecks className="size-3" aria-hidden /> Quiz me</button>
        {onFocus && <button type="button" className={chipClass} onClick={onFocus} title="Start a focus session on this topic, here" data-chip="focus"><Timer className="size-3" aria-hidden /> Focus on this</button>}
      </div>
      {chipNote && <p className="text-[11px] text-subtle" data-chip-credit-note>Each of these is a new answer and uses 1 Nova credit.</p>}
    </div>
  )
}
