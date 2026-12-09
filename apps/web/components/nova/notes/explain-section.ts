// A Nova section in a note ("> [!nova] Title" and its quoted body), back to
// the Markdown it holds, title first: what is sent when it is asked again.
// Pure.

/** A Nova section's text without its "> " quoting and its [!nova] line: the Markdown it holds, title first. */
export function sectionMarkdown(calloutText: string): string {
  const lines = calloutText.split('\n')
  const head = lines[0]?.replace(/^>\s?/, '') ?? ''
  const title = head.startsWith('[!nova]') ? head.slice(7).trim() : ''
  const body = lines.slice(1).map(l => (l.startsWith('> ') ? l.slice(2) : l === '>' ? '' : l))
  return `${title ? `## ${title}\n\n` : ''}${body.join('\n').trim()}`
}
