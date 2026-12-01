// ─── Nova Tutor's conversation on a note, kept (1 Dec) ──────────────────────
// The only reader and writer of NovaTutorConversation. Before this the
// conversation lived in the tab's sessionStorage alone: a new tab or another
// device never had it, and the panel's first render saved the empty list
// before the stored one was loaded, which deleted it (a reload in
// development, where React mounts twice, always lost it).
//
// The page sends the whole conversation (it is the page's record, as it
// always was), with the version it read; a write against an older version
// is refused with what is stored, and the page merges by turn id. The note
// must be the learner's. Bounded: the newest TUTOR_KEEP turns and
// TUTOR_CONVERSATION_BYTES_MAX in all; files never (the page strips them).
// Not evidence: nothing reads it but the Tutor panel.

import { prisma } from "@repo/db/client";
import { ownsNote } from "./notes";

export const TUTOR_KEEP = 40;
export const TUTOR_CONVERSATION_BYTES_MAX = 400_000;

export type ConversationRead = { entries: unknown[]; version: number; updatedAt: string | null };
export type ConversationWrite =
  | { ok: true; version: number }
  | { ok: false; error: "not_found" | "invalid" | "too_large" }
  | { ok: false; error: "conflict"; current: ConversationRead };

export async function loadTutorConversation(profileId: string, noteId: string): Promise<ConversationRead | null> {
  if (!(await ownsNote(profileId, noteId))) return null;
  const row = await prisma.novaTutorConversation.findFirst({ where: { noteId, profileId }, select: { entries: true, version: true, updatedAt: true } });
  return row ? { entries: Array.isArray(row.entries) ? row.entries as unknown[] : [], version: row.version, updatedAt: row.updatedAt.toISOString() } : { entries: [], version: 0, updatedAt: null };
}

// One turn as stored: an object with an id and a role the panel knows.
const ROLES = ["learner", "nova", "error", "stopped"];
const isTurn = (e: unknown) => !!e && typeof e === "object" && typeof (e as { id?: unknown }).id === "string" && ROLES.includes((e as { role?: unknown }).role as string);

export async function saveTutorConversation(profileId: string, noteId: string, raw: unknown): Promise<ConversationWrite> {
  const input = raw as { entries?: unknown; version?: unknown } | null;
  if (!input || !Array.isArray(input.entries) || typeof input.version !== "number" || !Number.isInteger(input.version) || input.version < 0) return { ok: false, error: "invalid" };
  const entries = input.entries.filter(isTurn).slice(-TUTOR_KEEP);
  if (JSON.stringify(entries).length > TUTOR_CONVERSATION_BYTES_MAX) return { ok: false, error: "too_large" };
  if (!(await ownsNote(profileId, noteId))) return { ok: false, error: "not_found" };
  const version = input.version;
  if (version === 0) {
    // The first write makes the row; a second first write is a conflict.
    const made = await prisma.novaTutorConversation.createMany({ data: [{ profileId, noteId, entries: entries as never, version: 1 }], skipDuplicates: true });
    if (made.count === 1) return { ok: true, version: 1 };
  } else {
    const done = await prisma.novaTutorConversation.updateMany({ where: { noteId, profileId, version }, data: { entries: entries as never, version: { increment: 1 } } });
    if (done.count === 1) return { ok: true, version: version + 1 };
  }
  const current = await loadTutorConversation(profileId, noteId);
  return current ? { ok: false, error: "conflict", current } : { ok: false, error: "not_found" };
}
