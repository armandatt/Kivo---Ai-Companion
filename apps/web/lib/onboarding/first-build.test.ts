import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFirstBuild } from './first-build'

test('the onboarding hand-off is read once, and anything odd is ignored', () => {
  assert.deepEqual(readFirstBuild(JSON.stringify({ text: 'OS for sem 5', file: null })), { text: 'OS for sem 5', file: null, fileLeft: null })
  assert.equal(readFirstBuild('not json'), null)
  assert.equal(readFirstBuild(JSON.stringify({ file: null })), null)
  assert.deepEqual(readFirstBuild(JSON.stringify({ text: 'x', file: { name: 'a.pdf', type: 'application/pdf' } }))?.file, null)
})
