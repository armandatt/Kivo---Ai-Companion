// ─── Notes ────────────────────────────────────────────────────────────────────
// The learner's own notes: create, read, edit, delete, list, search.
// Owner of NovaNote. Nothing else writes that table.
//
// The boundary this file holds:
//   - A note is learner-owned content. It is not evidence and not memory.
//     Nothing here touches topic mastery, the review schedule, UserFact,
//     UserReality, BehavioralPattern, cognitive state or Learning DNA.
//   - Note text never reaches the Understanding Brain, the Response Brain or
//     consolidation. This file imports no brain, no orchestrator, no
//     consolidation module and no LLM client, and a test keeps it that way.
//   - Every read and write is scoped to the learner's own profile. A note id
//     alone is never enough to reach a note.
// What can change Nova's picture of the learner is a study session started
// from a note, through the ordinary session route.

import { prisma } from "@repo/db/client";
import { learnerKey } from "./learner-key";
import { REVIEW_BLOCK_MINUTES } from "../engines/planning-engine";
import { likeLiteral, normalizeTopicName } from "../engines/topic-mastery-engine";
import {
  NOTE_BODY_MAX, NOTE_PREVIEW_LENGTH, NOTE_TITLE_MAX, NOTE_TOPIC_MAX,
  type NoteDetail, type NoteError, type NoteInput, type NoteLinkRef, type NoteSubjectOption, type NoteSummary, type NovaNotesView,
} from "./notes.types";
import { linkContext, linkedTitles, linkKey } from "./note-links";

// ── Validation (pure) ─────────────────────────────────────────────────────────

export type NoteChanges = { title?: string; body?: string; subjectId?: string | null; topicName?: string | null; baseUpdatedAt?: Date };

type Parsed =
  | { ok: true; changes: NoteChanges }
  | { ok: false; error: NoteError; message: string };

const reject = (error: NoteError, message: string): Parsed => ({ ok: false, error, message });

// Reads an untrusted request body. Only title, body, subjectId and topicName
// are read: anything else in the request, including any id naming a learner
// or profile, is ignored. `creating` requires a title.
export function parseNoteInput(raw: unknown, creating: boolean): Parsed {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return reject("invalid", "That is not a note.");
  const input = raw as Record<string, unknown>;
  const changes: NoteChanges = {};

  if (input.title !== undefined || creating) {
    if (typeof input.title !== "string") return reject("title_required", "Give the note a title.");
    const title = input.title.trim().replace(/\s+/g, " ");
    if (!title) return reject("title_required", "Give the note a title.");
    if (title.length > NOTE_TITLE_MAX) return reject("title_too_long", `Keep the title under ${NOTE_TITLE_MAX} characters.`);
    changes.title = title;
  }

  if (input.body !== undefined || creating) {
    if (input.body !== undefined && typeof input.body !== "string") return reject("invalid", "The note's text must be text.");
    // The body is stored exactly as written. Only line endings are unified.
    const body = (typeof input.body === "string" ? input.body : "").replace(/\r\n?/g, "\n");
    if (body.length > NOTE_BODY_MAX) {
      return reject("body_too_long", `That note is ${body.length.toLocaleString("en-US")} characters, over the ${NOTE_BODY_MAX.toLocaleString("en-US")} a note can hold. Nothing was saved; your text is still here. Move part of it into a second note.`);
    }
    changes.body = body;
  }

  if (input.subjectId !== undefined) {
    if (input.subjectId !== null && typeof input.subjectId !== "string") return reject("invalid", "That is not a subject.");
    changes.subjectId = input.subjectId ? input.subjectId : null;
  }

  if (input.topicName !== undefined) {
    if (input.topicName !== null && typeof input.topicName !== "string") return reject("invalid", "That is not a topic.");
    const topic = typeof input.topicName === "string" ? normalizeTopicName(input.topicName) : "";
    if (topic.length > NOTE_TOPIC_MAX) return reject("topic_too_long", `Keep the topic under ${NOTE_TOPIC_MAX} characters.`);
    changes.topicName = topic || null;
  }

  if (input.baseUpdatedAt !== undefined) {
    const base = typeof input.baseUpdatedAt === "string" ? new Date(input.baseUpdatedAt) : null;
    if (!base || Number.isNaN(base.getTime())) return reject("invalid", "That save could not be matched to the note you opened. Reload the note and try again.");
    changes.baseUpdatedAt = base;
  }

  return { ok: true, changes };
}

export function notePreview(body: string): string {
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length <= NOTE_PREVIEW_LENGTH ? flat : `${flat.slice(0, NOTE_PREVIEW_LENGTH).trimEnd()}…`;
}

// Why "Study this" can or cannot start. A session needs a subject and a
// topic; a note missing either is not given one.
export function studyAvailability(note: { subjectId: string | null; topicName: string | null }): NoteDetail["study"] {
  const blockedBy = !note.subjectId ? "no_subject" : !note.topicName ? "no_topic" : null;
  return { available: blockedBy === null, blockedBy, minutes: REVIEW_BLOCK_MINUTES };
}

