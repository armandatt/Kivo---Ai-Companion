import { test } from 'node:test'
import assert from 'node:assert/strict'
import { safeReturn } from './focus-return'

test('the Focus room goes back to the exact place, never off the site', () => {
  assert.equal(safeReturn('/map?map=os&node=topic:42&panel=details'), '/map?map=os&node=topic:42&panel=details')
  assert.equal(safeReturn('/notes/abc#block-3'), '/notes/abc#block-3')
  assert.equal(safeReturn(null), '/home')
  assert.equal(safeReturn('//evil.example/x'), '/home')
  assert.equal(safeReturn('/\\evil.example'), '/home')
  assert.equal(safeReturn('https://evil.example'), '/home')
  assert.equal(safeReturn('/focus'), '/home')
})
