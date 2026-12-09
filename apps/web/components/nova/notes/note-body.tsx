'use client'

// A note, drawn for reading. The text is the learner's and is shown as they
// wrote it; note-blocks.ts says which marks mean what (headings, lists,
// quotes, callouts, ==highlights==, #tags, [[links]], web addresses).
// Everything is built as React elements: nothing in a note is ever treated as
// HTML, so a note cannot run code or change the page.

import { readingClasses, type Reading } from './note-reading'
import Link from 'next/link'
import { createContext, useContext, useState, type ReactNode } from 'react'
import {
  AlertTriangle, BookOpen, BookOpenText, Check, ChevronRight, ExternalLink, FileDown, FileText, FlaskConical, HelpCircle, KeyRound, Lightbulb, ListChecks, NotebookPen, Quote, Sparkles,
} from 'lucide-react'
import { linkKey, tokenizeLine } from '@repo/api/nova/product/note-links'
import type { NoteLinkRef } from '@repo/api/nova/product/notes.types'
import { PAPER_STATUS_WORDS, paperRegion, readPaperCard, type PaperCard } from '@repo/api/nova/product/paper-source'
import { checkItem, inlineTokens, parseBlocks, shortAddress, type Block, type CalloutType } from './note-blocks'
import { Tex } from './tex'

// cite: Nova's text (the tutor) marks what a claim rests on with [S1], [S2]…;
// given, each such mark is drawn by it. A note has none and passes nothing.
// code: Nova's answers draw a fenced block their own way (NovaMarkdown:
// highlighting, Copy, diagrams); a note passes nothing.
export type CodeRender = (text: string, lang: string | undefined, key: string) => ReactNode
// Actions under a section Nova wrote (Explain into my notes): given where it
// is in the note's text and its title.
export type NovaSectionActions = (at: number, to: number, title: string) => ReactNode
// Under a file kept with the note (Dec 2026): its text, Turn into notes, Read with Nova.
export type FileActions = (id: string, name: string) => ReactNode
// What a file is, from its name, for its card (its bytes decided what it is when it was kept).
export function fileLabel(name: string): string {
  const ext = name.toLowerCase().split('.').pop() ?? ''
  return ({ pdf: 'PDF', docx: 'Word', pptx: 'PowerPoint', heic: 'Photo', txt: 'Text', md: 'Markdown', csv: 'CSV' } as Record<string, string>)[ext] ?? 'File'
}
type Resolve = ((title: string) => NoteLinkRef | undefined) & { cite?: (label: string, key: string) => ReactNode | null; code?: CodeRender; novaActions?: NovaSectionActions; fileActions?: FileActions }

// Where a [[link]] goes: the note with that title, else the topic, else a
// new note with that title (the learner sees it is not written yet).
export function linkHref(ref: NoteLinkRef | undefined, title: string): { href: string; missing: boolean } {
  if (ref?.noteId) return { href: `/notes/${encodeURIComponent(ref.noteId)}`, missing: false }
  if (ref?.topicId) return { href: `/knowledge?topic=${encodeURIComponent(ref.topicId)}`, missing: false }
  return { href: `/notes/new?title=${encodeURIComponent(title)}`, missing: true }
}

// Each kind of callout: its mark and its role (globals.css .sem-*), one
// palette for both themes: definitions cool, takeaways and summaries in
// Kio's teal, examples a soft orange, questions violet, warnings amber,
// words from a source in the source blue. The icon and the title say the
// role too, so nothing rests on colour alone.
const CALLOUT: Record<CalloutType, { icon: typeof Quote; role: string }> = {
  note:       { icon: NotebookPen,   role: 'sem-plain' },
  quote:      { icon: Quote,         role: 'sem-source' },
  idea:       { icon: Lightbulb,     role: 'sem-takeaway' },
  takeaway:   { icon: KeyRound,      role: 'sem-takeaway' },
  summary:    { icon: ListChecks,    role: 'sem-takeaway' },
  question:   { icon: HelpCircle,    role: 'sem-question' },
  warning:    { icon: AlertTriangle, role: 'sem-warning' },
  example:    { icon: FlaskConical,  role: 'sem-example' },
  definition: { icon: BookOpen,      role: 'sem-definition' },
  paper:      { icon: FileText,      role: 'sem-source' },
  nova:       { icon: Sparkles,      role: 'sem-nova' },
}