// ── Learner ───────────────────────────────────────────────────────────────────

export type NoteLearner =
  | { status: "ready"; profileId: string }
  | { status: "not_connected" }
  | { status: "onboarding_incomplete" };

// The profile every note query is scoped to. The chat id comes from the
// signed-in session, resolved by the route; nothing from the request body or
// query string is ever passed here.
export async function resolveNoteLearner(platformChatId: string): Promise<NoteLearner> {
  const user = await prisma.messengerUser.findUnique({
    where:  learnerKey(platformChatId),
    select: { novaAcademicProfile: { select: { id: true, onboardingComplete: true } } },
  });
  if (!user) return { status: "not_connected" };
  if (!user.novaAcademicProfile?.onboardingComplete) return { status: "onboarding_incomplete" };
  return { status: "ready", profileId: user.novaAcademicProfile.id };
}

// ── Rows → contract ───────────────────────────────────────────────────────────

type NoteRow = {
  id: string; title: string; body: string; subjectId: string | null; topicName: string | null;
  createdAt: Date; updatedAt: Date; subject: { name: string } | null;
};

const NOTE_SELECT = {
  id: true, title: true, body: true, subjectId: true, topicName: true, createdAt: true, updatedAt: true,
  subject: { select: { name: true } },
} as const;

function toSummary(row: NoteRow): NoteSummary {
  return {
    id:          row.id,
    title:       row.title,
    subjectId:   row.subjectId,
    subjectName: row.subject?.name ?? null,
    topicName:   row.topicName,
    preview:     notePreview(row.body),
    createdAt:   row.createdAt.toISOString(),
    updatedAt:   row.updatedAt.toISOString(),
  };
}

function toDetail(row: NoteRow, links: NoteDetail["links"] = { outgoing: [], backlinks: [] }): NoteDetail {
  return { ...toSummary(row), body: row.body, study: studyAvailability(row), links };
}

// How many links and backlinks one note shows.
export const NOTE_LINKS_SHOWN = 50;

