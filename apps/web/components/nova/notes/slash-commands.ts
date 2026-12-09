// The editor's slash menu (Dec 2026): "/" at the start of a line opens a
// list of blocks; typing filters it; choosing one puts the block's Markdown
// in place of "/what was typed". Pure, so it is tested (slash-commands.test.ts).
// Every block is ordinary note text: nothing here that could not be typed.

import type { Edited } from './note-format'

export interface SlashCommand {
  id: string
  label: string
  hint: string
  // Other words it is found by.
  words: string[]
  // The block, and where the selection goes inside it ([from, to) of the
  // snippet: the placeholder to type over).
  snippet: string
  select: [number, number]
}

const block = (id: string, label: string, hint: string, words: string[], snippet: string, placeholder: string): SlashCommand => {
  const at = snippet.indexOf(placeholder)
  return { id, label, hint, words, snippet, select: at >= 0 ? [at, at + placeholder.length] : [snippet.length, snippet.length] }
}

export const SLASH_COMMANDS: readonly SlashCommand[] = [
  block('h1', 'Heading 1', 'A big section heading', ['title', 'heading'], '# Heading', 'Heading'),
  block('h2', 'Heading 2', 'A section heading', ['heading', 'subheading'], '## Heading', 'Heading'),
  block('h3', 'Heading 3', 'A small heading', ['heading'], '### Heading', 'Heading'),
  block('bullets', 'Bulleted list', 'A list of points', ['list', 'ul', 'points'], '- Point', 'Point'),
  block('numbers', 'Numbered list', 'Steps in order', ['list', 'ol', 'steps', 'ordered'], '1. First step', 'First step'),
  block('checklist', 'Checklist', 'Things to tick off', ['todo', 'task', 'check'], '- [ ] To do', 'To do'),
  block('quote', 'Quote', 'Words from a source', ['cite', 'blockquote'], '> [!quote] Source\n> Quoted text', 'Quoted text'),
  block('info', 'Info callout', 'A note set apart', ['callout', 'note', 'info'], '> [!info] Note\n> Text', 'Text'),
  block('tip', 'Tip callout', 'A helpful tip', ['callout', 'hint', 'idea'], '> [!tip] Tip\n> Text', 'Text'),
  block('warning', 'Warning callout', 'A common mistake', ['callout', 'caution', 'mistake'], '> [!warning] Watch out\n> Text', 'Text'),
  block('exam', 'Exam tip', 'What examiners look for', ['callout', 'exam', 'marks'], '> [!tip] Exam tip\n> Text', 'Text'),
  block('definition', 'Definition', 'A term and its meaning', ['callout', 'term', 'def'], '> [!definition] Term\n> Meaning', 'Meaning'),
  block('toggle', 'Toggle', 'A section that folds away', ['fold', 'collapse', 'details', 'spoiler'], '> [!note]- Title\n> Hidden until opened', 'Title'),
  block('table', 'Table', 'Rows and columns with a header', ['grid', 'compare'], '| Column | Column |\n|---|---|\n| Cell | Cell |', 'Column'),
  block('code', 'Code block', 'Code with highlighting and Copy', ['snippet', 'program'], '```python\ncode\n```', 'code'),
  block('math', 'Maths block', 'An equation on its own line', ['equation', 'latex', 'formula', 'katex'], '$$\nE = mc^2\n$$', 'E = mc^2'),
  block('inline-math', 'Inline maths', 'An equation inside a sentence', ['equation', 'latex', 'formula'], '$x^2$', 'x^2'),
  block('divider', 'Divider', 'A line between sections', ['rule', 'hr', 'separator'], '---', ''),
  block('highlight', 'Highlight', 'Mark something to remember', ['mark', 'marker'], '==highlighted==', 'highlighted'),
  block('diagram', 'Diagram', 'A flowchart, drawn from text', ['mermaid', 'flowchart', 'chart', 'graph'], '```mermaid\nflowchart LR\n  A[Start] --> B[Next]\n```', 'A[Start] --> B[Next]'),
]

/** The commands that match what was typed after "/", best first. */
export function matchCommands(query: string, commands: readonly SlashCommand[] = SLASH_COMMANDS): SlashCommand[] {
  const q = query.trim().toLowerCase()
  if (!q) return [...commands]
  const scored = commands.flatMap(c => {
    const label = c.label.toLowerCase()
    const score = label.startsWith(q) ? 0 : label.split(' ').some(w => w.startsWith(q)) ? 1 : c.words.some(w => w.startsWith(q)) ? 2 : label.includes(q) ? 3 : -1
    return score < 0 ? [] : [{ c, score }]
  })
  return scored.sort((a, b) => a.score - b.score).map(x => x.c)
}

/**
 * Whether the caret is in a slash command: "/" at the start of its line
 * (after spaces only) and then only letters, digits, spaces or "-". Gives
 * where the "/" is and what was typed after it.
 */
export function slashAt(text: string, caret: number): { from: number; query: string } | null {
  const lineStart = text.lastIndexOf('\n', caret - 1) + 1
  const line = text.slice(lineStart, caret)
  const lead = line.length - line.trimStart().length
  if (line[lead] !== '/') return null
  const query = line.slice(lead + 1)
  if (query.length > 24 || [...query].some(ch => !(ch === ' ' || ch === '-' || (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9')))) return null
  return { from: lineStart + lead, query }
}

/** "/query" replaced by the command's block, with its placeholder selected. */
export function applyCommand(text: string, slash: { from: number; query: string }, c: SlashCommand): Edited {
  const end = slash.from + 1 + slash.query.length
  const out = text.slice(0, slash.from) + c.snippet + text.slice(end)
  return { text: out, start: slash.from + c.select[0], end: slash.from + c.select[1] }
}