function inline(text: string, key: string): ReactNode[] {
  return inlineTokens(text).map((t, n) => {
    const k = `${key}i${n}`
    switch (t.kind) {
      case 'text':      return t.text
      case 'bold':      return <strong key={k} className="font-semibold text-foreground">{t.text}</strong>
      case 'italic':    return <em key={k} className="italic">{t.text}</em>
      case 'highlight': return <mark key={k} className="note-hl hl-amber" data-note-highlight>{t.text}</mark>
      // Colour (note-colors.ts): the words keep their own bold, italic and links.
      case 'color':     return t.highlight
        ? <mark key={k} className={`note-hl hl-${t.color}`} data-note-highlight={t.color}>{inline(t.text, k)}</mark>
        : <span key={k} className={`ink-${t.color}`} data-note-color={t.color}>{inline(t.text, k)}</span>
      case 'code':      return <code key={k} className="note-code rounded-[5px] px-[0.35em] py-[0.1em] font-mono text-[0.86em]">{t.text}</code>
      case 'math':      return t.display ? <span key={k} className="my-2 block"><Tex tex={t.text} display /></span> : <Tex key={k} tex={t.text} />
      case 'tag':       return <span key={k} className="mx-0.5 inline-block rounded-full bg-orange-400/15 px-2 py-px align-[0.08em] font-sans text-[0.8em] font-medium text-orange-300" data-note-tag={t.text}>#{t.text}</span>
      // A link written as [words](address) shows its words; a bare address is
      // shortened to its site and path, the whole address on hover.
      case 'url':       return t.label
        ? <a key={k} href={t.href} target="_blank" rel="noopener noreferrer" title={t.href} className="note-link underline underline-offset-2" data-note-source-link>{t.text}<ExternalLink aria-hidden className="ml-0.5 inline size-[0.8em] align-[-0.05em] opacity-60" /></a>
        : <a key={k} href={t.href} target="_blank" rel="noopener noreferrer" title={t.href} className="note-link break-words underline underline-offset-2">{shortAddress(t.href)}</a>
    }
  })
}

const isLabel = (t: string) => t.length >= 2 && t.length <= 4 && t[0] === 'S' && [...t.slice(1)].every(c => c >= '0' && c <= '9')

// Text with its [S#] marks drawn by cite; the rest as ordinary inline text.
function cited(text: string, key: string, cite: NonNullable<Resolve['cite']>): ReactNode[] {
  const out: ReactNode[] = []
  let plain = '', n = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '[' && text[i + 1] === 'S') {
      const close = text.indexOf(']', i)
      const label = close === -1 ? '' : text.slice(i + 1, close)
      const mark = isLabel(label) ? cite(label, `${key}c${n}`) : null
      if (mark) { if (plain) out.push(...inline(plain, `${key}p${n}`)); plain = ''; out.push(mark); n++; i = close; continue }
    }
    plain += text[i]
  }
  if (plain) out.push(...inline(plain, `${key}p${n}`))
  return out
}

function line(text: string, key: string, resolve: Resolve): ReactNode[] {
  return tokenizeLine(text).flatMap<ReactNode>((t, j) => {
    if (t.kind === 'text') return resolve.cite ? cited(t.text, `${key}t${j}`, resolve.cite) : inline(t.text, `${key}t${j}`)
    const ref = resolve(t.target!)
    const { href, missing } = linkHref(ref, t.target!)
    return [
      <Link key={`${key}l${j}`} href={href} data-note-link={missing ? 'missing' : 'resolved'}
        title={missing ? `No note called "${t.target}" yet. Open to write it.` : undefined}
        className={missing
          ? 'text-foreground/60 underline decoration-dashed decoration-foreground/30 underline-offset-2 hover:text-foreground'
          : 'note-link underline underline-offset-2'}>
        {t.text}
      </Link>,
    ]
  })
}