// What a note's [[links]] open, and which of the learner's notes link to it.
// Only this learner's notes and topics are looked at. A backlink is a note
// whose body has a link naming this note's title: the database narrows the
// candidates on the text "[[" + title, and the link parser decides.
async function linksOf(profileId: string, note: { id: string; title: string; body: string }): Promise<NoteDetail["links"]> {
  const titles = linkedTitles(note.body).slice(0, NOTE_LINKS_SHOWN);
  const [named, topics, candidates] = await Promise.all([
    titles.length === 0 ? Promise.resolve([]) : prisma.novaNote.findMany({
      where:  { profileId, OR: titles.map(t => ({ title: { equals: t, mode: "insensitive" as const } })) },
      select: { id: true, title: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
    }),
    titles.length === 0 ? Promise.resolve([]) : prisma.novaTopicMastery.findMany({
      where:  { subject: { profileId }, archivedAt: null, OR: titles.map(t => ({ name: { equals: t, mode: "insensitive" as const } })) },
      select: { id: true, name: true },
    }),
    prisma.novaNote.findMany({
      where:   { profileId, id: { not: note.id }, body: { contains: `[[${likeLiteral(note.title).slice(0, 60)}`, mode: "insensitive" } },
      select:  { id: true, title: true, body: true, subject: { select: { name: true } } },
      orderBy: { updatedAt: "desc" },
      take:    NOTE_LINKS_SHOWN * 2,
    }),
  ]);
  // Two notes may share a title: a link opens the most recently updated one.
  const noteByKey  = new Map<string, string>();
  for (const n of named) if (!noteByKey.has(linkKey(n.title))) noteByKey.set(linkKey(n.title), n.id);
  const topicByKey = new Map(topics.map(t => [linkKey(t.name), t.id] as const));
  const outgoing: NoteLinkRef[] = titles.map(t => {
    const noteId = noteByKey.get(linkKey(t)) ?? null;
    return { title: t, noteId, topicId: noteId ? null : topicByKey.get(linkKey(t)) ?? null };
  });
  const backlinks: NoteLinkRef[] = candidates
    .filter(c => linkedTitles(c.body).some(t => linkKey(t) === linkKey(note.title)))
    .slice(0, NOTE_LINKS_SHOWN)
    .map(c => ({ title: c.title, noteId: c.id, topicId: null, context: linkContext(c.body, note.title), subjectName: c.subject?.name ?? null }));
  return { outgoing, backlinks };
}

// ── Reads ─────────────────────────────────────────────────────────────────────

export interface NoteFilters {
  q?:         string | null;   // case-insensitive substring of title or body
  subjectId?: string | null;
  topic?:     string | null;   // a topic name, compared without regard to case
}

export async function listNotes(profileId: string, filters: NoteFilters = {}): Promise<Extract<NovaNotesView, { status: "ready" }>> {
  // Both are matched as literal text: "%" finds notes containing a percent
  // sign, not every note.
  const q     = likeLiteral(filters.q?.trim().slice(0, 200) ?? "");
  const topic = likeLiteral(filters.topic ? normalizeTopicName(filters.topic) : "");

  const [rows, total, subjects, noteTopics, active] = await Promise.all([
    prisma.novaNote.findMany({
      // profileId is always part of the filter: a subject or topic filter
      // narrows the learner's own notes and can never widen past them.
      where: {
        profileId,
        ...(filters.subjectId ? { subjectId: filters.subjectId } : {}),
        ...(topic ? { topicName: { equals: topic, mode: "insensitive" as const } } : {}),
        ...(q ? { OR: [
          { title: { contains: q, mode: "insensitive" as const } },
          { body:  { contains: q, mode: "insensitive" as const } },
        ] } : {}),
      },
      orderBy: { updatedAt: "desc" },
      select:  NOTE_SELECT,
    }),
    prisma.novaNote.count({ where: { profileId } }),
    prisma.novaSubject.findMany({
      where:   { profileId },
      orderBy: { name: "asc" },
      select:  { id: true, name: true, parentId: true, topics: { where: { archivedAt: null }, select: { id: true, name: true, parentId: true } } },
    }),
    prisma.novaNote.findMany({
      where:    { profileId, subjectId: { not: null }, topicName: { not: null } },
      select:   { subjectId: true, topicName: true },
      distinct: ["subjectId", "topicName"],
    }),
    prisma.novaStudySession.findFirst({
      where:  { profileId, status: { in: ["in_progress", "paused"] } },
      select: { topicName: true },
    }),
  ]);

  const options: NoteSubjectOption[] = subjects.map(s => {
    const names = new Map<string, string>();
    // Topics Nova already has, then topics only notes use. Reading the names
    // here creates nothing: a topic typed into a note is not a mastery row.
    for (const t of s.topics) names.set(t.name.toLowerCase(), t.name);
    for (const n of noteTopics) {
      if (n.subjectId === s.id && n.topicName && !names.has(n.topicName.toLowerCase())) names.set(n.topicName.toLowerCase(), n.topicName);
    }
    // Where each topic sits (its parent topic's name), for a picker that shows
    // the whole path; a topic only notes use has none.
    const byId = new Map(s.topics.map(t => [t.id, t.name] as const));
    const topicParents: Record<string, string | null> = {};
    for (const t of s.topics) topicParents[t.name] = t.parentId ? byId.get(t.parentId) ?? null : null;
    return { id: s.id, name: s.name, parentId: s.parentId ?? null, topics: [...names.values()].sort((a, b) => a.localeCompare(b)), topicParents };
  });

  return {
    status: "ready",
    notes:  rows.map(toSummary),
    subjects: options,
    total,
    activeSession: active ? { topicName: active.topicName } : null,
  };
}

// The learner's most recent note holding these exact words (an imported
// paper's key line: product/paper-import.ts), so the same paper is not
// imported twice. Their own notes only.
export async function findNoteContaining(profileId: string, words: string): Promise<{ id: string; title: string } | null> {
  if (!words.trim()) return null;
  return prisma.novaNote.findFirst({ where: { profileId, body: { contains: likeLiteral(words) } }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true } });
}

// Whether a note is the learner's own, for what hangs off a note (its images,
// note-images.ts) without that module reading notes itself.
export async function ownsNote(profileId: string, noteId: string): Promise<boolean> {
  if (typeof noteId !== "string" || !noteId || noteId.length > 40) return false;
  return (await prisma.novaNote.count({ where: { profileId, id: noteId } })) > 0;
}

export async function getNote(profileId: string, noteId: string): Promise<NoteDetail | null> {
  // findFirst with the profile in the filter, not findUnique by id: another
  // learner's note is simply not found.
  const row = await prisma.novaNote.findFirst({ where: { id: noteId, profileId }, select: NOTE_SELECT });
  return row ? toDetail(row, await linksOf(profileId, row)) : null;
}

// ── Writes ────────────────────────────────────────────────────────────────────

type WriteResult =
  | { ok: true; note: NoteDetail }
  | { ok: false; error: NoteError; message: string; current?: NoteDetail };

async function subjectIsLearners(profileId: string, subjectId: string): Promise<boolean> {
  return (await prisma.novaSubject.count({ where: { id: subjectId, profileId } })) === 1;
}

const UNKNOWN_SUBJECT = { ok: false as const, error: "unknown_subject" as const, message: "That subject is not one of yours." };
const NOT_FOUND       = { ok: false as const, error: "not_found" as const, message: "That note doesn't exist." };

export const CREATE_ONCE_MS = 10 * 60_000;

