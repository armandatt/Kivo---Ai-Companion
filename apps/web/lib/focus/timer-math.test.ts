import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clockText, nearestCorner, phaseOf, progressOf, shownTime, tabTitle } from './timer-math'

const timed = { status: 'in_progress', plannedDurationMinutes: 25, topicName: 'Operating Systems' }
const untimed = { status: 'in_progress', plannedDurationMinutes: 0, topicName: null, label: 'Quick focus' }

test('a timed session counts down, then up past its plan', () => {
  assert.deepEqual(shownTime(timed, 6 * 60 + 18), { text: '18:42', caption: 'left' })
  assert.deepEqual(shownTime(timed, 25 * 60 + 133), { text: '+02:13', caption: 'over plan' })
  assert.equal(phaseOf(timed, 25 * 60), 'over')
  assert.equal(progressOf(timed, 25 * 60 + 500), 1)
})
test('untimed counts up and the ring still moves', () => {
  assert.deepEqual(shownTime(untimed, 65), { text: '01:05', caption: 'focused' })
  assert.ok(progressOf(untimed, 750) > 0.49 && progressOf(untimed, 750) < 0.51)
})
test('the tab title says where it stands', () => {
  assert.equal(tabTitle(timed, 6 * 60 + 18), '▶ 18:42 · Operating Systems')
  assert.equal(tabTitle({ ...timed, status: 'paused' }, 6 * 60 + 18), '⏸ Paused · 18:42')
  assert.equal(tabTitle(timed, 26 * 60), '✓ Time’s up · Operating Systems')
  assert.equal(tabTitle(untimed, 5), '▶ 00:05 · Quick focus')
  assert.equal(clockText(3 * 3600 + 7), '3:00:07')
})
test('a dragged timer snaps to the nearest corner', () => {
  assert.equal(nearestCorner(10, 10, 1000, 800), 'tl')
  assert.equal(nearestCorner(900, 700, 1000, 800), 'br')
})
