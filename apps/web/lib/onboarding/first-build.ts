// The goal and file from one-page onboarding, handed to Build with Nova
// (Dec 2026). This tab only; taken once, so a later visit starts empty.

export const FIRST_BUILD_KEY = 'kio-first-build'

export type FirstBuild = {
  text: string
  file: { name: string; type: string; data: string } | null
  // A file too big to hand over: named, so the page can ask for it again.
  fileLeft?: string | null
}

export function readFirstBuild(raw: string | null): FirstBuild | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Partial<FirstBuild>
    if (typeof v.text !== 'string') return null
    const f = v.file && typeof v.file === 'object' && typeof v.file.name === 'string' && typeof v.file.type === 'string' && typeof v.file.data === 'string' ? v.file : null
    return { text: v.text.slice(0, 2_000), file: f, fileLeft: typeof v.fileLeft === 'string' ? v.fileLeft : null }
  } catch { return null }
}

export function takeFirstBuild(): FirstBuild | null {
  try {
    const raw = window.sessionStorage.getItem(FIRST_BUILD_KEY)
    window.sessionStorage.removeItem(FIRST_BUILD_KEY)
    return readFirstBuild(raw)
  } catch { return null }
}

export function fileOf(f: NonNullable<FirstBuild['file']>): File {
  const bin = atob(f.data)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new File([bytes], f.name, { type: f.type })
}