export async function createNote(profileId: string, raw: unknown): Promise<WriteResult> {
  const parsed = parseNoteInput(raw, true);
  if (!parsed.ok) return parsed;
  const { title, body, subjectId, topicName } = parsed.changes;

  if (subjectId && !(await subjectIsLearners(profileId, subjectId))) return UNKNOWN_SUBJECT;

  // A capture or import may be sent again when its answer was lost. With
  // `once`, the same title and text saved by this learner in the last few
  // minutes is that note, returned as it now is, and nothing is created.
  if ((raw as { once?: unknown }).once === true) {
    const since = new Date(Date.now() - CREATE_ONCE_MS);
    const earlier = await prisma.novaNote.findFirst({
      where: { profileId, title: title!, body: body ?? "", createdAt: { gte: since } },
      orderBy: { createdAt: "desc" }, select: NOTE_SELECT,
    });
    if (earlier) return { ok: true, note: toDetail(earlier, await linksOf(profileId, earlier)) };
  }

  const row = await prisma.novaNote.create({
    data:   { profileId, title: title!, body: body ?? "", subjectId: subjectId ?? null, topicName: topicName ?? null },
    select: NOTE_SELECT,
  });
  return { ok: true, note: toDetail(row, await linksOf(profileId, row)) };
}

// One note made inside the caller's transaction (an import records that it
// made it in the same transaction, so a stopped import never makes it twice).
// Checked as createNote checks one; the subject must be the learner's.
export async function createNoteIn(
  tx: Pick<typeof prisma, "novaNote" | "novaSubject">,
  profileId: string,
  raw: { title: string; body: string; subjectId: string | null; topicName: string | null },
): Promise<{ ok: true; id: string } | { ok: false; error: string; message: string }> {
  const parsed = parseNoteInput(raw, true);
  if (!parsed.ok) return parsed;
  const { title, body, subjectId, topicName } = parsed.changes;
  if (subjectId && (await tx.novaSubject.count({ where: { id: subjectId, profileId } })) !== 1) return UNKNOWN_SUBJECT;
  const row = await tx.novaNote.create({ data: { profileId, title: title!, body: body ?? "", subjectId: subjectId ?? null, topicName: topicName ?? null }, select: { id: true } });
  return { ok: true, id: row.id };
}

/** Notes of the learner's, whole, by id (an import reading back what it made). */
export async function notesByIds(profileId: string, ids: string[]): Promise<Array<{ id: string; title: string; body: string; subjectId: string | null; topicName: string | null }>> {
  if (ids.length === 0) return [];
  return prisma.novaNote.findMany({ where: { profileId, id: { in: ids } }, select: { id: true, title: true, body: true, subjectId: true, topicName: true } });
}

/** The learner's notes filed nowhere (a whole-map export says how many it leaves out). */
export async function unfiledNoteCount(profileId: string): Promise<number> {
  return prisma.novaNote.count({ where: { profileId, subjectId: null } });
}

// A workspace's notes (product/workspaces.ts), inside its transaction, with
// the learner's approval of the plan they were in. Each is checked as
// createNote checks one. A note never replaces another: one whose title the
// learner already has (under any subject: [[links]] find notes by title) is
// left out and counted.
export async function createNotesIn(
  tx: Pick<typeof prisma, "novaNote">,
  profileId: string,
  notes: Array<{ title: string; body: string; subjectId: string | null; topicName: string | null }>,
): Promise<{ ok: true; added: number; skipped: string[] } | { ok: false; message: string }> {
  let added = 0;
  const skipped: string[] = [];
  for (const raw of notes) {
    const parsed = parseNoteInput(raw, true);
    if (!parsed.ok) return { ok: false, message: parsed.message };
    const { title, body, subjectId, topicName } = parsed.changes;
    const clash = await tx.novaNote.count({ where: { profileId, title: { equals: title!, mode: "insensitive" } } });
    if (clash > 0) { skipped.push(title!); continue; }
    await tx.novaNote.create({ data: { profileId, title: title!, body: body ?? "", subjectId: subjectId ?? null, topicName: topicName ?? null } });
    added++;
  }
  return { ok: true, added, skipped };
}

export async function updateNote(profileId: string, noteId: string, raw: unknown): Promise<WriteResult> {
  const parsed = parseNoteInput(raw, false);
  if (!parsed.ok) return parsed;
  const changes = parsed.changes;

  if (changes.subjectId && !(await subjectIsLearners(profileId, changes.subjectId))) return UNKNOWN_SUBJECT;

  // Conditional on the note being this learner's and, when the editor said
  // which version it opened, on the note still being that version: a save
  // from a stale tab never silently replaces newer text. Only the four fields
  // a learner may write are ever set: profileId is not among them.
  const updated = await prisma.novaNote.updateMany({
    where: { id: noteId, profileId, ...(changes.baseUpdatedAt ? { updatedAt: changes.baseUpdatedAt } : {}) },
    data: {
      ...(changes.title     !== undefined ? { title:     changes.title } : {}),
      ...(changes.body      !== undefined ? { body:      changes.body } : {}),
      ...(changes.subjectId !== undefined ? { subjectId: changes.subjectId } : {}),
      ...(changes.topicName !== undefined ? { topicName: changes.topicName } : {}),
    },
  });
  if (updated.count !== 1) {
    if (!changes.baseUpdatedAt) return NOT_FOUND;
    const current = await getNote(profileId, noteId);
    return current
      ? { ok: false, error: "conflict", message: "This note was changed somewhere else after you opened it. Nothing was overwritten.", current }
      : NOT_FOUND;
  }

  const note = await getNote(profileId, noteId);
  return note ? { ok: true, note } : NOT_FOUND;
}

