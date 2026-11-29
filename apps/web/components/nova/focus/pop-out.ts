// Popping the timer out of the page (30 Nov), in whichever way the browser has:
//   Document Picture-in-Picture  Chrome and Edge 116+: a real little page,
//                                with our own UI and every control
//   Video Picture-in-Picture     Safari (macOS and iPad) and any browser
//                                without the first: the timer drawn on a
//                                canvas, streamed into a muted video, popped
//                                out; the system's play/pause button pauses
//                                and resumes the session
// Neither (Firefox), or Safari refusing a stream: a small window of its own
// (/focus/mini), opened in the same click.

import { phaseOf, progressOf, shownTime, whatOf, type TimerView } from '@/lib/focus/timer-math'

type DPiP = { requestWindow: (o: { width: number; height: number }) => Promise<Window>; window: Window | null }
export const documentPip = (): DPiP | null =>
  typeof window !== 'undefined' && 'documentPictureInPicture' in window ? (window as unknown as { documentPictureInPicture: DPiP }).documentPictureInPicture : null

type WebkitVideo = HTMLVideoElement & { webkitSupportsPresentationMode?: (m: string) => boolean; webkitSetPresentationMode?: (m: string) => void; webkitPresentationMode?: string }
export function videoPipSupported(): boolean {
  if (typeof document === 'undefined') return false
  const canvasStream = typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype
  const v = document.createElement('video') as WebkitVideo
  const pip = (document.pictureInPictureEnabled && typeof v.requestPictureInPicture === 'function') || typeof v.webkitSupportsPresentationMode === 'function' && v.webkitSupportsPresentationMode('picture-in-picture')
  return canvasStream && !!pip
}
export type PopOutKind = 'document' | 'video' | null
export const popOutKind = (): PopOutKind => (documentPip() ? 'document' : videoPipSupported() ? 'video' : null)

// Copies this page's styles (and theme) into the pop-out document, so the
// pop-out is drawn with the app's own classes and tokens.
export function copyStyles(into: Window) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const css = Array.from(sheet.cssRules).map(r => r.cssText).join('\n')
      const style = into.document.createElement('style')
      style.textContent = css
      into.document.head.appendChild(style)
    } catch {
      if (sheet.href) { const link = into.document.createElement('link'); link.rel = 'stylesheet'; link.href = sheet.href; into.document.head.appendChild(link) }
    }
  }
  const html = document.documentElement
  into.document.documentElement.className = html.className
  for (const a of Array.from(html.attributes)) if (a.name.startsWith('data-') || a.name === 'style') into.document.documentElement.setAttribute(a.name, a.value)
  into.document.body.className = 'focus-pip-body'
}

// ── Video Picture-in-Picture (Safari) ─────────────────────────────────────────

export interface VideoPipHandlers { onPause: () => void; onResume: () => void; onClosed: () => void }

export class VideoPip {
  private canvas: HTMLCanvasElement
  private video: WebkitVideo
  private ctx: CanvasRenderingContext2D
  private quiet = false   // a play/pause this code made, not the learner
  private last: { view: TimerView; elapsed: number } | null = null
  open = false

