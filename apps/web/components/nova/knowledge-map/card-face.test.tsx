// Map card visuals (29 Nov): status and memory strength are separate
// channels, and neither changes the card's own fill.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { MapNode } from '@repo/api/nova/product/knowledge-map.types'
import { memoryStrength } from '@repo/api/nova/engines/memory-strength'
import { CardFace } from './card-face'

type Topic = Extract<MapNode, { type: 'topic' }>
const base: Topic = { id: 'topic:t', type: 'topic', label: 'Paging', href: '/', subjectId: 's', subjectName: 'OS', sessions: 2, level: 'solid', masteryPercent: 84, notes: 0, resources: 0 } as Topic
const fillOf = (html: string) => html.match(/<rect[^>]*fill="([^"]+)"/)![1]

test('a status change never changes the card fill', () => {
  const fills = (['not_started', 'in_progress', 'completed'] as const).map(status => fillOf(renderToStaticMarkup(<svg><CardFace n={{ ...base, status }} detail={2} /></svg>)))
  assert.equal(new Set(fills).size, 1, fills.join(' | '))
  assert.match(fills[0]!, /var\(--sc\)/, 'the subject colour')
})

test('memory strength: label and bar in the subject accent; New has no bar; the hover says why', () => {
  const now = new Date('2026-11-10T00:00:00Z')
  const m = memoryStrength([{ at: new Date('2026-11-01T00:00:00Z'), minutes: 25, outcome: 'good', timed: true }, { at: new Date('2026-11-08T00:00:00Z'), minutes: 25, outcome: 'okay', timed: true }], now)
  const html = renderToStaticMarkup(<svg><CardFace n={{ ...base, memory: m }} detail={2} /></svg>)
  assert.match(html, new RegExp(`${m.percent}%`))
  assert.match(html, /data-memory-bar="true"|data-memory-bar=""/)
  assert.match(html, /fill="var\(--sc\)" data-memory-bar/)
  assert.match(html, /<title>2 sessions · last 2 days ago/)
  const fresh = renderToStaticMarkup(<svg><CardFace n={{ ...base, sessions: 0, memory: memoryStrength([], now) }} detail={2} /></svg>)
  assert.match(fresh, />New</)
  assert.doesNotMatch(fresh, /data-memory-bar/)
})