// Removes the learner's own notes inside the caller's transaction (Build with
// Nova's approved changes). false: one was already gone, nothing is assumed.
export async function removeNotesIn(tx: Pick<typeof prisma, "novaNote">, profileId: string, noteIds: string[]): Promise<boolean> {
  if (noteIds.length === 0) return true;
  return (await tx.novaNote.deleteMany({ where: { id: { in: noteIds }, profileId } })).count === noteIds.length;
}

// Of the learner's notes filed under these subjects, the ones with these
// titles that nobody has edited since they were made (a workspace's own
// notes, as Nova wrote them): the only notes deleting a workspace removes.
// A note the learner changed, or wrote, is theirs and stays. No body leaves
// this file.
export const UNTOUCHED_MS = 5_000;
export async function untouchedNotesIn(profileId: string, subjectIds: string[], titles: string[]): Promise<Array<{ id: string; title: string }>> {
  if (subjectIds.length === 0 || titles.length === 0) return [];
  const wanted = new Set(titles.map(t => t.trim().toLowerCase()));
  const rows = await prisma.novaNote.findMany({ where: { profileId, subjectId: { in: subjectIds } }, select: { id: true, title: true, createdAt: true, updatedAt: true }, take: 400 });
  return rows.filter(r => wanted.has(r.title.trim().toLowerCase()) && r.updatedAt.getTime() - r.createdAt.getTime() < UNTOUCHED_MS).map(r => ({ id: r.id, title: r.title }));
}


export async function deleteNote(profileId: string, noteId: string): Promise<boolean> {
  const deleted = await prisma.novaNote.deleteMany({ where: { id: noteId, profileId } });
  return deleted.count === 1;
}

// ── For the Knowledge Map ─────────────────────────────────────────────────────
// What a note is filed under and the titles it links to with [[...]], and
// nothing else of what it says: the map draws a note as a point and never
// sees its body. The newest `take`, and how many there are in all.
export async function listNoteLinks(profileId: string, take: number): Promise<{
  notes: Array<{ id: string; title: string; subjectId: string | null; topicName: string | null; updatedAt: Date; linksTo: string[] }>;
  total: number;
}> {
  const [rows, total] = await Promise.all([
    prisma.novaNote.findMany({
      where: { profileId }, orderBy: { updatedAt: "desc" }, take,
      select: { id: true, title: true, subjectId: true, topicName: true, updatedAt: true, body: true },
    }),
    prisma.novaNote.count({ where: { profileId } }),
  ]);
  const notes = rows.map(({ body, ...n }) => ({ ...n, linksTo: linkedTitles(body).slice(0, NOTE_LINKS_SHOWN) }));
  return { notes, total };
}

// Titles of the learner's notes filed under these subjects, newest first:
// how a workspace shows its notes back. No body leaves this file.
// Title, filing and version of several notes in one query (Kivo Connect's
// previews and plan ids: what a change touches, never the text).
export async function noteHeads(profileId: string, noteIds: string[]): Promise<Array<{ id: string; title: string; subjectId: string | null; subjectName: string | null; topicName: string | null; updatedAt: string }>> {
  const ids = [...new Set(noteIds.filter(i => typeof i === "string" && i.length > 0 && i.length <= 40))];
  if (ids.length === 0) return [];
  const rows = await prisma.novaNote.findMany({ where: { profileId, id: { in: ids } }, select: { id: true, title: true, subjectId: true, topicName: true, updatedAt: true, subject: { select: { name: true } } } });
  return rows.map(r => ({ id: r.id, title: r.title, subjectId: r.subjectId, subjectName: r.subject?.name ?? null, topicName: r.topicName, updatedAt: r.updatedAt.toISOString() }));
}

export async function listNoteTitlesIn(profileId: string, subjectIds: string[], take = 40): Promise<Array<{ id: string; title: string; subjectId: string | null; updatedAt: Date }>> {
  if (subjectIds.length === 0) return [];
  return prisma.novaNote.findMany({ where: { profileId, subjectId: { in: subjectIds } }, orderBy: { updatedAt: "desc" }, take, select: { id: true, title: true, subjectId: true, updatedAt: true } });
}

