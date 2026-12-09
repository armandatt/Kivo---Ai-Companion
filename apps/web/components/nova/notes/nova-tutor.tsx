'use client'

// Nova, the tutor beside the note. The learner asks about the note or a
// passage they chose, and Nova teaches from it: an explanation, an example,
// a walk-through, a question to check they have it, an exercise and its
// feedback, a quiz, ideas, flashcards, an organised version. Each request is
// one call to /api/nova/notes/:id/tutor, made only when the learner asks.
//
// What the panel says it is doing is what is happening: saving the latest
// edits first (so Nova reads the note as it is on screen), then one request
// in flight, named by what was asked; "waiting for your answer" only while
// an exercise is open. A reply's words show as the model writes them, when the
// provider gives them; the checked reply then replaces them, with its
// formatting, and eases in part by part (at once with reduced motion). A
// screenshot pasted, dropped or chosen goes with one message, through the same
// files check as Build with Nova, and is not kept. Stop abandons the request;
// nothing is changed either way. Anything that goes into the note goes
// through onInsert, which previews it and asks.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Paperclip, RotateCcw, Send, Square, X } from 'lucide-react'
import type { NoteDetail } from '@repo/api/nova/product/notes.types'
import type { TutorMode, TutorReply } from '@repo/api/nova/product/note-tutor.types'
import { TUTOR_MESSAGE_MAX } from '@repo/api/nova/product/note-tutor.types'
import { askTutor, getConversation, putConversation } from './tutor-api'
import { ACCEPT, AttachmentTray, useAttachments, useDropZone } from '../attachments'
import { earlierImages, isImage, newImageKey, storeImageData } from './note-image-upload'
import { ThinkingDots, useFollowBottom } from '../chat-ui'
import { NovaMarkdown } from '../markdown/nova-markdown'
import type { EditAsk } from './nova-editor'
import { ReplyView, type Insert, type Reveal } from './tutor-playground'
import { useStartSession } from '../use-start-session'
import {
  MODE_LABEL, MODE_WORK, askLine, canRetry, historyOf, loadConversation, mergeEntries, nextActions, openExercise, resultsOf, saveConversation, storable,
  type TutorAsk, type TutorEntry, type TutorWork,
} from './tutor-session'

export interface Passage { text: string }

type Pending = { ask: TutorAsk; stage: 'saving' | 'asking'; since: number; controller: AbortController }

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
const tabStore = () => { try { return window.sessionStorage } catch { return null } }

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t) }, [])
  return <span className="tabular-nums">{Math.max(0, Math.round((now - since) / 1000))}s</span>
}

// Where an exercise being answered came from, for the log of checks: the
// reply that set it, and the chip that asked for it.
function exerciseOrigin(entries: TutorEntry[], question: string): 'quiz_me' | 'practice' | 'check' {
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i]!
    if (e.role !== 'nova' || e.reply.exercise?.question !== question) continue
    for (let j = i - 1; j >= 0; j--) { const l = entries[j]!; if (l.role === 'learner') { if (l.ask.label === 'Quiz me') return 'quiz_me'; break } }
    return e.reply.mode === 'check' ? 'check' : 'practice'
  }
  return 'practice'
}

// The learner's words a reply answers (its chips send them with the answer).
function questionBefore(entries: TutorEntry[], index: number): string {
  for (let i = index - 1; i >= 0; i--) { const e = entries[i]!; if (e.role === 'learner') return askLine(e.ask) }
  return ''
}
// A refresher is offered once per topic in a conversation.
function firstRefresher(entries: TutorEntry[], index: number): boolean {
  const e = entries[index]
  const topic = e?.role === 'nova' ? e.reply.refresher?.topicId : undefined
  return !!topic && !entries.slice(0, index).some(x => x.role === 'nova' && x.reply.refresher?.topicId === topic)
}