const lines = (ls: string[], key: string, resolve: Resolve) =>
  ls.flatMap((l, j) => [...(j ? [<br key={`${key}br${j}`} />] : []), ...line(l, `${key}-${j}`, resolve)])

// Where a top-level block is in the note's text, for finding a passage Nova
// cites (note-editor.tsx revealPassage).
type SpanAttrs = { 'data-at'?: number; 'data-to'?: number }
// The page's way to tick a checklist item (the list's place in the text and
// the item's number), when it offers one.
type ToggleCheck = (at: number, to: number, index: number) => void
const ToggleContext = createContext<ToggleCheck | null>(null)

function CheckBox({ done, at, to, index }: { done: boolean; at?: number; to?: number; index: number }) {
  const toggle = useContext(ToggleContext)
  const box = `mt-[0.32em] grid size-[1.05em] shrink-0 place-items-center rounded-[4px] border ${done ? 'border-transparent bg-[color:var(--nova)] text-background' : 'border-[color:var(--note-soft)]'}`
  if (!toggle || at === undefined || to === undefined) return <span aria-hidden className={box}>{done && <Check className="size-[0.75em]" strokeWidth={3} />}</span>
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={done ? 'Mark as not done' : 'Mark as done'} onClick={() => toggle(at, to, index)}
      className={`${box} cursor-pointer hover:border-[color:var(--nova)]`} data-note-check>{done && <Check className="size-[0.75em]" strokeWidth={3} />}</button>
  )
}

const spanOf = (b: Block): SpanAttrs => (b.at !== undefined ? { 'data-at': b.at, 'data-to': b.to } : {})