// ── For exporting a map package (portable/export.ts) ──────────────────────────
// Only the notes the learner ticked in the export, only their own, filed under
// the subjects being exported. Read only when they press Export.
export async function notesForExport(profileId: string, noteIds: string[], subjectIds: string[]): Promise<Array<{ id: string; title: string; body: string; subjectId: string | null; topicName: string | null }>> {
  const ids = [...new Set(noteIds.filter(i => typeof i === "string" && i.length > 0 && i.length <= 40))];
  if (ids.length === 0 || subjectIds.length === 0) return [];
  return prisma.novaNote.findMany({
    where:   { profileId, id: { in: ids }, subjectId: { in: subjectIds } },
    orderBy: { createdAt: "asc" },
    select:  { id: true, title: true, body: true, subjectId: true, topicName: true },
  });
}

/** Every note of the learner's filed under these subjects, whole, oldest first (a full map export). */
export async function notesInSubjectsForExport(profileId: string, subjectIds: string[], take: number): Promise<Array<{ id: string; title: string; body: string; subjectId: string | null; topicName: string | null }>> {
  if (subjectIds.length === 0) return [];
  return prisma.novaNote.findMany({
    where:   { profileId, subjectId: { in: subjectIds } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }], take,
    select:  { id: true, title: true, body: true, subjectId: true, topicName: true },
  });
}

// ── For Nova's help on a note (product/note-assist.ts) ────────────────────────
// The note itself and a few of the learner's own notes that belong with it:
// the ones it links to, the ones that link to it, and others filed under the
// same topic or subject. Bounded, and only ever this learner's. This is the
// only way note text leaves this file, and only for an action the learner
// asked for on that note.
export const NOTE_SOURCE_BODY_MAX   = 6_000;
export const RELATED_SOURCE_MAX     = 6;
export const RELATED_SOURCE_BODY_MAX = 1_200;

export interface NoteSources {
  // updatedAt: the version read, so a caller can say which version it used.
  // bodyLength: the whole body's length, when body is cut to bodyMax.
  note:    { id: string; title: string; body: string; subjectId: string | null; subjectName: string | null; topicName: string | null; updatedAt: string; bodyLength: number };
  related: Array<{ id: string; title: string; body: string; why: "links_to" | "linked_from" | "same_topic" | "same_subject" }>;
}

