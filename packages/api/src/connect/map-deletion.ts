// ─── Kivo Connect: deleting whole maps, with one approval (1 Dec) ─────────────
// delete_subject and delete_map (tools.ts) become delete_map changes, up to
// MAP_DELETIONS_MAX in one plan, each a subject (with every subject inside
// it) or a workspace's map. The plan is previewed with the whole tree in
// words, approved once on Kivo (where the learner also chooses what happens
// to notes: kept and unfiled, or deleted too), then each map is deleted by
// the Knowledge Map's own cascade (workspaces.ts deleteMap): one Recently
// deleted item per map, restorable for 30 days with everything in it.
// Sessions and Progress history are never deleted. Nothing here writes a table.

import { prisma } from "@repo/db/client";
import { deleteMap, previewMapDeletion, type MapTarget, type NotesChoice } from "../nova/product/workspaces";
import type { DeletionScope } from "../nova/product/builder.types";

export const MAP_DELETIONS_MAX = 10;

export type MapDeletionChange = { op: "delete_map"; subjectId?: string; workspaceId?: string; notes?: "keep" | "delete" | "ask" };

export const targetOf = (c: MapDeletionChange): MapTarget | null =>
  c.subjectId && !c.workspaceId ? { subjectId: c.subjectId } : c.workspaceId && !c.subjectId ? { workspaceId: c.workspaceId } : null;

async function chatOf(profileId: string): Promise<string | null> {
  const p = await prisma.novaAcademicProfile.findUnique({ where: { id: profileId }, select: { user: { select: { platformChatId: true } } } });
  return p?.user?.platformChatId ?? null;
}

// The notes choice in effect: the learner's on the approval page wins, then
// the assistant's, else kept (never deleted by default).
export const notesChoiceOf = (c: MapDeletionChange, chosen?: NotesChoice | null): NotesChoice =>
  chosen ?? (c.notes === "delete" ? "delete" : "keep");

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

// One line a learner recognises: "IMD (imported): 1 subject, 14 topics (3 studied), 6 notes".
export function mapDeletionText(scope: DeletionScope, notes: NotesChoice | "ask"): string {
  const c = scope.counts;
  const name = scope.tree?.[0]?.name ?? scope.title;
  if (!c) return `Delete the map “${name}” and everything in it`;
  const parts = [plural(c.subjects, "subject"), `${plural(c.topics, "topic")}${c.studiedTopics ? ` (${c.studiedTopics} studied)` : ""}`, plural(c.notes, "note")];
  if (c.savedPages) parts.push(plural(c.savedPages, "saved page"));
  const what = notes === "delete" ? "notes deleted too" : notes === "keep" ? "notes kept, moved to Unfiled" : "you choose what happens to the notes";
  const kept = [c.savedPages ? "saved pages stay, unfiled" : null, c.sessions ? `${plural(c.sessions, "study session")} stay in your history` : "study history stays"].filter(Boolean).join("; ");
  return `Delete the map “${name}”: ${parts.join(", ")}; ${what}; ${kept}. Restorable for 30 days.`;
}

export async function previewMapDeletionChange(profileId: string, c: MapDeletionChange): Promise<{ ok: true; scope: DeletionScope } | { ok: false; message: string }> {
  const target = targetOf(c);
  if (!target) return { ok: false, message: "Name one subject (subjectId) or one workspace (workspaceId) to delete." };
  const chat = await chatOf(profileId);
  if (!chat) return { ok: false, message: "This account has no Kivo study space yet." };
  const scope = await previewMapDeletion(chat, profileId, target, "delete", notesChoiceOf(c));
  return scope ? { ok: true, scope } : { ok: false, message: "That subject or workspace isn't one of the learner's (or is gone already)." };
}

export async function applyMapDeletionChange(profileId: string, c: MapDeletionChange, chosen?: NotesChoice | null, now = new Date()): Promise<{ ok: true; scope: DeletionScope; trashId: string | null } | { ok: false; gone?: boolean; message: string }> {
  const target = targetOf(c);
  const chat = await chatOf(profileId);
  if (!target || !chat) return { ok: false, message: "That map can't be deleted." };
  const notes = notesChoiceOf(c, chosen);
  // The scope as it is now (the plan id already holds the structure version).
  const scope = await previewMapDeletion(chat, profileId, target, "delete", notes);
  if (!scope) return { ok: false, gone: true, message: "That map was already gone." };
  const res = await deleteMap(chat, profileId, target, scope.fingerprint, now, "delete", notes);
  return res.ok ? { ok: true, scope: res.scope, trashId: res.trashId ?? null } : { ok: false, message: res.message };
}
