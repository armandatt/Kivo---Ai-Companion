// A note's text, read into blocks for drawing (note-body.tsx). Pure: no
// React, so the reading is tested on its own (note-blocks.test.ts).
//
// The marks are the ones a learner coming from Obsidian or GitHub already
// knows, and plain text stays plain text:
//   # / ## / ###          headings             - or *   list items
//   1.                    numbered items       ---      a dividing line
//   > text                a quote; consecutive > lines are one quote
//   > [!type] Title       a callout: the > lines under it are its body.
//                         [!quote] for a passage from the source, [!idea],
//                         [!question], [!warning], [!summary], [!example],
//                         [!definition], [!note]. A + or - after ] makes it
//                         foldable (- starts folded).
//   ```                   a block of code
//   $$ … $$  or  \[ … \]  maths on lines of its own (LaTeX), kept as written;
//                         text after the closing $$ is its number, "(1)"
//   ![caption](kivo-image:id)  an image in the note (a capture from a PDF),
//                         on a line of its own; only Kio's own images are drawn
//   [name.pdf](kivo-file:id)   a file kept with the note (an imported PDF), on
//                         a line of its own: shown as the file, to download
//   > [!paper] Title      an imported research paper's card (paper-source.ts)
// Inside a line (inlineTokens): **bold**, *italic*, ==highlight==, `code`,
// #tag, $maths$, \(maths\), $$maths$$ (shown as a display) and bare web addresses. [[Links]] are read first, by note-links.ts.
// Colour (note-colors.ts): [words]{.blue} for words in a colour,
// [words]{.hl-amber} for a highlight in one; the words keep their own marks.
//   - [ ] / - [x]        a checklist item, open or done

import { colorSpanAt, type NoteColor } from '@repo/api/nova/product/note-colors'

// A checklist item ("[ ] …", "[x] …" at the start of a list item), or null.
export function checkItem(item: string): { done: boolean; text: string } | null {
  if (item.length < 4 || item[0] !== '[' || item[2] !== ']' || item[3] !== ' ') return null
  const mark = item[1]
  if (mark !== ' ' && mark !== 'x' && mark !== 'X') return null
  return { done: mark !== ' ', text: item.slice(4) }
}

// nova (Dec 2026): a section Nova wrote into the note (Explain into my notes),
// kept marked as Nova's, with its own actions (Regenerate, Simpler, …).
export type CalloutType = 'note' | 'quote' | 'idea' | 'question' | 'warning' | 'summary' | 'example' | 'definition' | 'takeaway' | 'paper' | 'nova'

// at, to: where a top-level block is in the note's text, [at, to), so a
// passage Nova refers to (note-outline.ts NoteRef) is found on the page.
// Blocks inside a callout have none: the callout is what is found.
type Span = { at?: number; to?: number }
export type Block = Span & (
  | { kind: 'heading'; level: 1 | 2 | 3; text: string; id: string }
  | { kind: 'para'; lines: string[] }
  // start: an ordered list's first number when it is not 1 (a list the
  // writer split with blank lines keeps counting). depths: present only when
  // an item is indented under another (1, or 2 for deeper), item by item.
  | { kind: 'list'; ordered: boolean; items: string[]; start?: number; depths?: number[] }
  // lang: the fence's language (```python), when one is written.
  | { kind: 'code'; text: string; lang?: string }
  | { kind: 'math'; tex: string; tag: string | null }
  | { kind: 'image'; alt: string; id: string }
  | { kind: 'file'; name: string; id: string }
  | { kind: 'quote'; lines: string[] }
  | { kind: 'rule' }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'callout'; type: CalloutType; title: string; fold: 'open' | 'closed' | null; body: Block[] })

// What a learner may write between [! and ], and the callout it is drawn as.
const CALLOUT_ALIASES: Record<string, CalloutType> = {
  note: 'note', info: 'note', todo: 'note',
  quote: 'quote', cite: 'quote', source: 'quote', highlight: 'quote',
  idea: 'idea', tip: 'idea', hint: 'idea', important: 'idea', insight: 'idea',
  question: 'question', faq: 'question', help: 'question', doubt: 'question',
  warning: 'warning', caution: 'warning', attention: 'warning', danger: 'warning', error: 'warning', bug: 'warning', mistake: 'warning',
  summary: 'summary', abstract: 'summary', tldr: 'summary', recap: 'summary',
  example: 'example',
  definition: 'definition', def: 'definition', term: 'definition',
  takeaway: 'takeaway', takeaways: 'takeaway', key: 'takeaway', keypoint: 'takeaway',
  paper: 'paper',
  nova: 'nova',
}

