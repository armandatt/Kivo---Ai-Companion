import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sectionMarkdown } from './explain-section'
import { parseBlocks } from './note-blocks'

test('a Nova section is a Nova callout in the note, and reads back as its Markdown', () => {
  const callout = '> [!nova] Deadlocks\n> A **deadlock** is…\n>\n> ```mermaid\n> flowchart LR\n> A-->B\n> ```'
  const [b] = parseBlocks(`${callout}\n`)
  assert.equal(b?.kind, 'callout')
  assert.equal(b?.kind === 'callout' && b.type, 'nova')
  assert.equal(b?.kind === 'callout' && b.body.some(x => x.kind === 'code' && x.lang === 'mermaid'), true)
  assert.equal(sectionMarkdown(callout), '## Deadlocks\n\nA **deadlock** is…\n\n```mermaid\nflowchart LR\nA-->B\n```')
})
