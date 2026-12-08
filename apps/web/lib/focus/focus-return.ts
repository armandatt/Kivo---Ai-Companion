// Where the learner was before opening the Focus room (Dec 2026): the room's
// Back returns there, exactly (the page restores its own view). This tab only.

const KEY = 'kivo-focus-return'

export function rememberFocusReturn() {
  try {
    const here = `${window.location.pathname}${window.location.search}${window.location.hash}`
    if (!here.startsWith('/focus')) window.sessionStorage.setItem(KEY, here)
  } catch { /* storage off: Back goes Home */ }
}

/** A remembered place, if it is a path on this site other than the room; else Home. */
export function safeReturn(at: string | null | undefined): string {
  return at && at.startsWith('/') && !at.startsWith('//') && !at.startsWith('/\\') && !at.startsWith('/focus') ? at : '/home'
}

/** The place to go back to: a path on this site, else Home. */
export function focusReturn(): string {
  try { return safeReturn(window.sessionStorage.getItem(KEY)) } catch { return '/home' }
}
