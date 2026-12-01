// The map's adds and deletes, each through the route that already owns the
// record: Subject Studio's batch (POST /api/nova/subjects, applied whole or
// not at all, against the version it was made from), the archive route, and
// the task routes. Each route checks the learner and every id again; nothing
// here is trusted by the server.

import type { StudyEditResponse, StudyStructure, StudyStructureView, StudyEdit } from '@repo/api/nova/product/setup-edit.types'
import type { TaskInput, TaskResponse } from '@repo/api/nova/product/tasks.types'
import type { DeletionScope } from '@repo/api/nova/product/builder.types'
import type { AddRequest, DeleteRequest } from './map-structure'
import type { ConnectRequest } from './map-connect'
import { addNoteLink, fileItem } from './map-actions'
import type { DisconnectRequest } from './map-disconnect'
import { removeLink } from './map-edit'
import { fetchNote, updateNote } from '../notes/notes-api'
import { linkKey } from '@repo/api/nova/product/note-links'

const OFFLINE = 'Could not reach the server. Check your connection and try again.'

async function call<T>(url: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<{ status: number; json: T | null }> {
  const res = await fetch(url, {
    method, cache: 'no-store',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (res.status === 401) window.location.href = '/signin'
  return { status: res.status, json: await res.json().catch(() => null) as T | null }
}

export type Outcome<T = undefined> = { ok: true; value: T; said: string[] } | { ok: false; message: string; stale?: boolean }

export async function loadStructure(): Promise<Outcome<StudyStructure>> {
  try {
    const { json } = await call<StudyStructureView>('/api/nova/subjects', 'GET')
    if (json && json.status === 'ready') return { ok: true, value: { version: json.version, subjects: json.subjects }, said: [] }
    return { ok: false, message: "Couldn't load your subjects and topics." }
  } catch { return { ok: false, message: OFFLINE } }
}

async function studyBatch(version: string, edits: StudyEdit[], kept?: { trashId: string | null }): Promise<Outcome<StudyStructure>> {
  try {
    const { json } = await call<StudyEditResponse>('/api/nova/subjects', 'POST', { version, edits })
    if (json?.ok) { if (kept) kept.trashId = json.trashId ?? null; return { ok: true, value: json.structure, said: json.applied } }
    if (json && json.error === 'stale') return { ok: false, stale: true, message: 'Your subjects changed somewhere else after the map loaded. Nothing was changed. The map has been reloaded: look again and try once more.' }
    return { ok: false, message: json?.issues?.[0]?.message ?? json?.message ?? 'Nothing was changed. Try again.' }
  } catch { return { ok: false, message: OFFLINE } }
}

// An add, from the structure as it now is. A batch made against an older
// version is refused by the server; an add is checked against the current
// one, so it is read fresh first.
export async function sendAdd(req: AddRequest): Promise<Outcome<{ before: StudyStructure | null; after: StudyStructure | null; taskId: string | null }>> {
  if (req.route === 'task') {
    try {
      const { json } = await call<TaskResponse>('/api/nova/tasks', 'POST', req.input satisfies TaskInput)
      if (json?.ok) return { ok: true, value: { before: null, after: null, taskId: json.task.id }, said: [`Added “${json.task.title}”.`] }
      return { ok: false, message: (json && !json.ok && json.message) || 'The task wasn’t saved. Try again.' }
    } catch { return { ok: false, message: OFFLINE } }
  }
  const before = await loadStructure()
  if (!before.ok) return before
  const done = await studyBatch(before.value.version, req.edits)
  if (!done.ok) return done
  return { ok: true, value: { before: before.value, after: done.value, taskId: null }, said: done.said }
}

// What a topic says about itself, after it was made.
export async function describeTopic(structure: StudyStructure, topicId: string, explanation: string): Promise<Outcome> {
  const done = await studyBatch(structure.version, [{ op: 'update_topic', topicId, details: { explanation } }])
  return done.ok ? { ok: true, value: undefined, said: done.said } : done
}

// A deletion, against the structure the learner saw when they confirmed it:
// if it changed meanwhile, nothing is deleted and they look again.
// trashId: the Recently deleted item it went into (topics and subjects), for Undo.
export async function sendDelete(req: DeleteRequest, structure: StudyStructure | null): Promise<Outcome<{ trashId: string | null }>> {
  if (req.route === 'study') {
    if (!structure) return { ok: false, message: 'Nothing was changed. Try again.' }
    const kept = { trashId: null as string | null }
    const done = await studyBatch(structure.version, req.edits, kept)
    return done.ok ? { ok: true, value: kept, said: done.said } : done
  }
  try {
    // Steps kept first, so a failure part way leaves every step in place.
    for (const id of req.lift) {
      const { json } = await call<TaskResponse>(`/api/nova/tasks/${encodeURIComponent(id)}`, 'PATCH', { parentId: null } satisfies TaskInput)
      if (!json?.ok) return { ok: false, message: `A step couldn’t be kept${json && !json.ok ? `: ${json.message}` : ''}. The task was not deleted.` }
    }
    const { status, json } = await call<{ ok: boolean; message?: string }>(`/api/nova/tasks/${encodeURIComponent(req.remove)}`, 'DELETE')
    if (json?.ok) return { ok: true, value: { trashId: null }, said: ['Deleted.'] }
    if (status === 404) return { ok: true, value: { trashId: null }, said: ['It was already gone.'] }
    return { ok: false, message: json?.message ?? 'The task wasn’t deleted. Try again.' }
  } catch { return { ok: false, message: OFFLINE } }
}

export async function archiveTopic(topicId: string): Promise<Outcome> {
  try {
    const { json } = await call<{ ok: boolean; message?: string }>('/api/nova/topics/archive', 'POST', { topicId, archived: true })
    return json?.ok ? { ok: true, value: undefined, said: ['Archived. Its history stays; restore it in Subject Studio on Knowledge.'] } : { ok: false, message: json?.message ?? 'Nothing was changed. Try again.' }
  } catch { return { ok: false, message: OFFLINE } }
}

// A connection: one request, so it lands whole or not at all. A move of a
// subject or topic is a Subject Studio batch against the structure as it now
// is; a task's move or wait is one guarded update; filing and [[links]] go
// through the note and saved-page routes the map already uses.
export async function sendConnect(req: ConnectRequest, label: string): Promise<Outcome> {
  if (req.route === 'study') {
    const now = await loadStructure()
    if (!now.ok) return now
    const done = await studyBatch(now.value.version, req.edits)
    return done.ok ? { ok: true, value: undefined, said: done.said } : done
  }
  if (req.route === 'file') {
    const out = await fileItem(req.kind, req.id, req.to, req.version, label)
    return out.kind === 'done' ? { ok: true, value: undefined, said: [out.message] } : { ok: false, message: out.message, stale: out.kind === 'conflict' }
  }
  if (req.route === 'link') {
    const out = await addNoteLink(req.noteId, req.plan)
    return out.kind === 'done' ? { ok: true, value: undefined, said: [out.message] } : { ok: false, message: out.message, stale: out.kind === 'conflict' }
  }
  try {
    const { status, json } = await call<TaskResponse>(`/api/nova/tasks/${encodeURIComponent(req.taskId)}`, 'PATCH', req.patch)
    if (!json?.ok) return { ok: false, message: (json && !json.ok && json.message) || (status === 404 ? 'That task no longer exists. The map has been reloaded.' : 'Nothing was changed. Try again.'), stale: status === 404 }
    // A server that does not know waits yet would answer ok and add none: check.
    if (req.patch.waitFor && !(json.task.after ?? []).includes(req.patch.waitFor)) return { ok: false, message: 'The wait wasn’t saved: the server doesn’t support waits from the map yet.' }
    return { ok: true, value: undefined, said: [] }
  } catch { return { ok: false, message: OFFLINE } }
}

// Removing one connection: one request, checked against what it asked for.
export async function sendDisconnect(req: DisconnectRequest, label: string): Promise<Outcome> {
  if (req.route === 'study') {
    const now = await loadStructure()
    if (!now.ok) return now
    const done = await studyBatch(now.value.version, req.edits)
    return done.ok ? { ok: true, value: undefined, said: [] } : done
  }
  if (req.route === 'file') {
    const out = await fileItem(req.kind, req.id, { subjectId: req.subjectId, topicName: null }, req.version, label)
    return out.kind === 'done' ? { ok: true, value: undefined, said: [] } : { ok: false, message: out.message, stale: out.kind === 'conflict' }
  }
  try {
    if (req.route === 'unfile') {
      if (req.kind === 'note') {
        const saved = await updateNote(req.id, { subjectId: null, topicName: null, ...(req.version ? { baseUpdatedAt: req.version } : {}) })
        if (saved.ok) return { ok: true, value: undefined, said: [] }
        return { ok: false, message: saved.error === 'conflict' ? CONFLICT : saved.message, stale: saved.error === 'conflict' }
      }
      const { json } = await call<{ ok: boolean; message?: string; resource?: { subjectId: string | null } }>(`/api/nova/learning-events/${encodeURIComponent(req.id)}`, 'PATCH', { unfile: true })
      if (json?.ok && json.resource?.subjectId === null) return { ok: true, value: undefined, said: [] }
      return { ok: false, message: json?.ok ? 'The page wasn’t unfiled: the server doesn’t support it from the map yet.' : json?.message ?? 'Nothing was changed. Try again.' }
    }
    if (req.route === 'unlink') {
      // From the note as the server has it now, guarded on that version.
      const opened = await fetchNote(req.noteId)
      if (!opened.ok) return { ok: false, message: opened.message }
      const body = removeLink(opened.note.body, req.title)
      if (body === null) return { ok: true, value: undefined, said: ['The note no longer links there.'] }
      const saved = await updateNote(req.noteId, { body, baseUpdatedAt: opened.note.updatedAt })
      if (!saved.ok) return { ok: false, message: saved.error === 'conflict' ? CONFLICT : saved.message, stale: saved.error === 'conflict' }
      if (saved.note.links.outgoing.some(l => linkKey(l.title) === linkKey(req.title))) return { ok: false, message: 'The note still links there. Open it to remove the link.' }
      return { ok: true, value: undefined, said: [] }
    }
    const { status, json } = await call<TaskResponse>(`/api/nova/tasks/${encodeURIComponent(req.taskId)}`, 'PATCH', req.patch)
    if (!json?.ok) return { ok: false, message: (json && !json.ok && json.message) || (status === 404 ? 'That task no longer exists. The map has been reloaded.' : 'Nothing was changed. Try again.'), stale: status === 404 }
    if (req.patch.stopWaitingFor && (json.task.after ?? []).includes(req.patch.stopWaitingFor)) return { ok: false, message: 'The wait wasn’t removed: the server doesn’t support it from the map yet.' }
    return { ok: true, value: undefined, said: [] }
  } catch { return { ok: false, message: OFFLINE } }
}

const CONFLICT = 'The note changed somewhere else after the map loaded. Nothing was overwritten. The map has been reloaded: try again.'

// A whole map in one go: a workspace's, or one subject with the subjects inside
// it (POST /api/nova/knowledge-map/delete). What goes is read from the server
// first, and the server deletes exactly that, or nothing.
export type MapDeleteTarget = { workspaceId: string } | { subjectId: string }
// clear: the map stays (its subjects, emptied; a workspace's record); delete: it goes.
export type MapDeleteMode = 'delete' | 'clear'
export type MapDeleteScope = Omit<DeletionScope, 'lifts'>

// notes (1 Dec): the map's notes kept and unfiled (default), or deleted too.
export type MapNotesChoice = 'keep' | 'delete'

export async function previewMapDelete(target: MapDeleteTarget, mode: MapDeleteMode = 'delete', notes: MapNotesChoice = 'keep'): Promise<Outcome<MapDeleteScope>> {
  try {
    const { json } = await call<{ ok: boolean; scope?: MapDeleteScope; message?: string }>('/api/nova/knowledge-map/delete', 'POST', { ...target, action: 'preview', mode, notes })
    return json?.ok && json.scope ? { ok: true, value: json.scope, said: [] } : { ok: false, message: json?.message ?? 'That couldn’t be read. Try again.' }
  } catch { return { ok: false, message: OFFLINE } }
}

export async function sendMapDelete(target: MapDeleteTarget, fingerprint: string, mode: MapDeleteMode = 'delete', notes: MapNotesChoice = 'keep'): Promise<Outcome<MapDeleteScope & { trashId: string | null }>> {
  try {
    const { json } = await call<{ ok: boolean; scope?: MapDeleteScope; trashId?: string | null; message?: string; error?: string }>('/api/nova/knowledge-map/delete', 'POST', { ...target, action: 'delete', fingerprint, mode, notes })
    return json?.ok && json.scope ? { ok: true, value: { ...json.scope, trashId: json.trashId ?? null }, said: [] } : { ok: false, message: json?.message ?? 'Nothing was deleted. Try again.', stale: json?.error === 'changed' }
  } catch { return { ok: false, message: `${OFFLINE} Nothing was deleted.` } }
}

// Recently deleted, one item back (POST /api/nova/knowledge-map/trash): the
// Undo after a delete, and the list's Restore. Said as the server answered.
export async function restoreDeleted(trashId: string): Promise<Outcome<{ title: string; renamed: string[]; left: string[] }>> {
  try {
    const { json } = await call<{ ok: boolean; title?: string; renamed?: string[]; left?: string[]; message?: string }>('/api/nova/knowledge-map/trash', 'POST', { restore: trashId })
    if (!json?.ok) return { ok: false, message: json?.message ?? 'Nothing was restored. Try again.' }
    const value = { title: json.title ?? '', renamed: json.renamed ?? [], left: json.left ?? [] }
    return { ok: true, value, said: [restoredSentence(value)] }
  } catch { return { ok: false, message: `${OFFLINE} Nothing was restored.` } }
}

export function restoredSentence(r: { title: string; renamed: string[]; left: string[] }): string {
  const parts = [`Restored “${r.title}”.`]
  if (r.renamed.length) parts.push(`A name was taken since, so it came back as “${r.renamed[0]}”${r.renamed.length > 1 ? ` (and ${r.renamed.length - 1} more renamed)` : ''}.`)
  if (r.left.length) parts.push(`${r.left.length === 1 ? `“${r.left[0]}”` : `${r.left.length} topics`} couldn’t come back: ${r.left.length === 1 ? 'its' : 'their'} subject was deleted since.`)
  return parts.join(' ')
}
