// Tutor v2's answer: chips send the right context; sources are numbered by
// what code checked and each chip opens the right passage.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { TutorReply } from '@repo/api/nova/product/note-tutor.types'
import { TutorAnswer, chipAsk, numberedSources } from './tutor-answer'

const ref = { block: 'b2', start: 10, end: 60, hash: 'h1', heading: 'Deadlocks', excerpt: 'A deadlock needs four' }
const reply: TutorReply = {
  ok: true, mode: 'explain', format: 'v2', noteVersion: 'v', versionDiffers: false, partial: false,
  passage: { text: 'hold and wait', heading: 'Deadlocks', found: true },
  sources: [
    { id: 'S1', kind: 'note', recordId: 'n1', title: 'OS notes', domain: null, url: null },
    { id: 'S2', kind: 'resource', recordId: 'r1', title: "Banker's algorithm", domain: 'example.com', url: 'https://example.com' },
    { id: 'S3', kind: 'note', recordId: 'n3', title: 'Unused', domain: null, url: null },
  ],
  sections: [{ basis: 'notes', heading: null, text: 'Four conditions [S2], all at once [S1].', refs: [ref] }],
  cited: ['S2', 'S1'], examMarks: 5, refresher: { topicId: 't1', topic: 'Recursion', subjectId: 's', state: 'shaky' },
  steps: [], exercise: null, quiz: [], ideas: [], cards: [], verdict: null, organize: null, related: [], followUps: [], notInSources: false,
}

test('each chip sends its mode, the question and this answer, and the passage', () => {
  for (const [kind, mode] of [['simpler', 'simpler'], ['deeper', 'deeper'], ['example', 'example'], ['quiz', 'practice']] as const) {
    const ask = chipAsk(reply, 'What is a deadlock?', kind)
    assert.equal(ask.mode, mode)
    assert.deepEqual(ask.followUpOf, { question: 'What is a deadlock?', answer: 'Four conditions [S2], all at once [S1].' })
    assert.equal(ask.passage, 'hold and wait')
  }
  const exam = chipAsk(reply, 'q', 'exam', 10)
  assert.equal(exam.mode, 'exam')
  assert.equal(exam.marks, 10)
  assert.equal(exam.label, 'Exam answer · 10 marks')
})

test('sources are numbered by first use; only cited ones show; the note chip names its passage', () => {
  const n = numberedSources(reply)
  assert.deepEqual(n.map(x => [x.n, x.source.id]), [[1, 'S2'], [2, 'S1']])
  assert.deepEqual(n[1]!.refs, [ref])
  const html = renderToStaticMarkup(<TutorAnswer reply={reply} question="q" busy={false} showRefresher onAsk={() => {}} onReveal={() => {}} />)
  assert.match(html, /\[1\] Saved page · Banker&#x27;s algorithm/)
  assert.match(html, /href="\/saved\?page=r1"/)
  assert.match(html, /\[2\] OS notes · Deadlocks/)
  assert.doesNotMatch(html, /Unused/)
  assert.match(html, /data-cite="1"/)
  assert.match(html, /Exam-style answer · 5 marks/)
  assert.match(html, /This builds on <strong[^>]*>Recursion<\/strong>, which is Shaky for you/)
  assert.match(html, /href="\/map\?focus=topic%3At1"/)
  for (const c of ['simpler', 'deeper', 'example', 'exam', 'quiz']) assert.match(html, new RegExp(`data-chip="${c}"`))
  assert.doesNotMatch(renderToStaticMarkup(<TutorAnswer reply={reply} question="q" busy={false} showRefresher={false} onAsk={() => {}} onReveal={() => {}} />), /data-tutor-refresher/)
})

test('two passages under one heading are one chip', () => {
  const twice = { ...reply, sections: [{ ...reply.sections[0]!, refs: [ref, { ...ref, block: 'b3', hash: 'h2' }] }] }
  const html = renderToStaticMarkup(<TutorAnswer reply={twice} question="q" busy={false} showRefresher={false} onAsk={() => {}} onReveal={() => {}} />)
  assert.equal(html.split('[2] OS notes · Deadlocks').length - 1, 1)
})