export async function noteSources(profileId: string, noteId: string, options: { bodyMax?: number } = {}): Promise<NoteSources | null> {
  const bodyMax = Math.min(Math.max(options.bodyMax ?? NOTE_SOURCE_BODY_MAX, 1), NOTE_BODY_MAX);
  const row = await prisma.novaNote.findFirst({ where: { id: noteId, profileId }, select: NOTE_SELECT });
  if (!row) return null;
  const links = await linksOf(profileId, row);
  const linked = links.outgoing.filter(l => l.noteId).map(l => ({ id: l.noteId!, why: "links_to" as const }));
  const back   = links.backlinks.map(b => ({ id: b.noteId!, why: "linked_from" as const }));
  const nearby = row.subjectId ? await prisma.novaNote.findMany({
    where:   { profileId, subjectId: row.subjectId, id: { not: row.id } },
    orderBy: { updatedAt: "desc" }, take: RELATED_SOURCE_MAX,
    select:  { id: true, topicName: true },
  }) : [];
  const same = (a: string | null, b: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
  const wanted: Array<{ id: string; why: NoteSources["related"][number]["why"] }> = [];
  for (const c of [...linked, ...back,
    ...nearby.filter(n => same(n.topicName, row.topicName)).map(n => ({ id: n.id, why: "same_topic" as const })),
    ...nearby.map(n => ({ id: n.id, why: "same_subject" as const }))]) {
    if (c.id !== row.id && !wanted.some(w => w.id === c.id)) wanted.push(c);
    if (wanted.length >= RELATED_SOURCE_MAX) break;
  }
  const bodies = wanted.length === 0 ? [] : await prisma.novaNote.findMany({
    where: { profileId, id: { in: wanted.map(w => w.id) } }, select: { id: true, title: true, body: true },
  });
  const byId = new Map(bodies.map(b => [b.id, b]));
  return {
    note: {
      id: row.id, title: row.title, body: row.body.slice(0, bodyMax),
      subjectId: row.subjectId, subjectName: row.subject?.name ?? null, topicName: row.topicName,
      updatedAt: row.updatedAt.toISOString(), bodyLength: row.body.length,
    },
    related: wanted.flatMap(w => {
      const b = byId.get(w.id);
      return b ? [{ id: b.id, title: b.title, body: b.body.slice(0, RELATED_SOURCE_BODY_MAX), why: w.why }] : [];
    }),
  };
}

// ── Choosing a note, and adding to one (product/note-append.ts) ───────────────
export interface NoteChoiceRow { id: string; title: string; subjectId: string | null; topicName: string | null; updatedAt: Date }
const NOTE_CHOICE_COLUMNS = { id: true, title: true, subjectId: true, topicName: true, updatedAt: true } as const;

// By title and where it is filed, newest first. No note's text leaves here.
export async function listNoteRows(
  profileId: string,
  filters: { query: string; subjectIds: string[] | null; topicName: string; skip: number; take: number },
): Promise<{ rows: NoteChoiceRow[]; total: number }> {
  const where = {
    profileId,
    ...(filters.query ? { title: { contains: likeLiteral(filters.query), mode: "insensitive" as const } } : {}),
    ...(filters.subjectIds ? { subjectId: { in: filters.subjectIds } } : {}),
    ...(filters.topicName ? { topicName: { equals: likeLiteral(filters.topicName), mode: "insensitive" as const } } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.novaNote.findMany({ where, orderBy: { updatedAt: "desc" }, skip: filters.skip, take: filters.take, select: NOTE_CHOICE_COLUMNS }),
    prisma.novaNote.count({ where }),
  ]);
  return { rows, total };
}

export const noteRowWithBody = (profileId: string, noteId: string) =>
  prisma.novaNote.findFirst({ where: { id: noteId, profileId }, select: { ...NOTE_CHOICE_COLUMNS, body: true } });

// The learner's own note gets this body, only if it is still the version read:
// false means it changed in between, and nothing was written.
export async function replaceBodyIn(tx: Pick<typeof prisma, "novaNote">, profileId: string, noteId: string, version: Date, body: string): Promise<boolean> {
  return (await tx.novaNote.updateMany({ where: { id: noteId, profileId, updatedAt: version }, data: { body } })).count === 1;
}

export const noteRowIn = (tx: Pick<typeof prisma, "novaNote">, profileId: string, noteId: string) =>
  tx.novaNote.findFirst({ where: { id: noteId, profileId }, select: NOTE_CHOICE_COLUMNS });

// ── Study setup edits (product/setup-edit.ts) ─────────────────────────────────
// When the learner renames, moves or removes a topic, the notes filed under it
// follow, in the caller's transaction. Only the filing changes: a note's title
// and text are the learner's and are never touched here.
export async function refileNotesForTopic(
  tx: Pick<typeof prisma, "novaNote">,
  profileId: string,
  from: { subjectId: string; topicName: string },
  to: { subjectId: string; topicName: string | null },
): Promise<number> {
  const r = await tx.novaNote.updateMany({
    where: { profileId, subjectId: from.subjectId, topicName: { equals: from.topicName, mode: "insensitive" } },
    data:  { subjectId: to.subjectId, topicName: to.topicName },
  });
  return r.count;
}

// Filed under nothing, topic name included, when the subjects they were
// filed under are deleted (workspaces.ts deleteResource). The database's own
// SET NULL clears only the subject, and the topic name left behind kept a
// deleted topic showing on the record, in the extension and on the map
// (12 Nov). The trash snapshot taken before this (knowledge-trash.ts) keeps
// the filing, so a restore puts it back.
export async function unfileNotesIn(tx: Pick<typeof prisma, "novaNote">, profileId: string, subjectIds: string[]): Promise<number> {
  if (subjectIds.length === 0) return 0;
  return (await tx.novaNote.updateMany({ where: { profileId, subjectId: { in: subjectIds } }, data: { subjectId: null, topicName: null } })).count;
}

// Where notes under these subjects are filed now, for the knowledge trash
// (knowledge-trash.ts): what a subject's delete is about to unfile.
export async function noteFilingIn(tx: Pick<typeof prisma, "novaNote">, profileId: string, subjectIds: string[]): Promise<Array<{ id: string; subjectId: string; topicName: string | null }>> {
  if (subjectIds.length === 0) return [];
  const rows = await tx.novaNote.findMany({ where: { profileId, subjectId: { in: subjectIds } }, select: { id: true, subjectId: true, topicName: true } });
  return rows.map(r => ({ id: r.id, subjectId: r.subjectId!, topicName: r.topicName }));
}

// Filed back where they were when their subject comes back: only those still
// filed under nothing, so a choice made since is kept.
export async function refileNotesIn(tx: Pick<typeof prisma, "novaNote">, profileId: string, filings: Array<{ id: string; subjectId: string; topicName: string | null }>, left: "unfiled" | "under_subject" = "unfiled"): Promise<void> {
  // left: where the delete left it. A subject's delete unfiled it; a topic's
  // left it under the subject with no topic (K-02). Only one still there moves.
  for (const f of filings) await tx.novaNote.updateMany({ where: { id: f.id, profileId, ...(left === "unfiled" ? { subjectId: null } : { subjectId: f.subjectId, topicName: null }) }, data: { subjectId: f.subjectId, topicName: f.topicName } });
}

// ── For Kivo Connect (packages/api/src/connect) ──────────────────────────────
// When a note of theirs was made and last changed, and how many images it
// holds (connect/accidental-notes.ts, read only). null: not theirs.
export async function noteStamps(profileId: string, id: string): Promise<{ createdAt: Date; updatedAt: Date; images: number } | null> {
  const row = await prisma.novaNote.findFirst({ where: { id, profileId }, select: { createdAt: true, updatedAt: true, _count: { select: { images: true } } } });
  return row ? { createdAt: row.createdAt, updatedAt: row.updatedAt, images: row._count.images } : null;
}

// The learner's notes matching any of these words in the title or text
// (case-insensitive substring, as listNotes; no ranking here), newest first,
// with the text cut to `bodyMax`. How an assistant searches and compares
// what it is about to save with what is there. Their own notes only.
export const CONNECT_TERMS_MAX = 8;
export async function searchNoteBodies(profileId: string, terms: string[], options: { take?: number; bodyMax?: number; subjectIds?: string[] | null } = {}): Promise<Array<{
  id: string; title: string; body: string; bodyLength: number; subjectId: string | null; subjectName: string | null; topicName: string | null; createdAt: Date; updatedAt: Date;
}>> {
  const words = [...new Set(terms.map(t => t.trim().slice(0, 100)).filter(Boolean))].slice(0, CONNECT_TERMS_MAX).map(likeLiteral);
  const rows = await prisma.novaNote.findMany({
    where: {
      profileId,
      ...(options.subjectIds ? { subjectId: { in: options.subjectIds } } : {}),
      ...(words.length ? { OR: words.flatMap(w => [
        { title: { contains: w, mode: "insensitive" as const } },
        { body:  { contains: w, mode: "insensitive" as const } },
      ]) } : {}),
    },
    orderBy: { updatedAt: "desc" },
    take:    Math.min(Math.max(options.take ?? 20, 1), 100),
    select:  NOTE_SELECT,
  });
  const max = options.bodyMax ?? 4_000;
  return rows.map(r => ({
    id: r.id, title: r.title, body: r.body.slice(0, max), bodyLength: r.body.length,
    subjectId: r.subjectId, subjectName: r.subject?.name ?? null, topicName: r.topicName, createdAt: r.createdAt, updatedAt: r.updatedAt,
  }));
}

// The learner's notes edited since a moment, newest first, without their text:
// what planning reads (day-flow.ts, plan-context.ts; item 12, 28 Nov). Titles
// and filing only; a note's words never reach a brain.
export async function recentNoteActivity(profileId: string, since: Date, take: number): Promise<Array<{ title: string; subjectId: string | null; topicName: string | null; updatedAt: Date }>> {
  return prisma.novaNote.findMany({ where: { profileId, updatedAt: { gte: since } }, orderBy: { updatedAt: "desc" }, take, select: { title: true, subjectId: true, topicName: true, updatedAt: true } });
}

// ── Recently deleted (29 Nov) ────────────────────────────────────────────────
// A note an assistant deletes goes to Recently deleted first (note-trash.ts):
// its row is read and deleted in the caller's transaction, and put back with
// the same id on restore. JSON-safe (dates as ISO strings).
type NoteTx = Pick<typeof prisma, "novaNote" | "novaSubject">;
export interface NoteRowCopy { id: string; subjectId: string | null; topicName: string | null; title: string; body: string; createdAt: string; updatedAt: string }

export async function takeNoteIn(tx: NoteTx, profileId: string, noteId: string): Promise<NoteRowCopy | null> {
  const n = await tx.novaNote.findFirst({ where: { id: noteId, profileId }, select: { id: true, subjectId: true, topicName: true, title: true, body: true, createdAt: true, updatedAt: true } });
  if (!n) return null;
  await tx.novaNote.deleteMany({ where: { id: noteId, profileId } });
  return { ...n, createdAt: n.createdAt.toISOString(), updatedAt: n.updatedAt.toISOString() };
}

// Its subject may have gone since: then it comes back filed under nothing.
// false: a note with that id is back already (restored twice); nothing written.
export async function putNoteBackIn(tx: NoteTx, profileId: string, n: NoteRowCopy): Promise<boolean> {
  if (await tx.novaNote.findFirst({ where: { id: n.id }, select: { id: true } })) return false;
  const subject = n.subjectId ? await tx.novaSubject.findFirst({ where: { id: n.subjectId, profileId }, select: { id: true } }) : null;
  await tx.novaNote.create({ data: { id: n.id, profileId, subjectId: subject?.id ?? null, topicName: subject ? n.topicName : null, title: n.title, body: n.body, createdAt: new Date(n.createdAt) } });
  return true;
}

// How many notes are filed under each subject (2 Dec: telling maps apart,
// map-identity.ts). Counts only; no text.
export async function noteCountsBySubject(profileId: string): Promise<Map<string, number>> {
  const rows = await prisma.novaNote.groupBy({ by: ["subjectId"], where: { profileId, subjectId: { not: null } }, _count: { _all: true } });
  return new Map(rows.map(r => [r.subjectId as string, r._count._all]));
}
