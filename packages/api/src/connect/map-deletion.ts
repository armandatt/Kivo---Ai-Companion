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
import { dayLabel, identifyMaps as identifyMapsIn, type MapIdentity } from "../nova/product/map-identity";

export const MAP_DELETIONS_MAX = 10;

export type MapDeletionChange = { op: "delete_map" | "clear_map"; subjectId?: string; workspaceId?: string; notes?: "keep" | "delete" | "ask" };
type Notes = "keep" | "delete" | "ask";

export const targetOf = (c: MapDeletionChange): MapTarget | null =>
  c.subjectId && !c.workspaceId ? { subjectId: c.subjectId } : c.workspaceId && !c.subjectId ? { workspaceId: c.workspaceId } : null;
const modeOf = (c: MapDeletionChange) => (c.op === "clear_map" ? "clear" as const : "delete" as const);

// The changes that take a whole tree (2 Dec): delete_map, clear_map, and
// remove_subject with cascade: true (that subject and everything inside it).
export function mapOpOf(c: { op: string; subjectId?: string | null; workspaceId?: string; cascade?: boolean; notes?: Notes }): MapDeletionChange | null {
  if (c.op === "delete_map" || c.op === "clear_map") return { op: c.op, subjectId: c.subjectId ?? undefined, workspaceId: c.workspaceId, notes: c.notes };
  if (c.op === "remove_subject" && c.cascade === true && c.subjectId) return { op: "delete_map", subjectId: c.subjectId, notes: c.notes };
  return null;
}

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
export function mapDeletionText(scope: DeletionScope, notes: NotesChoice | "ask", identity?: MapIdentity | null, clear = false): string {
  const c = scope.counts;
  const name = scope.tree?.[0]?.name ?? scope.title;
  const who = identity ? ` — ${identity.source.label} · id ${identity.shortId}` : "";
  if (!c) return `${clear ? "Clear" : "Delete"} the map “${name}”${who} and everything in it`;
  const parts = [plural(c.subjects, "subject"), `${plural(c.topics, "topic")}${c.studiedTopics ? ` (${c.studiedTopics} studied)` : ""}`, plural(c.notes, "note")];
  if (c.savedPages) parts.push(plural(c.savedPages, "saved page"));
  const what = notes === "delete" ? "notes deleted too" : notes === "keep" ? "notes kept, moved to Unfiled" : "you choose what happens to the notes";
  const kept = [c.savedPages ? "saved pages stay, unfiled" : null, c.sessions ? `${plural(c.sessions, "study session")} stay in your history` : "study history stays"].filter(Boolean).join("; ");
  const twin = identity?.sameName.length ? ` You have ${identity.sameName.length === 1 ? "another" : `${identity.sameName.length} others`} named like this (${identity.sameName.map(o => `created ${o.created}, ${plural(o.topics, "topic")}, id ${o.shortId}`).join("; ")}); ${identity.sameName.length === 1 ? "it stays" : "they stay"}.` : "";
  return `${clear ? "Clear (keep the map, empty)" : "Delete"} the map “${name}”${who}: ${parts.join(", ")}; ${what}; ${kept}. Restorable for 30 days.${twin}`;
}

export async function previewMapDeletionChange(profileId: string, c: MapDeletionChange): Promise<{ ok: true; scope: DeletionScope } | { ok: false; message: string }> {
  const target = targetOf(c);
  if (!target) return { ok: false, message: "Name one subject (subjectId) or one workspace (workspaceId) to delete." };
  const chat = await chatOf(profileId);
  if (!chat) return { ok: false, message: "This account has no Kivo study space yet." };
  const scope = await previewMapDeletion(chat, profileId, target, modeOf(c), notesChoiceOf(c));
  return scope ? { ok: true, scope } : { ok: false, message: "That subject or workspace isn't one of the learner's (or is gone already)." };
}

export async function applyMapDeletionChange(profileId: string, c: MapDeletionChange, chosen?: NotesChoice | null, now = new Date()): Promise<{ ok: true; scope: DeletionScope; trashId: string | null; unlinkedBlocks: Array<{ day: string; title: string; removed: boolean }> } | { ok: false; gone?: boolean; message: string }> {
  const target = targetOf(c);
  const chat = await chatOf(profileId);
  if (!target || !chat) return { ok: false, message: "That map can't be deleted." };
  const notes = notesChoiceOf(c, chosen);
  // The scope as it is now (the plan id already holds the structure version).
  const scope = await previewMapDeletion(chat, profileId, target, modeOf(c), notes);
  if (!scope) return { ok: false, gone: true, message: "That map was already gone." };
  const res = await deleteMap(chat, profileId, target, scope.fingerprint, now, modeOf(c), notes);
  return res.ok ? { ok: true, scope: res.scope, trashId: res.trashId ?? null, unlinkedBlocks: res.unlinkedBlocks ?? [] } : { ok: false, message: res.message };
}

// ── Telling maps apart (2 Dec): nova/product/map-identity.ts, plus "built
// via <assistant>" from Kivo Connect's own audit for a subject made by hand.
export type { MapIdentity } from "../nova/product/map-identity";

export async function identifyMaps(profileId: string, subjectIds: string[], opts: { userId?: string | null; timeZone?: string } = {}): Promise<Map<string, MapIdentity>> {
  const tz = opts.timeZone ?? "UTC";
  const out = await identifyMapsIn(profileId, subjectIds, tz);
  if (!opts.userId) return out;
  for (const m of out.values()) {
    if (m.source.kind !== "manual") continue;
    const audit = await prisma.novaConnectAudit.findFirst({ where: { userId: opts.userId, resources: { path: ["items"], array_contains: [{ type: "subject", id: m.subjectId }] } }, select: { grantId: true, createdAt: true } }).catch(() => null);
    if (!audit?.grantId) continue;
    const grant = await prisma.novaConnectGrant.findUnique({ where: { id: audit.grantId }, select: { client: { select: { name: true } } } });
    m.source = { kind: "assistant", label: `built via ${grant?.client.name ?? "an assistant"} ${dayLabel(audit.createdAt, tz)}` };
  }
  return out;
}

// The learner's own zone, for every date and time an assistant or the
// approval page shows them (never UTC said as local).
export async function learnerZone(profileId: string): Promise<string> {
  const p = await prisma.novaAcademicProfile.findUnique({ where: { id: profileId }, select: { timezone: true } });
  const z = p?.timezone ?? null;
  try { if (z) { new Intl.DateTimeFormat("en", { timeZone: z }); return z; } } catch { /* not a zone */ }
  return "UTC";
}

export function timeIn(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short", timeZone, timeZoneName: "short" }).format(new Date(iso));
}
