// The web app's calls to Nova. Contracts live in
// packages/api/src/nova/product/today.types.ts.

import type {
  NovaMessageResponse,
  NovaSessionCommand,
  NovaSessionResponse,
} from '@repo/api/nova/product/today.types'

import { announceSession } from '@/lib/focus/session-bus'

const FAILED = 'Could not reach Nova. Check your connection and try again.'

export async function sendSessionCommand(command: NovaSessionCommand): Promise<NovaSessionResponse> {
  try {
    const res = await fetch('/api/nova/session', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(command),
    })
    const body = await res.json() as NovaSessionResponse
    // Every place showing the session follows the change (lib/focus/session-bus.ts).
    announceSession(body)
    return body
  } catch {
    return { ok: false, error: 'failed', message: FAILED }
  }
}

export async function fetchSession(): Promise<NovaSessionResponse> {
  try {
    const res = await fetch('/api/nova/session', { cache: 'no-store' })
    return await res.json() as NovaSessionResponse
  } catch {
    return { ok: false, error: 'failed', message: FAILED }
  }
}

// about: a card on the Knowledge Map ("topic:<id>") the message is asked from;
// the server reads what it holds from the learner's own map.
export async function sendNovaMessage(text: string, about?: string): Promise<NovaMessageResponse> {
  try {
    const res = await fetch('/api/nova/message', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(about ? { text, about } : { text }),
    })
    return await res.json() as NovaMessageResponse
  } catch {
    return { ok: false, error: 'failed', message: FAILED }
  }
}