  constructor(private handlers: VideoPipHandlers) {
    this.canvas = document.createElement('canvas')
    this.canvas.width = 640; this.canvas.height = 360
    this.ctx = this.canvas.getContext('2d')!
    const v = document.createElement('video') as WebkitVideo
    v.muted = true; v.playsInline = true; v.autoplay = true
    v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true')
    // In the page but out of sight: Safari won't pop out a display:none video.
    v.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1'
    document.body.appendChild(v)
    this.video = v
    this.draw({ status: 'in_progress', plannedDurationMinutes: 0, topicName: null, label: 'Focus' }, 0)
    v.srcObject = (this.canvas as HTMLCanvasElement & { captureStream: (fps?: number) => MediaStream }).captureStream(30)
    void v.play().catch(() => {})
    v.addEventListener('pause', () => { if (this.open && !this.quiet) handlers.onPause() })
    v.addEventListener('play', () => { if (this.open && !this.quiet) handlers.onResume() })
    v.addEventListener('leavepictureinpicture', () => { this.open = false; handlers.onClosed() })
    v.addEventListener('webkitpresentationmodechanged', () => { if (v.webkitPresentationMode !== 'picture-in-picture') { this.open = false; handlers.onClosed() } })
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.setActionHandler('pause', () => handlers.onPause())
        navigator.mediaSession.setActionHandler('play', () => handlers.onResume())
      } catch { /* not every action is supported */ }
    }
  }

  // Whether this browser will pop this video out (asked inside the click, so
  // the fallback window can still open there when it won't).
  supported(): boolean {
    const v = this.video
    if (typeof v.webkitSupportsPresentationMode === 'function') return v.webkitSupportsPresentationMode('picture-in-picture')
    return !!document.pictureInPictureEnabled && !v.disablePictureInPicture
  }

  // Must run inside the click: no awaits before the request.
  request(): Promise<void> {
    const v = this.video
    if (typeof v.requestPictureInPicture === 'function' && document.pictureInPictureEnabled) {
      return v.requestPictureInPicture().then(() => { this.open = true })
    }
    v.webkitSetPresentationMode?.('picture-in-picture')
    this.open = true
    return Promise.resolve()
  }

  close() {
    try {
      if (document.pictureInPictureElement === this.video) void document.exitPictureInPicture()
      else if (this.video.webkitPresentationMode === 'picture-in-picture') this.video.webkitSetPresentationMode?.('inline')
    } catch { /* already closed */ }
    this.open = false
  }

  destroy() {
    this.close()
    const s = this.video.srcObject as MediaStream | null
    s?.getTracks().forEach(t => t.stop())
    this.video.remove()
    if ('mediaSession' in navigator) { try { navigator.mediaSession.setActionHandler('pause', null); navigator.mediaSession.setActionHandler('play', null) } catch { /* */ } }
  }

  // The system's play/pause button follows the session.
  sync(view: TimerView, elapsed: number) {
    this.draw(view, elapsed)
    const paused = view.status !== 'in_progress'
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = paused ? 'paused' : 'playing'
        navigator.mediaSession.metadata = new MediaMetadata({ title: whatOf(view), artist: 'Kivo focus' })
      } catch { /* */ }
    }
    if (paused !== this.video.paused) {
      this.quiet = true
      const done = () => { window.setTimeout(() => { this.quiet = false }, 50) }
      if (paused) { this.video.pause(); done() } else void this.video.play().catch(() => {}).finally(done)
    }
  }

  draw(view: TimerView, elapsed: number) {
    this.last = { view, elapsed }
    const g = this.ctx, W = 640, H = 360
    const phase = phaseOf(view, elapsed)
    const accent = phase === 'paused' ? '#f5c26b' : '#5fe0bd'
    const bg = g.createLinearGradient(0, 0, W, H)
    bg.addColorStop(0, '#0d1117'); bg.addColorStop(1, '#101a1c')
    g.fillStyle = bg; g.fillRect(0, 0, W, H)
    const glow = g.createRadialGradient(170, 180, 20, 170, 180, 220)
    glow.addColorStop(0, phase === 'over' ? 'rgba(95,224,189,0.22)' : 'rgba(95,224,189,0.10)'); glow.addColorStop(1, 'rgba(95,224,189,0)')
    g.fillStyle = glow; g.fillRect(0, 0, W, H)
    // ring
    const cx = 170, cy = 180, r = 104
    g.lineWidth = 18; g.lineCap = 'round'
    g.strokeStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke()
    g.strokeStyle = accent; g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.005, progressOf(view, elapsed))); g.stroke()
    // centre mark: play or pause glyph
    g.fillStyle = accent
    if (phase === 'paused') { g.fillRect(cx - 18, cy - 24, 12, 48); g.fillRect(cx + 6, cy - 24, 12, 48) }
    else if (phase === 'over') { g.lineWidth = 12; g.strokeStyle = accent; g.beginPath(); g.moveTo(cx - 26, cy + 2); g.lineTo(cx - 6, cy + 22); g.lineTo(cx + 28, cy - 20); g.stroke() }
    else { g.beginPath(); g.arc(cx, cy, 13, 0, Math.PI * 2); g.fill() }   // running: a live dot (a play sign would read "press to play")
    // text
    const t = shownTime(view, elapsed)
    g.fillStyle = 'rgba(255,255,255,0.62)'; g.font = '500 26px -apple-system, system-ui, sans-serif'; g.textBaseline = 'alphabetic'
    // The topic, cut to the room there is (by width, not characters).
    let what = whatOf(view)
    if (g.measureText(what).width > 300) { while (what.length > 1 && g.measureText(`${what}…`).width > 300) what = what.slice(0, -1); what = `${what.trimEnd()}…` }
    g.fillText(what, 318, 122)
    g.fillStyle = '#f5f7fa'; g.font = `700 ${t.text.length > 6 ? 76 : 92}px ui-monospace, SFMono-Regular, Menlo, monospace`
    g.fillText(t.text, 314, 214)
    g.fillStyle = phase === 'paused' ? '#f5c26b' : phase === 'over' ? '#5fe0bd' : 'rgba(255,255,255,0.55)'
    g.font = '600 24px -apple-system, system-ui, sans-serif'
    g.fillText(phase === 'paused' ? 'Paused' : phase === 'over' ? 'Time’s up' : t.caption, 318, 258)
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.font = '500 18px -apple-system, system-ui, sans-serif'
    g.fillText('Kivo', 318, 316)
  }

  redraw() { if (this.last) this.draw(this.last.view, this.last.elapsed) }
}
