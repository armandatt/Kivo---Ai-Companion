// An answer still being written, made safe to draw (Tutor v2, Dec 2026).
// While the model writes, the page draws the words so far with the same
// renderer as the finished answer, so nothing jumps when it completes. A
// block cut in half would draw wrongly (an open code fence swallows the rest,
// half a table row is a paragraph, half a $$ block is raw LaTeX, half a
// diagram cannot parse), so the unfinished end is closed or held back until
// the next words arrive. Pure, no imports: held by stream-heal.test.ts.

export function healPartial(text: string): string {
  let lines = text.split('\n')

  // An open code fence: closed, so the code shows as code while it is
  // written. An open diagram is held back whole until it is finished.
  let open = -1
  lines.forEach((l, i) => { if (l.trimStart().startsWith('```')) open = open === -1 ? i : -1 })
  if (open !== -1) {
    const lang = lines[open]!.trimStart().slice(3).trim().toLowerCase()
    if (lang.startsWith('mermaid')) lines = lines.slice(0, open)
    else lines = [...lines, '```']
  }

  // An open $$ display block (a line that is just $$): held back.
  let mathOpen = -1
  let inCode = false
  lines.forEach((l, i) => {
    const t = l.trim()
    if (t.startsWith('```')) inCode = !inCode
    else if (!inCode && t === '$$') mathOpen = mathOpen === -1 ? i : -1
  })
  if (mathOpen !== -1) lines = lines.slice(0, mathOpen)

  // The last line, still being written.
  const last = lines.at(-1) ?? ''
  const t = last.trim()
  // Half a table row: held back. A table header with no separator yet: the
  // whole table waits, so it never shows as a paragraph of pipes first.
  if (t.startsWith('|') && !(t.endsWith('|') && t.length > 1)) lines = lines.slice(0, -1)
  let end = lines.length
  while (end > 0 && lines[end - 1]!.trim().startsWith('|')) end--
  const table = lines.slice(end)
  if (table.length === 1 || (table.length >= 2 && !table[1]!.includes('-'))) lines = lines.slice(0, end)

  let out = lines.join('\n')
  // An inline $ or ** opened on the last line and not closed: held back from
  // there, so raw marks never flash.
  const tail = out.slice(out.lastIndexOf('\n') + 1)
  if (!tail.trimStart().startsWith('```')) {
    const cut = unclosedAt(tail)
    if (cut !== -1) out = out.slice(0, out.length - tail.length + cut).trimEnd()
  }
  return out
}

// Where an unclosed ** or $…$ starts in a line, or -1.
function unclosedAt(line: string): number {
  let bold = -1, dollar = -1, code = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '`') { code = !code; continue }
    if (code) continue
    if (c === '*' && line[i + 1] === '*') { bold = bold === -1 ? i : -1; i++; continue }
    if (c === '$' && line[i + 1] === '$') { dollar = dollar === -1 ? i : -1; i++; continue }
    if (c === '$') {
      // A price ("$5") is not maths: an opening $ before a digit is left.
      if (dollar === -1 && line[i + 1] !== undefined && line[i + 1]! >= '0' && line[i + 1]! <= '9') continue
      dollar = dollar === -1 ? i : -1
    }
  }
  const at = [bold, dollar].filter(x => x !== -1)
  return at.length ? Math.min(...at) : -1
}