export const CALLOUT_LABEL: Record<CalloutType, string> = {
  note: 'Note', quote: 'From the source', idea: 'Idea', question: 'Question',
  warning: 'Watch out', summary: 'Summary', example: 'Example', definition: 'Definition',
  takeaway: 'Key takeaway', paper: 'Research paper', nova: 'From Nova',
}

// "> [!quote]- Attention" → { type: 'quote', fold: 'closed', title: 'Attention' }.
// null when the line is an ordinary quote.
export function calloutHeader(text: string): { type: CalloutType; fold: 'open' | 'closed' | null; title: string } | null {
  if (!text.startsWith('[!')) return null
  const close = text.indexOf(']')
  if (close < 3) return null
  const name = text.slice(2, close).trim().toLowerCase()
  if (!name || name.includes(' ')) return null
  let rest = text.slice(close + 1)
  const fold = rest.startsWith('-') ? 'closed' : rest.startsWith('+') ? 'open' : null
  if (fold) rest = rest.slice(1)
  const type = CALLOUT_ALIASES[name] ?? 'note'
  // An unknown type keeps the learner's word as its title.
  const title = rest.trim() || (CALLOUT_ALIASES[name] ? CALLOUT_LABEL[type] : name[0]!.toUpperCase() + name.slice(1))
  return { type, fold, title }
}

// "| a | b |" → ["a", "b"].
function cells(line: string): string[] {
  let t = line.trim()
  if (t.startsWith('|')) t = t.slice(1)
  if (t.endsWith('|')) t = t.slice(0, -1)
  return t.split('|').map(c => c.trim())
}
// The line under a table's head: "| --- | :-: |".
const isTableRule = (line: string | undefined) => line !== undefined && line.trim().startsWith('|') && cells(line).every(c => c.length > 0 && [...c].every(ch => ch === '-' || ch === ':'))

// A quote line's text, without the > and one space after it.
const unquote = (trimmed: string) => trimmed.startsWith('> ') ? trimmed.slice(2) : trimmed.slice(1)

const isDigit = (ch: string | undefined) => ch !== undefined && ch >= '0' && ch <= '9'
const isWordChar = (ch: string | undefined) =>
  ch !== undefined && (ch.toLowerCase() !== ch.toUpperCase() || isDigit(ch) || ch === '_' || ch === '-' || ch === '/')

// A heading's anchor: its words in lower case joined by dashes.
export function slug(text: string): string {
  let out = ''
  for (const ch of text.toLowerCase()) {
    if (ch.toLowerCase() !== ch.toUpperCase() || isDigit(ch)) out += ch
    else if (out && !out.endsWith('-')) out += '-'
  }
  while (out.endsWith('-')) out = out.slice(0, -1)
  return out || 'section'
}

export function parseBlocks(body: string): Block[] {
  const ids = new Map<string, number>()
  const uniqueId = (text: string) => {
    const base = slug(text)
    const n = ids.get(base) ?? 0
    ids.set(base, n + 1)
    return n === 0 ? base : `${base}-${n + 1}`
  }
  const lines = body.split('\n')
  const starts: number[] = []
  let at = 0
  for (const l of lines) { starts.push(at); at += l.length + 1 }
  return parseLines(lines, uniqueId, starts)
}

