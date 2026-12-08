import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SLASH_COMMANDS, applyCommand, matchCommands, slashAt } from './slash-commands'
import { moveBlock } from './note-format'
import { parseBlocks } from './note-blocks'

test('"/" at the start of a line opens the menu; anywhere else it is just a slash', () => {
  assert.deepEqual(slashAt('Intro\n/tab', 10), { from: 6, query: 'tab' })
  assert.deepEqual(slashAt('  /', 3), { from: 2, query: '' })
  assert.equal(slashAt('a/b', 3), null)
  assert.equal(slashAt('https://x', 9), null)
  assert.equal(slashAt('/ta(', 4), null)
})

test('typing filters the menu, best match first', () => {
  assert.equal(matchCommands('tab')[0]?.id, 'table')
  assert.equal(matchCommands('exam')[0]?.id, 'exam')
  assert.equal(matchCommands('latex').some(c => c.id === 'math'), true)
  assert.equal(matchCommands('').length, SLASH_COMMANDS.length)
})

test('choosing a command puts in its block, a real block the reader draws', () => {
  const text = 'Intro\n/toggle'
  const toggle = SLASH_COMMANDS.find(c => c.id === 'toggle')!
  const r = applyCommand(text, { from: 6, query: 'toggle' }, toggle)
  assert.equal(r.text, 'Intro\n> [!note]- Title\n> Hidden until opened')
  assert.equal(r.text.slice(r.start, r.end), 'Title')
  const blocks = parseBlocks(r.text)
  assert.equal(blocks[1]?.kind === 'callout' && blocks[1].fold, 'closed')
  for (const c of SLASH_COMMANDS) assert.ok(parseBlocks(c.snippet).length > 0, c.id)
})

test('a block moves before another; the rest of the text is unchanged', () => {
  const body = '# A\n\nfirst\n\n## B\n\nsecond\n'
  const blocks = parseBlocks(body)
  const second = blocks[3]!, first = blocks[1]!
  const moved = moveBlock(body, second.at!, second.to!, first.at!)
  assert.equal(moved, '# A\n\nsecond\n\nfirst\n\n## B\n')
  assert.equal(moveBlock(body, first.at!, first.to!, body.length), '# A\n\n## B\n\nsecond\n\nfirst\n')
  assert.equal(moveBlock(body, first.at!, first.to!, first.at!), null)
})
