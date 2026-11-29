// One running focus session, many places showing it (30 Nov): Home, the
// Focus room, the floating timer, the pop-out window and other Kivo tabs.
// After any session command succeeds, the response is announced here: this
// tab's listeners take it as it is; other tabs are told to read the server
// again (BroadcastChannel; Safari 15.4+, Chrome 54+). Nothing is decided here.

import type { NovaSessionResponse } from '@repo/api/nova/product/today.types'

const EVENT = 'kivo:session'
const CHANNEL = 'kivo-session'
let channel: BroadcastChannel | null = null
const ch = () => {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null
  return (channel ??= new BroadcastChannel(CHANNEL))
}

export function announceSession(res: NovaSessionResponse) {
  if (typeof window === 'undefined' || !res.ok) return
  window.dispatchEvent(new CustomEvent(EVENT, { detail: res }))
  try { ch()?.postMessage({ type: 'changed', at: Date.now() }) } catch { /* another tab will read on focus */ }
}

// res: a response from this tab; null: another tab changed it, read again.
export function onSessionChange(cb: (res: NovaSessionResponse | null) => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const local = (e: Event) => cb((e as CustomEvent<NovaSessionResponse>).detail)
  const remote = () => cb(null)
  window.addEventListener(EVENT, local)
  const c = ch()
  c?.addEventListener('message', remote)
  return () => { window.removeEventListener(EVENT, local); c?.removeEventListener('message', remote) }
}