// starts: where each line begins in the text, for the top level only.
function parseLines(lines: string[], uniqueId: (text: string) => string, starts?: number[]): Block[] {
  const blocks: Block[] = []
  let para: string[] = []
  let list: { ordered: boolean; items: string[]; start?: number; depths?: number[] } | null = null
  let paraFrom = 0, listFrom = 0
  // The span of lines [from, to] (inclusive), when the line starts are known.
  const span = (from: number, to: number): Span => (starts ? { at: starts[from]!, to: starts[to]! + lines[to]!.length } : {})

  const flushPara = (end: number) => { if (para.length) { blocks.push({ kind: 'para', lines: para, ...span(paraFrom, end) }); para = [] } }
  const flushList = (end: number) => { if (list) { blocks.push({ kind: 'list', ...list, ...span(listFrom, end) }); list = null } }
  // What was open ends on the line before i (blank lines inside are trimmed by lastText).
  const lastText = (i: number) => { let j = i - 1; while (j > 0 && !lines[j]!.trim()) j--; return Math.max(j, 0) }
  const flush = (i: number) => { flushPara(lastText(i)); flushList(lastText(i)) }

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!
    const trimmed = raw.trimStart()

    if (trimmed.startsWith('```')) {
      flush(i)
      const code: string[] = []
      const from = i
      const lang = trimmed.slice(3).trim().split(' ')[0]!.toLowerCase()
      i++
      while (i < lines.length && !lines[i]!.trimStart().startsWith('```')) code.push(lines[i++]!)
      blocks.push({ kind: 'code', text: code.join('\n'), ...(lang ? { lang } : {}), ...span(from, Math.min(i, lines.length - 1)) })
      continue
    }
    if (!trimmed.trim()) { flush(i); continue }

    // Maths on lines of its own: "$$", the LaTeX, then "$$" (and its number).
    if (trimmed.startsWith('$$')) {
      flush(i)
      const from = i
      const first = trimmed.trimEnd().slice(2)
      const closeOnLine = first.indexOf('$$')
      if (closeOnLine !== -1) {
        blocks.push({ kind: 'math', tex: first.slice(0, closeOnLine).trim(), tag: first.slice(closeOnLine + 2).trim() || null, ...span(i, i) })
        continue
      }
      const tex: string[] = first.trim() ? [first.trim()] : []
      i++
      while (i < lines.length && !lines[i]!.trimStart().startsWith('$$')) tex.push(lines[i++]!)
      const close = i < lines.length ? lines[i]!.trim().slice(2).trim() : ''
      blocks.push({ kind: 'math', tex: tex.join('\n').trim(), tag: close || null, ...span(from, Math.min(i, lines.length - 1)) })
      continue
    }

    // \[ … \]: the same, in LaTeX's own brackets.
    if (trimmed.startsWith('\\[')) {
      flush(i)
      const from = i
      const first = trimmed.trimEnd().slice(2)
      const closeOnLine = first.indexOf('\\]')
      if (closeOnLine !== -1) {
        blocks.push({ kind: 'math', tex: first.slice(0, closeOnLine).trim(), tag: first.slice(closeOnLine + 2).trim() || null, ...span(i, i) })
        continue
      }
      const tex: string[] = first.trim() ? [first.trim()] : []
      i++
      while (i < lines.length && !lines[i]!.trimStart().startsWith('\\]')) tex.push(lines[i++]!)
      const close = i < lines.length ? lines[i]!.trim().slice(2).trim() : ''
      blocks.push({ kind: 'math', tex: tex.join('\n').trim(), tag: close || null, ...span(from, Math.min(i, lines.length - 1)) })
      continue
    }

    // An image of the learner's own, on a line of its own.
    const image = imageLine(trimmed)
    if (image) { flush(i); blocks.push({ kind: 'image', ...image, ...span(i, i) }); continue }
    // A file kept with the note, on a line of its own.
    const file = fileLine(trimmed)
    if (file) { flush(i); blocks.push({ kind: 'file', ...file, ...span(i, i) }); continue }

    if (trimmed.startsWith('>')) {
      flush(i)
      // Every > line that follows belongs to this quote or callout.
      const inner: string[] = []
      const from = i
      while (i < lines.length && lines[i]!.trimStart().startsWith('>')) inner.push(unquote(lines[i++]!.trimStart()))
      i--
      const header = calloutHeader(inner[0]!.trim())
      if (header) blocks.push({ kind: 'callout', ...header, body: parseLines(inner.slice(1), uniqueId), ...span(from, i) })
      else blocks.push({ kind: 'quote', lines: inner, ...span(from, i) })
      continue
    }

    // A table: a head row, its rule, then rows, each starting with |.
    if (trimmed.startsWith('|') && isTableRule(lines[i + 1])) {
      flush(i)
      const from = i
      const head = cells(raw)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i]!.trimStart().startsWith('|')) rows.push(cells(lines[i++]!))
      i--
      blocks.push({ kind: 'table', head, rows: rows.map(r => head.map((_, c) => r[c] ?? '')), ...span(from, i) })
      continue
    }

    const heading = trimmed.startsWith('### ') ? 3 : trimmed.startsWith('## ') ? 2 : trimmed.startsWith('# ') ? 1 : 0
    if (heading) {
      flush(i)
      const text = trimmed.slice(heading + 1).trim()
      blocks.push({ kind: 'heading', level: heading, text, id: uniqueId(text), ...span(i, i) })
      continue
    }

    const t = trimmed.trimEnd()
    if (t.length >= 3 && [...t].every(ch => ch === '-')) { flush(i); blocks.push({ kind: 'rule', ...span(i, i) }); continue }

    const bullet = trimmed.startsWith('- ') || trimmed.startsWith('* ')
    let numbered = 0
    while (isDigit(trimmed[numbered])) numbered++
    const ordered = numbered > 0 && trimmed.startsWith('. ', numbered)
    const indent = raw.length - trimmed.length
    if (bullet || ordered) {
      flushPara(lastText(i))
      // An item indented under an open list's item is a point inside it,
      // whatever its marker (1. Step / "   - detail").
      const depth = list && indent >= 2 ? (indent >= 6 ? 2 : 1) : 0
      if (depth === 0 && list && list.ordered !== ordered) flushList(lastText(i))
      if (!list) {
        list = { ordered, items: [] }; listFrom = i
        const first = ordered ? Number(trimmed.slice(0, numbered)) : 1
        if (ordered && first !== 1 && Number.isFinite(first)) list.start = first
      }
      if (depth > 0 && !list.depths) list.depths = list.items.map(() => 0)
      list.depths?.push(depth)
      list.items.push(bullet ? trimmed.slice(2) : trimmed.slice(numbered + 2))
      continue
    }
    // A line indented under a list item carries on that item.
    if (list && indent >= 2 && list.items.length) {
      list.items[list.items.length - 1] += ` ${trimmed.trim()}`
      continue
    }
    flushList(lastText(i))
    if (!para.length) paraFrom = i
    para.push(raw)
  }
  flush(lines.length)
  return blocks
}

