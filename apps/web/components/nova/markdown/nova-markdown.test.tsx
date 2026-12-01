// NovaMarkdown on a fixed set of answers (packages/api/tests/fixtures/
// markdown/samples.json, shared with the Telegram converter's tests):
// tables, maths, code, nested lists, diagrams and answers cut mid-stream.
// Snapshots: node --test --test-update-snapshots to accept a change.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { NovaMarkdown, highlighted } from './nova-markdown'
import { healPartial } from './stream-heal'

const samples = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../../../packages/api/tests/fixtures/markdown/samples.json'), 'utf8')) as Record<string, string>
const html = (text: string, streaming = false) => renderToStaticMarkup(<NovaMarkdown text={text} streaming={streaming} />)

for (const [name, text] of Object.entries(samples)) {
  test(`renders: ${name}`, t => {
    t.assert.snapshot(html(text, name.startsWith('partial')))
  })
}

test('a table is a table, maths is KaTeX, code is highlighted with Copy, nested points sit inside their item', () => {
  assert.match(html(samples.table!), /<table/)
  assert.match(html(samples.maths!), /class="katex/)
  const code = html(samples.code!)
  assert.match(code, /data-nova-code="python"/)
  assert.match(code, /hljs-keyword/)
  assert.match(code, /data-copy-code/)
  const nested = html(samples.nested!)
  assert.match(nested, /<ol[^>]*>.*<li[^>]*>.*<ul class="mt-1 list-\[circle\]/)
  // "3." after a blank line keeps counting.
  assert.match(nested, /<ol start="3"/)
})

test('nothing the model writes becomes HTML', () => {
  const out = html(samples.escape!)
  assert.doesNotMatch(out, /<script/)
  assert.match(out, /&lt;script&gt;/)
  assert.equal(highlighted('<b>x</b>', 'nope').html, '&lt;b&gt;x&lt;/b&gt;')
  assert.doesNotMatch(highlighted('if a < b: print("<i>")', 'python').html, /<i>/)
})

test('a diagram waits for the browser; mid-stream it is held back whole', () => {
  assert.match(html(samples.mermaid!), /data-nova-diagram-pending/)
  assert.doesNotMatch(healPartial(samples.partial_mermaid!), /mermaid/)
})

test('an answer cut mid-stream draws without broken blocks', () => {
  assert.ok(healPartial(samples.partial_fence!).endsWith('```'))
  assert.doesNotMatch(healPartial(samples.partial_table!), /fo$/)
  assert.match(healPartial(samples.partial_table!), /\| 1 \| 2 \|$/)
  assert.doesNotMatch(healPartial(samples.partial_math!), /frac/)
  assert.equal(healPartial('Read **this'), 'Read')
  assert.equal(healPartial('It costs $5 today'), 'It costs $5 today')
  assert.equal(healPartial('| A | B |'), '')
  // A finished answer is unchanged.
  for (const name of ['concept', 'table', 'maths', 'code', 'nested', 'mermaid']) assert.equal(healPartial(samples[name]!), samples[name])
})
