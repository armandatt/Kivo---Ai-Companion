// The web app's calls to Nova's tutor on a note and to the file import.
// Each is one request the learner made; neither stores anything.

import type { TutorRequest, TutorResponse } from '@repo/api/nova/product/note-tutor.types'
import type { NoteImportResponse } from '@repo/api/nova/product/note-import'
import type { EditRequest, EditResponse } from '@repo/api/nova/product/note-edit.types'
import { streamPost } from '../stream-post'

const FAILED = 'Could not reach the server. Check your connection and try again.'

export async function post<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T | { ok: false; error: 'failed' | 'unauthenticated' | 'aborted'; message: string }> {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', signal })
    if (res.status === 401) { window.location.href = '/signin'; return { ok: false, error: 'unauthenticated', message: 'Sign in again.' } }
    const data = await res.json().catch(() => null) as (T & { ok?: boolean; message?: string }) | null
    // A host's own error page (a timeout at the proxy) is not an answer.
    if (!data || typeof data.ok !== 'boolean') {
      return { ok: false, error: 'failed', message: res.status === 504 || res.status === 502 ? 'That took too long to come back. Try again.' : FAILED }
    }
    return data
  } catch (err) {
    if ((err as Error).name === 'AbortError') return { ok: false, error: 'aborted', message: 'Stopped.' }
    return { ok: false, error: 'failed', message: FAILED }
  }
}

export const askTutor = (noteId: string, request: TutorRequest, signal?: AbortSignal, onText?: (text: string) => void) =>
  streamPost<TutorResponse>(`/api/nova/notes/${encodeURIComponent(noteId)}/tutor`, request, { signal, onText })

// Nova's editor: a proposal of changes to the note. Nothing changes until
// the learner applies it on the page.
export const proposeEdit = (noteId: string, request: EditRequest, signal?: AbortSignal) =>
  post<EditResponse>(`/api/nova/notes/${encodeURIComponent(noteId)}/edit`, request, signal)

// The file is sent as base64 inside the JSON, as Create with Nova sends files.
export async function transcribeFile(file: File, signal?: AbortSignal) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return post<NoteImportResponse>('/api/nova/notes/import', { file: { name: file.name, data: btoa(binary) } }, signal)
}

// The Tutor's conversation on a note, kept on the server (1 Dec) so a reload,
// a new tab or another device shows it. null: it could not be read (offline);
// the page keeps what the tab has.
export type KeptConversation = { entries: unknown[]; version: number; updatedAt: string | null }
export async function getConversation(noteId: string): Promise<KeptConversation | null> {
  try {
    const res = await fetch(`/api/nova/notes/${encodeURIComponent(noteId)}/tutor/conversation`, { cache: 'no-store' })
    if (!res.ok) return null
    const data = await res.json() as { ok?: boolean } & KeptConversation
    return data.ok && Array.isArray(data.entries) ? { entries: data.entries, version: data.version, updatedAt: data.updatedAt } : null
  } catch { return null }
}
export async function putConversation(noteId: string, entries: unknown[], version: number): Promise<{ ok: true; version: number } | { ok: false; conflict: KeptConversation | null }> {
  try {
    const res = await fetch(`/api/nova/notes/${encodeURIComponent(noteId)}/tutor/conversation`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ entries, version }), cache: 'no-store' })
    const data = await res.json().catch(() => null) as { ok?: boolean; version?: number; error?: string; current?: KeptConversation } | null
    if (data?.ok && typeof data.version === 'number') return { ok: true, version: data.version }
    return { ok: false, conflict: data?.error === 'conflict' && data.current ? data.current : null }
  } catch { return { ok: false, conflict: null } }
}