// The headings of a note, in order, for its outline.
export function outline(blocks: Block[]): Array<{ level: 1 | 2 | 3; text: string; id: string }> {
  return blocks.flatMap(b => b.kind === 'heading' ? [{ level: b.level, text: b.text, id: b.id }] : [])
}

// "![Figure 2 · p. 4](kivo-image:abc123)" → { alt, id }. Any other image
// address stays text: a note never loads an image from another site.
export const IMAGE_SCHEME = 'kivo-image:'
export function imageLine(line: string): { alt: string; id: string } | null {
  const t = line.trim()
  if (!t.startsWith('![') || !t.endsWith(')')) return null
  const mid = t.indexOf('](')
  if (mid === -1) return null
  const ref = t.slice(mid + 2, -1).trim()
  if (!ref.startsWith(IMAGE_SCHEME)) return null
  const id = ref.slice(IMAGE_SCHEME.length)
  return /^[a-z0-9]{8,40}$/i.test(id) ? { alt: t.slice(2, mid).trim(), id } : null
}
// "[Lecture 4.pdf](kivo-file:abc123)" → { name, id }. Only Kio's own file ids.
export const FILE_SCHEME = 'kivo-file:'
export function fileLine(line: string): { name: string; id: string } | null {
  const t = line.trim()
  if (!t.startsWith('[') || !t.endsWith(')')) return null
  const mid = t.indexOf('](')
  if (mid < 2) return null
  const ref = t.slice(mid + 2, -1).trim()
  if (!ref.startsWith(FILE_SCHEME)) return null
  const id = ref.slice(FILE_SCHEME.length)
  const name = t.slice(1, mid).trim()
  return /^[a-z0-9]{8,40}$/i.test(id) && name && !name.includes('[') ? { name, id } : null
}
export const imageMarkdown = (alt: string, id: string) => `![${alt.split(']').join(')').split('\n').join(' ').trim()}](${IMAGE_SCHEME}${id})`

// ── Inside a line ────────────────────────────────────────────────────────────

export type InlineToken =
  | { kind: 'text' | 'bold' | 'italic' | 'highlight' | 'code' | 'tag'; text: string }
  | { kind: 'color'; text: string; color: NoteColor; highlight: boolean }
  | { kind: 'math'; text: string; display?: boolean }
  // label: written as [words](address), so the words are shown, not the address.
  | { kind: 'url'; text: string; href: string; label?: boolean }