export function NovaTutor({ note, passage, onClearPassage, ensureSaved, version, onInsert, onUseTitle, onReveal, onEditor, header, autoAsk, onAutoAsked, inputRef }: {
  note: NoteDetail | null
  passage: Passage | null
  onClearPassage: () => void
  // Saves what is typed, if anything, so Nova reads the note on screen.
  // false: it could not be saved.
  ensureSaved: () => Promise<boolean>
  // The note's saved version, read when a request is sent.
  version: () => string | null
  onInsert: Insert
  onUseTitle: (title: string) => void
  // Shows a passage a reply rests on in the note.
  onReveal: Reveal
  // Hands a request to the editor: what Nova wrote, to be worked into the
  // note, or a change the learner asked the tutor for (the tutor never
  // changes the note, so it passes such a request on).
  onEditor?: (ask: EditAsk) => void
  // The panel's header (note-editor.tsx: Nova's mark, Tutor or Editor, close),
  // given what Nova is doing now; clear: start a new conversation, when there is one.
  header: (status: React.ReactNode, working: boolean, clear: (() => void) | null) => React.ReactNode
  // A mode to run once on open (the capture page's "Organise with Nova").
  autoAsk?: TutorMode | null
  onAutoAsked?: () => void
  inputRef?: React.RefObject<HTMLTextAreaElement | null>
}) {
  const focus = useStartSession()
  const noteId = note?.id ?? null
  const [entries, setEntries] = useState<TutorEntry[]>([])
  const [fresh, setFresh] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [input, setInput] = useState('')
  const [announce, setAnnounce] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const ownInput = useRef<HTMLTextAreaElement>(null)
  const box = inputRef ?? ownInput
  const entriesRef = useRef(entries)
  entriesRef.current = entries
  const files = useAttachments()
  const panel = useRef<HTMLElement>(null)
  const filePicker = useRef<HTMLInputElement>(null)
  const drop = useDropZone(panel, list => files.add(list), !!note)
  const [live, setLive] = useState('')
  // Previews of what was sent are let go with the panel.
  const previews = useRef<string[]>([])
  useEffect(() => () => { for (const url of previews.current) URL.revokeObjectURL(url) }, [])

  // Each note has its own conversation, kept on the server (1 Dec) so a
  // reload, a new tab or another device shows it, and in this tab for an
  // instant first paint and offline. Nothing is saved for a note before its
  // conversation is loaded: before 1 Dec the first render saved the empty
  // list over the stored one, which lost it.
  const loadedFor = useRef<string | null>(null)
  const keptVersion = useRef(0)
  useEffect(() => {
    loadedFor.current = null
    keptVersion.current = 0
    setFresh(null)
    if (!noteId) { setEntries([]); return }
    setEntries(loadConversation(tabStore(), noteId))
    let live = true
    void getConversation(noteId).then(kept => {
      if (!live) return
      loadedFor.current = noteId
      if (kept) { keptVersion.current = kept.version; setEntries(cur => mergeEntries(cur, kept.entries)) }
      else setEntries(cur => [...cur])
    })
    return () => { live = false }
  }, [noteId])
  const keptIds = useRef<string>('')
  useEffect(() => {
    if (!noteId || loadedFor.current !== noteId) return
    saveConversation(tabStore(), noteId, entries)
    const ids = entries.map(e => e.id).join(',')
    if (pending || ids === keptIds.current) return
    const t = window.setTimeout(() => {
      void putConversation(noteId, storable(entries), keptVersion.current).then(res => {
        if (loadedFor.current !== noteId) return
        if (res.ok) { keptVersion.current = res.version; keptIds.current = ids; return }
        // Written elsewhere meanwhile (another tab or device): both, merged.
        if (res.conflict) { keptVersion.current = res.conflict.version; setEntries(cur => mergeEntries(cur, res.conflict!.entries)) }
      })
    }, 700)
    return () => window.clearTimeout(t)
  }, [noteId, entries, pending])
  // A request still running for the note that was left is abandoned.
  useEffect(() => () => pending?.controller.abort(), [noteId]) // eslint-disable-line react-hooks/exhaustive-deps

  const followBottom = useFollowBottom(listRef, [entries.length, pending?.stage, live.length])

  const send = useCallback(async (ask: TutorAsk) => {
    if (!noteId || pending) return
    const before = entriesRef.current
    const evaluating = ask.mode === 'evaluate' ? openExercise(before)?.entry.id ?? null : null
    const controller = new AbortController()
    followBottom()
    setLive('')
    const askId = newId()
    setEntries(list => [...list, { id: askId, role: 'learner', ask, at: Date.now() }])
    setPending({ ask, stage: 'saving', since: Date.now(), controller })
    setAnnounce('')

    const saved = await ensureSaved()
    if (controller.signal.aborted) return
    if (!saved) {
      setPending(null)
      setEntries(list => [...list, { id: newId(), role: 'error', ask, at: Date.now(), message: "Your latest edits aren't saved, so Nova would read an older version of the note. Save them, then try again." }])
      return
    }
    // Screenshots are stored on the note first, then named by id. The same key
    // on a retry stores nothing twice; a failure leaves them to try again.
    if (ask.toStore?.length) {
      const ids: string[] = []
      for (const f of ask.toStore) {
        const r = await storeImageData(noteId, f.data, f.key)
        if (controller.signal.aborted) return
        if (!r.ok) {
          setPending(null)
          setEntries(list => [...list, { id: newId(), role: 'error', ask, at: Date.now(), message: `${r.message}${r.retry ? '' : ' Remove it and try again without it.'}` }])
          setAnnounce(r.message)
          return
        }
        ids.push(r.id)
      }
      ask = { ...ask, images: [...(ask.images ?? []), ...ids], toStore: undefined }
      const stored = ask
      setEntries(list => list.map(e => (e.id === askId && e.role === 'learner' ? { ...e, ask: stored } : e)))
    }
    setPending(p => (p ? { ...p, stage: 'asking' } : p))
    // Images from the last messages go again, so "and the second one?" still sees them.
    const earlier = earlierImages(before.flatMap(e => (e.role === 'learner' ? [e.ask] : [])), ask.images ?? [])
    const res = await askTutor(noteId, {
      mode: ask.mode, message: ask.message, selection: ask.passage, noteVersion: version() ?? undefined,
      history: historyOf(before), results: resultsOf(before), exercise: ask.exercise, answer: ask.answer,
      ...(ask.marks ? { marks: ask.marks } : {}),
      ...(ask.mode === 'evaluate' && ask.exercise ? { origin: exerciseOrigin(before, ask.exercise.question) } : {}),
      ...(ask.followUpOf ? { followUpOf: ask.followUpOf } : {}),
      ...(ask.files?.length ? { files: ask.files } : {}),
      ...(ask.images?.length ? { images: ask.images } : {}),
      ...(earlier.length ? { earlierImages: earlier } : {}),
    }, controller.signal, setLive)
    setPending(null)
    setLive('')
    if (!res.ok) {
      if (res.error === 'aborted') { setEntries(list => [...list, { id: newId(), role: 'stopped', ask, at: Date.now() }]); return }
      setEntries(list => [...list, { id: newId(), role: 'error', ask, at: Date.now(), message: res.message }])
      setAnnounce(res.message)
      return
    }
    const id = newId()
    setFresh(id)
    setEntries(list => [
      ...list.map(e => (e.id === evaluating && e.role === 'nova' ? { ...e, work: { ...e.work, checked: true } } : e)),
      { id, role: 'nova', reply: res as TutorReply, work: {}, at: Date.now() },
    ])
    // The learner asked for a change to the note: the editor drafts it, as
    // changes to the sections concerned, for them to approve.
    if ((res as TutorReply).editRequest && ask.message && onEditor) {
      onEditor({ kind: 'custom', instruction: ask.message, passage: ask.passage, label: ask.message })
      setAnnounce('That is a change to your note. Nova Editor is drafting it.')
      return
    }
    setAnnounce(`Nova answered: ${MODE_LABEL[ask.mode]}.`)
  }, [noteId, pending, ensureSaved, version, onEditor, followBottom])

  // The capture page's "Organise with Nova": once, when the note is open.
  const autoRan = useRef(false)
  useEffect(() => {
    if (!autoAsk || !noteId || autoRan.current) return
    autoRan.current = true
    onAutoAsked?.()
    void send({ mode: autoAsk })
  }, [autoAsk, noteId, send, onAutoAsked])

  function stop() { pending?.controller.abort(); setPending(null); setLive('') }

  function submit() {
    const text = input.trim()
    if ((!text && files.uploads().length === 0) || pending || files.preparing || files.blocked) return
    const uploads = files.uploads()
    const taken = files.take()
    const shown = taken.flatMap(a => (a.preview ? [a.preview] : []))
    previews.current.push(...shown)
    setInput('')
    // Images are stored on the note and sent by id; a PDF goes with this message only.
    const pictures = uploads.filter(u => isImage(u.type)), docs = uploads.filter(u => !isImage(u.type))
    void send({
      mode: 'explain', message: (text || 'Look at what I attached and tell me what matters here.').slice(0, TUTOR_MESSAGE_MAX), passage: passage?.text,
      ...(uploads.length ? { previews: shown, attached: uploads.map(u => u.name) } : {}),
      ...(docs.length ? { files: docs.map(u => ({ name: u.name, data: u.data })) } : {}),
      ...(pictures.length ? { toStore: pictures.map(u => ({ name: u.name, data: u.data, key: newImageKey(`tutor-image:${noteId}`) })) } : {}),
    })
  }

  const work = (id: string, change: Partial<TutorWork>) =>
    setEntries(list => list.map(e => (e.id === id && e.role === 'nova' ? { ...e, work: { ...e.work, ...change } } : e)))

  const last = useMemo(() => [...entries].reverse().find(e => e.role === 'nova') as Extract<TutorEntry, { role: 'nova' }> | undefined, [entries])
  const waiting = !pending && openExercise(entries) !== null
  const empty = !note?.body.trim()
  const actions = nextActions({ passage: !!passage, last: last?.reply ?? null, empty })
  const status = pending
    ? (pending.stage === 'saving' ? 'Saving your latest edits' : `${MODE_WORK[pending.ask.mode]}`)
    : waiting ? 'Waiting for your answer'
    : entries.at(-1)?.role === 'error' ? 'That didn’t work'
    : last ? 'Done' : 'Ready when you are'

  return (
    <section ref={panel} className="relative flex h-full min-h-0 flex-col bg-background" aria-label="Nova, your tutor" data-tutor data-tutor-state={pending ? pending.stage : waiting ? 'waiting' : 'idle'}>
      {header(
        <>{pending && <Loader2 className="size-3 animate-spin" aria-hidden />}{status}{pending && <> · <Elapsed since={pending.since} /></>}</>,
        !!pending,
        entries.length > 0 && !pending ? () => { if (window.confirm('Start a new conversation? This one is cleared from this tab.')) { setEntries([]); setFresh(null) } } : null,
      )}

      <div ref={listRef} className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-5" data-tutor-log>
        {!note ? (
          <p className="text-sm leading-relaxed text-foreground/60">Save this note first. Then Nova can teach you from it.</p>
        ) : entries.length === 0 && !pending ? (
          <div className="space-y-3 text-sm leading-relaxed text-foreground/70" data-tutor-empty>
            <p>{empty
              ? 'This note is empty. Paste or capture something into it, and Nova can organise it with you, or ask Nova anything to get started.'
              : 'Ask about anything in this note, or select a passage and ask about that. Nova teaches from what you wrote and says when it goes beyond it.'}</p>
            <p className="text-xs text-subtle">Nova reads this note and, when it helps, a few related notes and saved pages of yours. Nothing you ask here is stored or added to your note unless you choose to add it.</p>
          </div>
        ) : null}

        {entries.map((e, index) => {
          if (e.role === 'learner') return (
            <div key={e.id} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-white/[0.06] px-3 py-2 text-sm text-foreground" data-tutor-ask={e.ask.mode}>
              {e.ask.passage && <p className="mb-1 line-clamp-2 border-l-2 border-nova/40 pl-2 text-xs italic text-foreground/60">{e.ask.passage}</p>}
              {e.ask.previews?.length ? (
                <span className="mb-1.5 flex flex-wrap gap-1.5" data-tutor-sent-images>
                  {/* eslint-disable-next-line @next/next/no-img-element -- the learner's own image, from this browser */}
                  {e.ask.previews.map(url => <img key={url} src={url} alt="" className="max-h-40 max-w-full rounded-lg object-contain" />)}
                </span>
              ) : e.ask.images?.length ? (
                <span className="mb-1.5 flex flex-wrap gap-1.5" data-tutor-sent-images>
                  {/* eslint-disable-next-line @next/next/no-img-element -- the learner's own image, stored on this note and served to them only */}
                  {e.ask.images.map(id => <img key={id} src={`/api/nova/notes/images/${encodeURIComponent(id)}`} alt="" className="max-h-40 max-w-full rounded-lg object-contain" onError={ev => { ev.currentTarget.style.display = 'none' }} />)}
                </span>
              ) : e.ask.attached?.length ? <span className="mb-1 block text-xs text-foreground/55">Attached: {e.ask.attached.join(', ')}</span> : null}
              {askLine(e.ask)}
            </div>
          )
          if (e.role === 'nova') return (
            <ReplyView key={e.id} reply={e.reply} work={e.work} fresh={fresh === e.id} busy={!!pending}
              question={questionBefore(entries, index)} showRefresher={firstRefresher(entries, index)}
              onWork={c => work(e.id, c)} onAsk={a => void send(a)} onInsert={onInsert} onUseTitle={onUseTitle} onReveal={onReveal} onEditor={onEditor}
              onFocus={note?.study.available ? () => void focus.start({ topicName: note.topicName!, subjectName: note.subjectName!, durationMinutes: note.study.minutes }, note.id) : undefined} />
          )
          if (e.role === 'stopped') return <p key={e.id} className="text-xs text-subtle">Stopped. Nothing was changed.</p>
          return (
            <div key={e.id} role="alert" className="border-l-2 border-red-400/50 pl-3 text-sm text-foreground/80" data-tutor-error>
              <p>{e.message}</p>
              {canRetry(e.ask) ? (
                <button type="button" disabled={!!pending} onClick={() => { setEntries(list => list.filter(x => x.id !== e.id)); void send(e.ask) }}
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-nova-ink hover:underline disabled:opacity-50" data-tutor-retry>
                  <RotateCcw className="size-3.5" /> Try again
                </button>
              ) : <p className="mt-1 text-xs text-subtle">Attach it again to ask once more.</p>}
            </div>
          )
        })}

        {pending && (
          <div className="nova-reveal space-y-2" data-tutor-working>
            {live && <NovaMarkdown text={live} streaming className="text-foreground/85" />}
            {!live && <ThinkingDots label={pending.stage === 'saving' ? 'Saving your latest edits' : MODE_WORK[pending.ask.mode]} />}
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-white/6 px-3.5 pb-3 pt-2.5">
        {passage && (
          <div className="mb-2 flex items-start gap-2 rounded-lg bg-nova/[0.06] px-2.5 py-1.5" data-tutor-passage>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-nova-ink">Discussing{last?.reply.passage?.text === passage.text && last.reply.passage.heading ? ` · ${last.reply.passage.heading}` : ''}</p>
              <p className="line-clamp-2 text-xs text-foreground/75">{passage.text}</p>
            </div>
            <button type="button" onClick={onClearPassage} className="text-subtle hover:text-foreground" aria-label="Stop discussing this passage"><X className="size-3.5" /></button>
          </div>
        )}
        {note && (
          <div className="mb-2 flex flex-wrap gap-1.5" data-tutor-actions>
            {actions.map(m => (
              <button key={m} type="button" disabled={!!pending || (empty && m !== 'organize' && m !== 'brainstorm')} onClick={() => void send({ mode: m, passage: passage?.text })}
                className="rounded-full border border-white/12 px-2.5 py-1 text-xs text-foreground/80 transition-colors hover:border-nova/50 hover:text-foreground disabled:opacity-40" data-tutor-action={m}>
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
        )}
        <AttachmentTray items={files.items} onRemove={files.remove} onRetry={files.retry} className="mb-2" />
        <input ref={filePicker} type="file" accept={ACCEPT} multiple hidden onChange={e => { if (e.target.files?.length) files.add(e.target.files); e.target.value = '' }} data-tutor-file />
        <form onSubmit={e => { e.preventDefault(); submit() }} className="flex items-end gap-2">
          <button type="button" disabled={!note} onClick={() => filePicker.current?.click()} className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-foreground/60 hover:bg-white/5 hover:text-foreground disabled:opacity-40" aria-label="Attach a screenshot or PDF" title="Attach a screenshot or PDF, or paste one" data-tutor-attach>
            <Paperclip className="size-4" />
          </button>
          <label htmlFor="tutor-input" className="sr-only">Ask Nova</label>
          <textarea id="tutor-input" ref={box} rows={1} value={input} maxLength={TUTOR_MESSAGE_MAX} disabled={!note}
            onChange={e => setInput(e.target.value)}
            onPaste={files.onPaste}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit() } if (e.key === 'Escape' && pending) stop() }}
            placeholder={passage ? 'Ask about this passage…' : 'Ask Nova about this note…'}
            className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-white/10 bg-transparent px-3 py-2.5 text-sm text-foreground placeholder:text-foreground/35 focus:border-nova/60 focus:outline-none disabled:opacity-50"
            data-tutor-input />
          {pending ? (
            <button type="button" onClick={stop} className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-white/12 text-foreground/80 hover:bg-white/5" title="Stop (Esc)" aria-label="Stop">
              <Square className="size-3.5" />
            </button>
          ) : (
            <button type="submit" disabled={(!input.trim() && files.uploads().length === 0) || files.preparing || files.blocked || !note} className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-action text-action-foreground transition-colors hover:bg-action-hover disabled:opacity-40" title="Send (Enter)" aria-label="Send">
              <Send className="size-4" />
            </button>
          )}
        </form>
      </div>
      {drop.overlay}
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
    </section>
  )
}