function Callout({ block, k, resolve, span }: { block: Extract<Block, { kind: 'callout' }>; k: string; resolve: Resolve; span: SpanAttrs }) {
  const style = CALLOUT[block.type]
  const Icon = style.icon
  const head = (
    <span className="sem-ink flex items-center gap-2 font-sans text-[13px] font-semibold tracking-wide">
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0">{line(block.title, `${k}t`, resolve)}</span>
      {block.fold && <ChevronRight className="ml-auto size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden />}
    </span>
  )
  const body = block.body.length > 0 && <div className="mt-1.5">{render(block.body, `${k}b`, resolve, true)}</div>
  const frame = `my-4 rounded-r-xl border-l-[3px] px-4 py-3 sem-frame ${style.role}`
  if (block.fold) {
    return (
      <details className={`group ${frame}`} open={block.fold === 'open'} data-callout={block.type} {...span}>
        <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">{head}</summary>
        {body}
      </details>
    )
  }
  const actions = block.type === 'nova' && resolve.novaActions && block.at !== undefined && block.to !== undefined ? resolve.novaActions(block.at, block.to, block.title) : null
  return <aside className={frame} data-callout={block.type} {...span}>{head}{body}{actions}</aside>
}

function render(blocks: Block[], key: string, resolve: Resolve, nested = false): ReactNode[] {
  return blocks.map((b, n) => {
    const k = `${key}${n}`
    // Inside a callout the first and last blocks sit flush with its edges.
    const edge = nested ? 'first:mt-0 last:mb-0' : ''
    const span = spanOf(b)
    switch (b.kind) {
      case 'para': return <p key={k} className={`my-3 ${edge}`} {...span}>{lines(b.lines, k, resolve)}</p>
      case 'list': {
        // A list with "[ ]" / "[x]" items is a checklist: those items get
        // boxes, the done ones quieter; any ordinary item in the same list
        // stays a bullet (K-13: a list mixing the two showed the raw "[ ]"
        // and could not be ticked). Tickable where the page passes
        // onToggleCheck (the note's own reader and preview): the tick changes
        // that item's "[ ]" in the text, which is still the record. The box's
        // number counts check items only, as toggleChecklistItem does.
        const checks = b.items.map(checkItem)
        if (!b.ordered && checks.some(Boolean)) {
          let n = 0
          return (
            <ul key={k} className={`my-3 space-y-1 ${edge}`} {...span} data-note-checklist>
              {b.items.map((it, j) => {
                const c = checks[j]
                if (!c) return (
                  <li key={`${k}-${j}`} className="flex items-start gap-2.5" data-note-plain-item>
                    <span aria-hidden className="mt-[0.62em] size-[0.32em] shrink-0 rounded-full bg-[color:var(--note-soft)] mx-[0.36em]" />
                    <span className="min-w-0">{line(it, `${k}-${j}`, resolve)}</span>
                  </li>
                )
                const index = n++
                return (
                  <li key={`${k}-${j}`} className={`flex items-start gap-2.5 ${c.done ? 'text-[color:var(--note-soft)] line-through decoration-[color:var(--note-rule)]' : ''}`} data-checked={c.done ? 'true' : 'false'}>
                    <CheckBox done={c.done} at={b.at} to={b.to} index={index} />
                    <span className="min-w-0"><span className="sr-only">{c.done ? 'Done: ' : 'To do: '}</span>{line(c.text, `${k}-${j}`, resolve)}</span>
                  </li>
                )
              })}
            </ul>
          )
        }
        // Points indented under an item are a list inside it.
        const depths = b.depths ?? b.items.map(() => 0)
        const groups: Array<{ at: number; inner: number[] }> = []
        depths.forEach((d, j) => { if (d === 0 || !groups.length) groups.push({ at: j, inner: [] }); else groups[groups.length - 1]!.inner.push(j) })
        const items = groups.map(g => (
          <li key={`${k}-${g.at}`} className="my-1 pl-1.5">
            {line(b.items[g.at]!, `${k}-${g.at}`, resolve)}
            {g.inner.length > 0 && (
              <ul className="mt-1 list-[circle] space-y-1 pl-5" data-nested-list>
                {g.inner.map(j => <li key={`${k}-${j}`} className={`pl-1 ${depths[j] === 2 ? 'ml-5' : ''}`}>{line(b.items[j]!, `${k}-${j}`, resolve)}</li>)}
              </ul>
            )}
          </li>
        ))
        return b.ordered
          ? <ol key={k} start={b.start} className={`my-3 list-decimal space-y-1 pl-6 ${edge}`} {...span}>{items}</ol>
          : <ul key={k} className={`my-3 list-disc space-y-1 pl-6 ${edge}`} {...span}>{items}</ul>
      }
      case 'math': return (
        <div key={k} className={`my-4 flex items-start gap-3 ${edge}`} {...span} data-note-math-block>
          <div className="min-w-0 flex-1 text-foreground/90" role="math" aria-label={`Equation: ${b.tex}`}><Tex tex={b.tex} display /></div>
          {b.tag && <span className="pt-2 font-mono text-xs text-subtle">{b.tag}</span>}
        </div>
      )
      case 'file': return (
        <div key={k} className={`my-4 font-sans ${edge}`} {...span} data-note-file={b.id}>
          <a href={`/api/nova/notes/files/${encodeURIComponent(b.id)}`} download
            className="inline-flex max-w-full items-center gap-2 rounded-lg border border-white/12 bg-white/[0.03] px-3 py-2 text-sm text-foreground/85 transition-colors hover:border-keppel-400/50 hover:bg-white/5"
            title="Download the original file">
            <FileDown aria-hidden className="size-4 shrink-0 text-keppel-300" />
            <span className="min-w-0 truncate">{b.name}</span>
            <span className="shrink-0 text-xs text-subtle">{fileLabel(b.name)} · original</span>
          </a>
          {resolve.fileActions?.(b.id, b.name)}
        </div>
      )
      case 'image': return (
        <figure key={k} className={`my-5 ${edge}`} {...span} data-note-image={b.id}>
          <NoteImage id={b.id} alt={b.alt} />
          {b.alt && <figcaption className="mt-1.5 font-sans text-xs text-subtle">{b.alt}</figcaption>}
        </figure>
      )
      case 'code': if (resolve.code) return <div key={k} className={edge} {...span}>{resolve.code(b.text, b.lang, k)}</div>
        return <pre key={k} className={`my-4 overflow-x-auto rounded-lg border border-white/6 bg-white/[0.03] px-4 py-3 font-mono text-[13px] leading-relaxed text-foreground/85 ${edge}`} {...span}><code>{b.text}</code></pre>
      case 'quote': return <blockquote key={k} className={`note-quote my-5 border-l-2 pl-4 italic ${edge}`} {...span}>{lines(b.lines, k, resolve)}</blockquote>
      case 'rule': return <hr key={k} className="note-rule my-9" {...span} />
      case 'callout': return <Callout key={k} block={b} k={k} resolve={resolve} span={span} />
      case 'table': return (
        <div key={k} className={`my-5 overflow-x-auto rounded-xl border border-[color:var(--note-rule)] ${edge}`} {...span}>
          <table className="w-full border-collapse text-[0.92em] leading-normal">
            <thead><tr>{b.head.map((h, j) => <th key={j} className="border-b border-[color:var(--note-rule)] bg-[color:var(--note-code-bg)] px-3.5 py-2 text-left font-sans text-[0.86em] font-semibold tracking-wide text-[color:var(--note-strong)]">{line(h, `${k}h${j}`, resolve)}</th>)}</tr></thead>
            <tbody>{b.rows.map((r, j) => <tr key={j} className="border-t border-[color:var(--note-rule)] first:border-t-0 even:bg-[color:color-mix(in_oklch,var(--foreground)_3%,transparent)]">{r.map((c, x) => <td key={x} className="px-3.5 py-2 align-top">{line(c, `${k}r${j}c${x}`, resolve)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )
      case 'heading': {
        const content = line(b.text, k, resolve)
        // Three steps, set by size and weight: the first with Kio's one accent
        // rule under it, the third in the sans face, a little quieter.
        if (b.level === 1) return <h2 key={k} id={b.id} {...span} className={`note-h1 mb-4 mt-11 scroll-mt-24 font-serif text-[1.7em] font-semibold leading-[1.2] tracking-[-0.01em] ${edge}`}>{content}</h2>
        if (b.level === 2) return <h3 key={k} id={b.id} {...span} className={`note-h2 mb-2.5 mt-9 scroll-mt-24 font-serif text-[1.3em] font-semibold leading-snug ${edge}`}>{content}</h3>
        return <h4 key={k} id={b.id} {...span} className={`note-h3 mb-1.5 mt-7 scroll-mt-24 font-sans text-[1.04em] font-semibold ${edge}`}>{content}</h4>
      }
    }
  })
}

// ── A note holding an imported paper ─────────────────────────────────────────
// Its card (paper-source.ts) is drawn as the paper's header: what it is,
// where it came from, how much of it was imported, the original link and a
// way to any of its sections. The paper's own text follows, marked as the
// original as imported (a rule in the source colour and a label), then the
// learner's notes under "My notes", marked as theirs. Going to a section
// keeps where they were: "Back to where you were" takes them back.

function PaperNav({ targets }: { targets: Array<{ id: string; text: string; mine?: boolean }> }) {
  const [back, setBack] = useState<{ el: HTMLElement | Window; top: number } | null>(null)
  const go = (id: string, from: HTMLElement) => {
    const target = document.getElementById(id)
    if (!target) return
    const scroller = from.closest<HTMLElement>('[data-note-scroll]') ?? window
    setBack({ el: scroller, top: scroller instanceof Window ? window.scrollY : scroller.scrollTop })
    target.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 font-sans text-xs">
      {targets.some(t => !t.mine) && (
        <label className="inline-flex items-center gap-1.5 text-subtle">
          <span className="sr-only">Go to a section of the paper</span>
          <select defaultValue="" onChange={e => { if (e.target.value) go(e.target.value, e.target); e.target.value = '' }}
            className="h-8 max-w-[16rem] rounded-lg border border-white/10 bg-transparent px-2 text-xs text-foreground/85 focus:border-nova/60 focus:outline-none" data-paper-sections>
            <option value="">Go to a section…</option>
            {targets.filter(t => !t.mine).map(t => <option key={t.id} value={t.id}>{t.text}</option>)}
          </select>
        </label>
      )}
      {targets.filter(t => t.mine).map(t => (
        <button key={t.id} type="button" onClick={e => go(t.id, e.currentTarget)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/10 px-2.5 text-foreground/80 hover:bg-white/5" data-paper-to-notes>
          <NotebookPen className="size-3.5" aria-hidden /> Your notes
        </button>
      ))}
      {back && (
        <button type="button" onClick={() => {
          // Again on the next frame: a smooth scroll still under way would otherwise carry on past it.
          const to = () => (back.el instanceof Window ? window.scrollTo({ top: back.top, behavior: 'instant' }) : back.el.scrollTo({ top: back.top, behavior: 'instant' }))
          to(); window.requestAnimationFrame(to); setBack(null)
        }}
          className="fixed bottom-16 left-1/2 z-30 -translate-x-1/2 rounded-full border border-white/10 bg-background px-3.5 py-1.5 text-xs font-medium text-foreground shadow-float hover:bg-white/5" data-paper-back>
          Back to where you were
        </button>
      )}
    </div>
  )
}

// onRead: open the paper's PDF in the reader beside the note (note-editor.tsx);
// without it (Nova's panel) the PDF link opens a new tab as before.
function PaperHeader({ card, title, nav, span, onRead }: { card: PaperCard; title?: string; nav: ReactNode; span: SpanAttrs; onRead?: (url: string) => void }) {
  const ids = [card.arxivId && `arXiv ${card.arxivId}`, card.doi && `DOI ${card.doi}`, card.pmid && `PMID ${card.pmid}`, card.pmcid && card.pmcid].filter(Boolean)
  return (
    <header className="sem-source sem-frame my-2 rounded-2xl border px-5 py-4 font-sans" {...span} data-paper-card data-paper-status={card.status}>
      <p className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em]">
        <span className="sem-ink inline-flex items-center gap-1.5"><FileText className="size-3.5" aria-hidden /> Research paper · original source</span>
        <span className={`rounded-full px-2 py-0.5 normal-case tracking-normal ${card.status === 'full' ? 'sem-chip sem-takeaway' : 'sem-chip sem-warning'}`} data-paper-imported>Imported: {PAPER_STATUS_WORDS[card.status]}</span>
      </p>
      {card.title && card.title !== title && <p className="mt-2 font-serif text-lg font-semibold leading-snug text-foreground">{card.title}</p>}
      {card.authors.length > 0 && <p className="mt-1.5 text-[13px] leading-relaxed text-foreground/80">{card.authors.join(', ')}</p>}
      {(card.published || card.venue || ids.length > 0) && <p className="mt-1 text-xs text-subtle">{[card.published, card.venue, ...ids].filter(Boolean).join(' · ')}</p>}
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {card.sourceUrl && <a href={card.sourceUrl} target="_blank" rel="noopener noreferrer" className="sem-ink inline-flex items-center gap-1 underline decoration-current/40 underline-offset-2 hover:decoration-current"><ExternalLink className="size-3" aria-hidden /> Original source</a>}
        {card.pdfUrl && (onRead
          ? <button type="button" onClick={() => onRead(card.pdfUrl!)} className="sem-ink inline-flex items-center gap-1 font-semibold underline decoration-current/40 underline-offset-2 hover:decoration-current" data-paper-read-pdf><BookOpenText className="size-3" aria-hidden /> Read the PDF here</button>
          : <a href={card.pdfUrl} target="_blank" rel="noopener noreferrer" className="sem-ink inline-flex items-center gap-1 underline decoration-current/40 underline-offset-2 hover:decoration-current"><ExternalLink className="size-3" aria-hidden /> PDF</a>)}
        <span className="text-subtle">{card.from ? `Text from ${card.from}` : 'No text of the paper was imported'}{card.importedOn ? ` · ${card.importedOn}` : ''}</span>
      </p>
      {nav}
    </header>
  )
}

export function NoteBody({ body, links, serif = false, reading, cite, code, novaActions, fileActions, compact = false, title, onReadPdf, onToggleCheck }: {
  body: string; links: NoteLinkRef[]; serif?: boolean
  code?: CodeRender
  novaActions?: NovaSectionActions
  fileActions?: FileActions
  // The learner's reading setting (note-reading.ts). Given: it sets the face, size and measure.
  reading?: Reading
  // Ticks a checklist item (the note's reader and preview); without it, boxes are shown only.
  onToggleCheck?: ToggleCheck
  // Opens a paper's PDF beside the note instead of in a new tab.
  onReadPdf?: (url: string) => void
  cite?: (label: string, key: string) => ReactNode | null
  // Smaller type, for Nova's panel beside the note.
  compact?: boolean
  // The note's own title, so a paper's card does not repeat it.
  title?: string
}) {
  const byKey = new Map(links.map(l => [linkKey(l.title), l] as const))
  const resolve: Resolve = Object.assign((t: string) => byKey.get(linkKey(t)), { cite, code, novaActions, fileActions })
  const blocks = parseBlocks(body)
  const region = compact ? null : paperRegion(body)
  const card = region ? readPaperCard(body)?.card ?? null : null
  const first = blocks[0]
  let content: ReactNode[]
  if (region && card && first?.kind === 'callout' && first.type === 'paper') {
    const rest = blocks.slice(1)
    const paper = rest.filter(b => (b.at ?? 0) < region.end)
    const mine = rest.filter(b => (b.at ?? 0) >= region.end)
    const targets = [
      ...paper.flatMap(b => (b.kind === 'heading' && b.level <= 2 ? [{ id: b.id, text: b.text }] : [])),
      ...mine.flatMap(b => (b.kind === 'heading' && b.at === region.notesAt ? [{ id: b.id, text: b.text, mine: true }] : [])),
    ]
    content = [
      <PaperHeader key="card" card={card} title={title} span={spanOf(first)} nav={<PaperNav targets={targets} />} onRead={onReadPdf} />,
      <section key="paper" className="paper-text mt-6" aria-label="The paper, as imported" data-paper-text>
        <p className="sem-source sem-ink mb-1 font-sans text-[11px] font-semibold uppercase tracking-[0.12em]">The paper, as imported{card.status === 'full' ? '' : ` · ${PAPER_STATUS_WORDS[card.status]}`}</p>
        {render(paper, 'p', resolve)}
        {card.status !== 'full' && <p className="my-4 font-sans text-xs text-subtle" data-paper-incomplete>{card.status === 'partial' ? 'The import stops here. The rest of the paper is in the original.' : 'The paper’s text was not imported. Open the original to read it.'}</p>}
      </section>,
      <section key="mine" className="mt-10" aria-label="Your notes" data-paper-mine>
        <p className="mb-1 font-sans text-[11px] font-semibold uppercase tracking-[0.12em] text-subtle">Your notes</p>
        {mine.length ? render(mine, 'm', resolve) : <p className="text-sm text-subtle">Nothing here yet. Write your notes under “My notes”, or ask Nova Editor to add them.</p>}
      </section>,
    ]
  } else content = render(blocks, 'n', resolve)
  return (
    <div
      className={`note-prose break-words [&>*:first-child]:mt-0 ${compact ? '[&>*:last-child]:mb-0 text-[14px] leading-relaxed [&_h2]:mt-5 [&_h2]:text-[1.2em] [&_h2]:after:hidden [&_h3]:mt-4 [&_h3]:text-[1.08em] [&_p]:my-2' : reading ? readingClasses(reading) : serif ? 'font-serif text-[17px] leading-[1.8] [&_p]:my-4' : 'text-[15.5px] leading-[1.75] [&_p]:my-3.5'}`}
      data-note-body
    >
      <ToggleContext.Provider value={onToggleCheck ?? null}>{content}</ToggleContext.Provider>
    </div>
  )
}

// An image of the note, served to its owner only. One that can't be shown (removed,
// or the note was copied from another account) says so in its place; the line in
// the note stays, so nothing is lost by viewing.
function NoteImage({ id, alt }: { id: string; alt: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <p className="rounded-lg border border-dashed border-white/15 px-3 py-4 font-sans text-xs text-subtle" data-note-image-missing>This image isn’t available any more{alt ? ` (${alt})` : ''}.</p>
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the learner's own image, served to them only
    <img src={`/api/nova/notes/images/${encodeURIComponent(id)}`} alt={alt || 'Image in this note'} loading="lazy" onError={() => setFailed(true)}
      className="max-h-[36rem] w-auto max-w-full rounded-lg border border-white/8 bg-white" />
  )
}