function safeUrl(raw: string): string | null {
  try {
    const u = new URL(raw)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}

// A pair of marks around some text: `**bold**`, `==highlight==`, `*italic*`.
// The closing mark must follow text, so "2 * 3 * 4" stays as written.
function paired(text: string, i: number, mark: string): number {
  if (!text.startsWith(mark, i)) return -1
  const from = i + mark.length
  if (from >= text.length || text[from] === ' ') return -1
  const end = text.indexOf(mark, from)
  return end > from && text[end - 1] !== ' ' ? end : -1
}

// A bare address as it is shown: the site and the start of the path, never a
// long raw address (the full one is the link and its title).
export function shortAddress(href: string, max = 48): string {
  try {
    const u = new URL(href)
    const host = u.hostname.startsWith('www.') ? u.hostname.slice(4) : u.hostname
    const rest = `${u.pathname === '/' ? '' : u.pathname}${u.search}`
    const whole = `${host}${rest}`
    return whole.length <= max ? whole : `${whole.slice(0, max - 1)}…`
  } catch {
    return href
  }
}

export function inlineTokens(text: string): InlineToken[] {
  const out: InlineToken[] = []
  let i = 0, plain = ''
  const flush = () => { if (plain) { out.push({ kind: 'text', text: plain }); plain = '' } }
  const push = (token: InlineToken, next: number) => { flush(); out.push(token); i = next }
  let end = -1

  while (i < text.length) {
    const span = text[i] === '[' ? colorSpanAt(text, i) : null
    if (span) { push({ kind: 'color', text: span.words, color: span.color, highlight: span.highlight }, span.end); continue }
    // [words](https://…): a link shown as its words. Only a web address; anything
    // else stays as written.
    if (text[i] === '[') {
      const close = text.indexOf('](', i + 1)
      const words = close > i + 1 ? text.slice(i + 1, close) : ''
      if (words && !words.includes('[')) {
        end = text.indexOf(')', close + 2)
        const href = end > close + 2 ? safeUrl(text.slice(close + 2, end)) : null
        if (href) { push({ kind: 'url', text: words, href, label: true }, end + 1); continue }
      }
    }
    end = paired(text, i, '**')
    if (end !== -1) { push({ kind: 'bold', text: text.slice(i + 2, end) }, end + 2); continue }
    end = paired(text, i, '==')
    if (end !== -1) { push({ kind: 'highlight', text: text.slice(i + 2, end) }, end + 2); continue }
    if (text[i] === '*' && text[i + 1] !== '*') {
      end = paired(text, i, '*')
      if (end !== -1) { push({ kind: 'italic', text: text.slice(i + 1, end) }, end + 1); continue }
    }
    if (text[i] === '`') {
      end = text.indexOf('`', i + 1)
      if (end > i + 1) { push({ kind: 'code', text: text.slice(i + 1, end) }, end + 1); continue }
    }
    // $$maths$$ inside a line: drawn as a display, where it is.
    if (text.startsWith('$$', i) && text[i - 1] !== '\\') {
      end = text.indexOf('$$', i + 2)
      if (end > i + 2) { push({ kind: 'math', text: text.slice(i + 2, end).trim(), display: true }, end + 2); continue }
    }
    // \(maths\): LaTeX's own inline brackets.
    if (text.startsWith('\\(', i)) {
      end = text.indexOf('\\)', i + 2)
      if (end > i + 2) { push({ kind: 'math', text: text.slice(i + 2, end).trim() }, end + 2); continue }
    }
    // $maths$: the marks hug the maths, and a closing $ before a digit is a
    // price ("$5 and $10" stays as written). \$ is a dollar sign.
    if (text[i] === '$' && text[i - 1] !== '\\' && text[i + 1] !== '$' && text[i + 1] !== ' ' && text[i + 1] !== undefined) {
      end = text.indexOf('$', i + 1)
      while (end !== -1 && text[end - 1] === '\\') end = text.indexOf('$', end + 1)
      // Never across a `code` span: "$10, and `$x$`" is a price and some code.
      if (end > i + 1 && text[end - 1] !== ' ' && !isDigit(text[end + 1]) && !text.slice(i, end).includes('`')) { push({ kind: 'math', text: text.slice(i + 1, end) }, end + 1); continue }
    }
    // #tag: at the start of a word, a letter first. "C#" and "#1" stay text.
    if (text[i] === '#' && (i === 0 || text[i - 1] === ' ' || text[i - 1] === '(') && isWordChar(text[i + 1]) && !isDigit(text[i + 1])) {
      end = i + 1
      while (isWordChar(text[end])) end++
      push({ kind: 'tag', text: text.slice(i + 1, end) }, end)
      continue
    }
    if (text.startsWith('http://', i) || text.startsWith('https://', i)) {
      end = i
      while (end < text.length && text[end] !== ' ' && text[end] !== ')' && text[end] !== '>') end++
      // A sentence's full stop or comma is not part of the address.
      while (end > i && '.,;:!?'.includes(text[end - 1]!)) end--
      const href = safeUrl(text.slice(i, end))
      if (href) { push({ kind: 'url', text: text.slice(i, end), href }, end); continue }
    }
    plain += text[i]
    i++
  }
  flush()
  return out
}

// ── About the whole note ─────────────────────────────────────────────────────

// The address on the note's "Source:" line (the Source notes template), if
// it is a web address. It is what the reading view can open beside the note.
//   url    the address as written, for "open in a new tab"
//   view   what is shown beside the note: an arXiv abstract page refuses to
//          be shown inside another page, so its PDF is shown instead
//   pdf    a PDF, which the browser shows with its own viewer
export interface NoteSource { url: string; view: string; label: string; pdf: boolean }
export function sourceOf(body: string): NoteSource | null {
  for (const line of body.split('\n')) {
    // "Source: …", or a paper card's "> **Source:** …" (paper-source.ts).
    let t = line.trim()
    if (t.startsWith('>')) t = t.slice(1).trim()
    if (t.startsWith('**Source:**')) t = `Source:${t.slice(11)}`
    if (!t.toLowerCase().startsWith('source:')) continue
    const token = inlineTokens(t.slice(7).trim()).find(x => x.kind === 'url')
    if (!token || token.kind !== 'url') continue
    const u = new URL(token.href)
    const host = u.hostname.toLowerCase().startsWith('www.') ? u.hostname.slice(4) : u.hostname
    let view = token.href
    if (host === 'arxiv.org' && u.pathname.startsWith('/abs/')) view = `https://arxiv.org/pdf/${u.pathname.slice(5)}`
    const path = new URL(view).pathname.toLowerCase()
    const pdf = path.endsWith('.pdf') || (host === 'arxiv.org' && path.startsWith('/pdf/'))
    return { url: token.href, view, label: host, pdf }
  }
  return null
}

export function wordCount(body: string): number {
  let words = 0
  for (const w of body.split(' ').join('\n').split('\n')) if ([...w].some(ch => ch.toLowerCase() !== ch.toUpperCase() || isDigit(ch))) words++
  return words
}

export function tagsOf(body: string): string[] {
  const seen = new Map<string, string>()
  let code = false
  for (const line of body.split('\n')) {
    if (line.trimStart().startsWith('```')) { code = !code; continue }
    if (code) continue
    for (const t of inlineTokens(line)) if (t.kind === 'tag' && !seen.has(t.text.toLowerCase())) seen.set(t.text.toLowerCase(), t.text)
  }
  return [...seen.values()]
}

// Ticks or unticks the n-th checklist item of the list at [at, to) in the
// note's text: only that item's "[ ]" / "[x]" changes, everything else is
// kept byte for byte. null when the text there is no longer that list (the
// note changed): nothing is ticked rather than the wrong line.
export function toggleChecklistItem(body: string, at: number, to: number, n: number): string | null {
  if (at < 0 || to > body.length || at >= to) return null
  let index = 0
  let pos = at
  while (pos < to) {
    const end = body.indexOf('\n', pos)
    const lineEnd = end === -1 || end > to ? to : end
    const line = body.slice(pos, lineEnd)
    const indent = line.length - line.trimStart().length
    const rest = line.slice(indent)
    if ((rest.startsWith('- ') || rest.startsWith('* ')) && checkItem(rest.slice(2))) {
      if (index === n) {
        const markAt = pos + indent + 3
        const done = body[markAt] !== ' '
        return body.slice(0, markAt) + (done ? ' ' : 'x') + body.slice(markAt + 1)
      }
      index++
    }
    pos = lineEnd + 1
  }
  return null
}
