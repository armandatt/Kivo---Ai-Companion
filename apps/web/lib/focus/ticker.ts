// A one-second tick that keeps going in a hidden tab (30 Nov). Browsers slow a
// hidden page's timers (Chrome to once a minute after five minutes), which
// would freeze a pop-out timer drawn from this page; a dedicated worker's
// timer is not slowed that way. Falls back to setInterval.

export function everySecond(fn: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  try {
    const src = 'let t=setInterval(()=>postMessage(0),1000);onmessage=()=>{clearInterval(t);close()}'
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))
    const w = new Worker(url)
    URL.revokeObjectURL(url)
    w.onmessage = () => fn()
    return () => { try { w.postMessage('stop'); w.terminate() } catch { /* gone */ } }
  } catch {
    const t = window.setInterval(fn, 1000)
    return () => window.clearInterval(t)
  }
}
