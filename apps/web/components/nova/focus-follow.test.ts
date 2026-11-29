import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clockText, focusTitle } from './focus-follow'

test('the tab title carries the clock and what it is on; paused says so', () => {
  assert.equal(focusTitle({ status: 'in_progress', topicName: 'Operating Systems' }, 18 * 60 + 42), '▶ 18:42 · Operating Systems')
  assert.equal(focusTitle({ status: 'paused', topicName: 'Operating Systems' }, 18 * 60 + 42), '⏸ Paused · 18:42')
  assert.equal(focusTitle({ status: 'in_progress', topicName: null, label: 'Quick focus' }, 5), '▶ 00:05 · Quick focus')
  assert.equal(clockText(3 * 3600 + 7), '3:00:07')
})
