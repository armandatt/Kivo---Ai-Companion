// ─── Kivo Connect: changes an assistant may make, and how they are applied ────
// A closed vocabulary over Kivo's own records. Nothing here writes a table:
//   subjects and topics   → Subject Studio's versioned batch (setup-edit.ts
//                           applyStudyEdits: all or nothing, against the
//                           structure version read)
//   notes                 → notes.ts createNote / updateNote (guarded on the
//                           version read) / deleteNote
// Kivo's map has no free-form relationship types: an item is inside another
// (subject in subject, topic in topic or subject), a note is filed under a
// subject and topic, or a note links to a note or topic by writing [[its
// name]]. Those are the only connections offered here.
//
// Every applied change is read back afterwards (verify) and the report says
// what was created, updated, skipped and failed, item by item.

import { z } from "zod";
import { applyStudyEdits, checkStudyEdits, loadStudyStructure } from "../nova/product/setup-edit";
import type { StudyEdit, StudyStructure } from "../nova/product/setup-edit.types";
import { createNote, getNote, noteHeads, searchNoteBodies, updateNote } from "../nova/product/notes";
import { NOTE_BODY_MAX, NOTE_TITLE_MAX, NOTE_TOPIC_MAX } from "../nova/product/notes.types";
import { linkedTitles, linkKey } from "../nova/product/note-links";
import { appendToBody } from "../nova/product/note-capture";
import { flat } from "./similarity";
import { applyExactEdits, noteVersion, saveNoteVersion } from "../nova/product/note-versions";
import { prisma } from "@repo/db/client";
import { insertAt, sectionEnd } from "./images";
import { deleteNoteToTrash } from "../nova/product/note-trash";
import { trustKindOf, type Trust } from "./trust";
import { MAP_DELETIONS_MAX, applyMapDeletionChange, identifyMaps, learnerZone, mapDeletionText, mapOpOf, previewMapDeletionChange, type MapIdentity } from "./map-deletion";
import type { NotesChoice } from "../nova/product/workspaces";

export const CHANGES_MAX = 60;
// More than this many items changed in one request is a bulk change: preview
// and approval first. Counted in items (a subject, a topic, a note), so a
// tree of forty topics sent as one add_topics is still forty.
// More than 10 items always asks (29 Nov, trust settings: not configurable).
export const ORDINARY_MAX = 10;
export const unitsOf = (c: { op: string; names?: string[]; topics?: string[] }) =>
  c.op === "add_topics" ? (c.names?.length ?? 1) : c.op === "add_subject" ? 1 + (c.topics?.length ?? 0) : 1;

const id = z.string().min(1).max(40);
const name = z.string().trim().min(1).max(120);

export const ChangeSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("add_subject"), name: name.max(80), parentSubjectId: id.optional(), parentSubjectName: name.optional(), topics: z.array(name).max(40).optional() }),
  z.object({ op: z.literal("add_topics"), subjectId: id.optional(), subjectName: name.optional(), names: z.array(name).min(1).max(40), parentTopicId: id.optional(), parentTopicName: name.optional() }),
  z.object({ op: z.literal("describe_topic"), topicId: id, explanation: z.string().trim().min(1).max(2_000) }),
  z.object({ op: z.literal("rename_subject"), subjectId: id, name: name.max(80) }),
  z.object({ op: z.literal("rename_topic"), topicId: id, name }),
  z.object({ op: z.literal("move_subject"), subjectId: id, parentSubjectId: id.nullable().optional(), parentSubjectName: name.optional() }),
  z.object({ op: z.literal("move_topic"), topicId: id, toSubjectId: id.optional(), parentTopicId: id.nullable().optional(), parentTopicName: name.optional() }),
  z.object({ op: z.literal("remove_topic"), topicId: id }),
  // cascade (2 Dec): the subject with everything inside it, as delete_map.
  z.object({ op: z.literal("remove_subject"), subjectId: id, cascade: z.boolean().optional(), notes: z.enum(["keep", "delete", "ask"]).optional() }),
  z.object({ op: z.literal("create_note"), title: z.string().trim().min(1).max(NOTE_TITLE_MAX), body: z.string().max(NOTE_BODY_MAX), subjectId: id.optional(), subjectName: name.optional(), topicName: z.string().trim().max(NOTE_TOPIC_MAX).optional() }),
  z.object({ op: z.literal("append_to_note"), noteId: id, text: z.string().min(1).max(200_000), baseUpdatedAt: z.string().max(40).optional() }),
  // Text (images' Markdown included) put at the end of one section of a note
  // (afterHeading), or at the very end without a dated divider. Additive.
  z.object({ op: z.literal("insert_into_note"), noteId: id, text: z.string().min(1).max(200_000), afterHeading: z.string().trim().min(1).max(200).optional(), baseUpdatedAt: z.string().max(40).optional() }),
  z.object({ op: z.literal("file_note"), noteId: id, subjectId: id.nullable().optional(), subjectName: name.optional(), topicName: z.string().trim().max(NOTE_TOPIC_MAX).nullable().optional(), baseUpdatedAt: z.string().max(40).optional() }),
  z.object({ op: z.literal("link_notes"), fromNoteId: id, toNoteTitle: z.string().trim().min(1).max(NOTE_TITLE_MAX).optional(), toTopicName: name.optional() }),
  z.object({ op: z.literal("rename_note"), noteId: id, title: z.string().trim().min(1).max(NOTE_TITLE_MAX), baseUpdatedAt: z.string().max(40).optional() }),
  // Bug batch 28 Nov, item 6. The whole text replaced (always reviewed here;
  // update_note applies it at once only for a short note, read server-side),
  // exact passages replaced (each found exactly once, all or nothing), and a
  // version put back. Each saves the text it replaces as a version first.
  z.object({ op: z.literal("replace_note_body"), noteId: id, body: z.string().max(NOTE_BODY_MAX), baseUpdatedAt: z.string().max(40) }),
  z.object({ op: z.literal("edit_note_text"), noteId: id, edits: z.array(z.object({ find: z.string().min(1).max(20_000), replace: z.string().max(200_000) })).min(1).max(20), baseUpdatedAt: z.string().max(40) }),
  z.object({ op: z.literal("restore_note_version"), noteId: id, versionId: id.optional() }),
  z.object({ op: z.literal("delete_note"), noteId: id }),
  // A whole map (1 Dec): one subject with everything inside it, or a
  // workspace's map; always approved on Kivo, where the learner chooses what
  // happens to its notes (notes: "ask"). map-deletion.ts.
  z.object({ op: z.literal("delete_map"), subjectId: id.optional(), workspaceId: id.optional(), notes: z.enum(["keep", "delete", "ask"]).optional() }),
  // Everything inside a map goes; the map itself stays, empty (the web's Clear map).
  z.object({ op: z.literal("clear_map"), subjectId: id.optional(), workspaceId: id.optional(), notes: z.enum(["keep", "delete", "ask"]).optional() }),
]);
export type Change = z.infer<typeof ChangeSchema>;

// A note at least this long is not replaced whole without the learner's
// approval (update_note's replaceBody; bug batch 28 Nov, item 6).
export const REPLACE_REVIEW_CHARS = 2_000;
// Nor, whatever its length, is a replace that removes more than this share of
// the note's existing words (owner decision 28 Nov, PR #113 B.2).
export const REPLACE_REVIEW_REMOVED = 0.5;

// The share of the old text's words (case-insensitive, as a multiset) that
// the new text no longer has. 0 for an empty note. Pure.
export function removedShare(before: string, after: string): number {
  const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const old = words(before);
  if (!old.length) return 0;
  const left = new Map<string, number>();
  for (const w of words(after)) left.set(w, (left.get(w) ?? 0) + 1);
  let kept = 0;
  for (const w of old) { const n = left.get(w) ?? 0; if (n > 0) { kept++; left.set(w, n - 1); } }
  return 1 - kept / old.length;
}

// Whether a whole-text replace of `before` by `after` waits for the learner.
export const replaceNeedsReview = (before: string, after: string) =>
  before.length >= REPLACE_REVIEW_CHARS || removedShare(before, after) > REPLACE_REVIEW_REMOVED;

export const DESTRUCTIVE = new Set<Change["op"]>(["remove_topic", "remove_subject", "delete_note", "delete_map", "clear_map"]);
export const RESTRUCTURE = new Set<Change["op"]>(["rename_subject", "rename_topic", "rename_note", "move_subject", "move_topic", "file_note"]);
const STRUCTURE = new Set<Change["op"]>(["add_subject", "add_topics", "describe_topic", "rename_subject", "rename_topic", "move_subject", "move_topic", "remove_topic", "remove_subject"]);

// Server-side rule for when a human must approve first (Class 3). With the
// learner's trust settings (trust.ts), a kind of change they allow always
// runs without asking; deleting a subject or a topic, and more than
// ORDINARY_MAX items at once, always ask.
export function approvalNeeded(changes: Change[], trust?: Trust): { needed: boolean; why: string[] } {
  const why: string[] = [];
  const asks = (c: Change) => { const k = trustKindOf(c.op); return !k || !trust || !trust[k]; };
  if (changes.some(c => DESTRUCTIVE.has(c.op) && asks(c))) why.push("it deletes something");
  if (changes.some(c => RESTRUCTURE.has(c.op) && asks(c))) why.push("it moves, renames or refiles existing items");
  if (changes.some(c => c.op === "replace_note_body" && asks(c))) why.push("it replaces the whole text of a note");
  const units = changes.reduce((n, c) => n + unitsOf(c), 0);
  if (units > ORDINARY_MAX) why.push(`it changes ${units} items at once (more than ${ORDINARY_MAX})`);
  return { needed: why.length > 0, why };
}

// ── Reading the learner's structure ──────────────────────────────────────────

const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export function subjectByName(st: StudyStructure, n: string) { return st.subjects.find(s => key(s.name) === key(n)) ?? null; }
export function subjectById(st: StudyStructure, sid: string) { return st.subjects.find(s => s.id === sid) ?? null; }
export function topicById(st: StudyStructure, tid: string) {
  for (const s of st.subjects) { const t = s.topics.find(x => x.id === tid); if (t) return { subject: s, topic: t }; }
  return null;
}

// ── Outcome ──────────────────────────────────────────────────────────────────

export type ItemStatus = "created" | "updated" | "deleted" | "skipped" | "failed" | "planned";
// How a change is undone on Kivo (connect/activity.ts): the note's earlier
// version, its copy in Recently deleted, or the title or filing it had.
export type Undo =
  | { kind: "version"; noteId: string; versionId: string }
  | { kind: "trash"; trashId: string }
  | { kind: "rename_note"; noteId: string; title: string }
  | { kind: "file_note"; noteId: string; subjectId: string | null; topicName: string | null };
export interface ItemResult { index: number; op: Change["op"]; status: ItemStatus; message: string; resource?: { type: "subject" | "topic" | "note"; id: string; title: string }; undo?: Undo }

export interface ChangeReport {
  status: "completed" | "completed_with_warnings" | "failed" | "conflict" | "preview";
  items: ItemResult[];
  counts: { created: number; updated: number; deleted: number; skipped: number; failed: number };
  verification: { ran: boolean; passed: boolean; checks: Array<{ what: string; ok: boolean }> };
  structureVersion: string;
}

function countOf(items: ItemResult[]) {
  const c = { created: 0, updated: 0, deleted: 0, skipped: 0, failed: 0 };
  for (const i of items) if (i.status !== "planned") c[i.status]++;
  return c;
}

// ── Planning structure edits ─────────────────────────────────────────────────

interface StructurePlan {
  first:   Array<{ index: number; edit: StudyEdit }>;
  // add_topics into a subject this plan creates: played after the first batch.
  second:  Array<{ index: number; subjectName: string; names: string[]; parentTopicName?: string }>;
  skipped: ItemResult[];
  refused: ItemResult[];
}

function planStructure(st: StudyStructure, changes: Change[]): StructurePlan {
  const plan: StructurePlan = { first: [], second: [], skipped: [], refused: [] };
  const newSubjects = new Set<string>();
  changes.forEach((c, index) => {
    const refuse = (message: string) => plan.refused.push({ index, op: c.op, status: "failed", message });
    switch (c.op) {
      case "add_subject": {
        const there = subjectByName(st, c.name);
        if (there || newSubjects.has(key(c.name))) { plan.skipped.push({ index, op: c.op, status: "skipped", message: `"${c.name}" already exists; nothing added.`, ...(there ? { resource: { type: "subject" as const, id: there.id, title: there.name } } : {}) }); return; }
        if (c.parentSubjectId && !subjectById(st, c.parentSubjectId)) return refuse("parentSubjectId is not one of the learner's subjects.");
        newSubjects.add(key(c.name));
        plan.first.push({ index, edit: { op: "add_subject", name: c.name, topics: c.topics ?? [], ...(c.parentSubjectName ? { parentName: c.parentSubjectName } : { parentId: c.parentSubjectId ?? null }) } });
        return;
      }
      case "add_topics": {
        const subject = c.subjectId ? subjectById(st, c.subjectId) : c.subjectName ? subjectByName(st, c.subjectName) : null;
        if (!subject) {
          if (c.subjectName && newSubjects.has(key(c.subjectName))) { plan.second.push({ index, subjectName: c.subjectName, names: c.names, parentTopicName: c.parentTopicName }); return; }
          return refuse("That subject is not one of the learner's (name it by subjectId or exact subjectName, or add it first in the same request).");
        }
        const have = new Set(subject.topics.filter(t => !t.archived).map(t => key(t.name)));
        const fresh = [...new Map(c.names.filter(n => !have.has(key(n))).map(n => [key(n), n])).values()];
        if (fresh.length === 0) { plan.skipped.push({ index, op: c.op, status: "skipped", message: `Every topic named is already in ${subject.name}.` }); return; }
        let parent: { parentId?: string | null; parentName?: string } = {};
        if (c.parentTopicId) {
          if (!subject.topics.some(t => t.id === c.parentTopicId)) return refuse("parentTopicId is not a topic of that subject.");
          parent = { parentId: c.parentTopicId };
        } else if (c.parentTopicName) {
          const p = subject.topics.find(t => key(t.name) === key(c.parentTopicName!));
          parent = p ? { parentId: p.id } : { parentName: c.parentTopicName };
        }
        plan.first.push({ index, edit: { op: "add_topics", subjectId: subject.id, names: fresh, ...parent } });
        return;
      }
      case "describe_topic":  if (!topicById(st, c.topicId)) return refuse("That topic is not one of the learner's."); plan.first.push({ index, edit: { op: "update_topic", topicId: c.topicId, details: { explanation: c.explanation } } }); return;
      case "rename_subject":  plan.first.push({ index, edit: { op: "rename_subject", subjectId: c.subjectId, name: c.name } }); return;
      case "rename_topic":    plan.first.push({ index, edit: { op: "rename_topic", topicId: c.topicId, name: c.name } }); return;
      case "move_subject":    plan.first.push({ index, edit: { op: "move_subject", subjectId: c.subjectId, parentId: c.parentSubjectId ?? null, ...(c.parentSubjectName ? { parentName: c.parentSubjectName } : {}) } }); return;
      case "move_topic": {
        const parentName = c.parentTopicName;
        plan.first.push({ index, edit: { op: "move_topic", topicId: c.topicId, ...(c.toSubjectId ? { toSubjectId: c.toSubjectId } : {}), ...(parentName ? { parentName } : { parentId: c.parentTopicId ?? null }) } });
        return;
      }
      case "remove_topic":    plan.first.push({ index, edit: { op: "remove_topic", topicId: c.topicId } }); return;
      case "remove_subject":  if (c.cascade) return; plan.first.push({ index, edit: { op: "remove_subject", subjectId: c.subjectId } }); return;
      default: return;
    }
  });
  // Checked and played in order against the structure as it becomes (1 Dec,
  // checkStudyEdits simulates each edit on the one before). Removals go
  // last, a topic before the topic it sits in and a subject before the one
  // it sits in, so "every topic, then the subject" is one valid plan in any order.
  const depthOf = (e: StudyEdit): number => {
    if (e.op === "remove_topic") { let d = 0; const hit = topicById(st, e.topicId); for (let at = hit?.topic.parentId ?? null; at && d < 12; d++) at = hit!.subject.topics.find(t => t.id === at)?.parentId ?? null; return 100 - d; }
    if (e.op === "remove_subject") { let d = 0; for (let at = subjectById(st, e.subjectId)?.parentId ?? null; at && d < 12; d++) at = subjectById(st, at)?.parentId ?? null; return 200 - d; }
    return 0;
  };
  plan.first = plan.first.map((p, i) => ({ p, i })).sort((a, b) => depthOf(a.p.edit) - depthOf(b.p.edit) || a.i - b.i).map(x => x.p);
  return plan;
}

// ── Note changes (checked against the notes as they are) ─────────────────────

// A note a change touches: its version (part of a plan's id) and what a
// person needs to recognise it (title, where it is filed). Never its text.
export type NoteVersion = { id: string; updatedAt: string; title?: string; subjectName?: string | null; topicName?: string | null };

// One query for every note the changes touch (was one full note read each).
async function noteVersions(profileId: string, changes: Change[]): Promise<{ versions: NoteVersion[]; missing: Set<string> }> {
  const ids = [...new Set(changes.flatMap(c => "noteId" in c ? [c.noteId] : c.op === "link_notes" ? [c.fromNoteId] : []))];
  const heads = await noteHeads(profileId, ids);
  const found = new Set(heads.map(h => h.id));
  return {
    versions: heads.map(h => ({ id: h.id, updatedAt: h.updatedAt, title: h.title, subjectName: h.subjectName, topicName: h.topicName })),
    missing: new Set(ids.filter(i => !found.has(i))),
  };
}

// What identifies the state a plan was made against: the structure version
// and the version of every note it touches. Part of a plan's id (plans.ts).
export async function stateOf(profileId: string, changes: Change[]): Promise<{ structure: StudyStructure; notes: NoteVersion[]; missing: Set<string> }> {
  const [structure, nv] = await Promise.all([loadStudyStructure(profileId), noteVersions(profileId, changes)]);
  return { structure, notes: nv.versions, missing: nv.missing };
}

// ── What a person approves (K-01) ───────────────────────────────────────────
// Every change in words a learner recognises: the item's name, what kind it
// is, where it is now and where it goes, never an internal id. An item that
// cannot be found is said so ("a note that no longer exists").

export interface ApprovalItem {
  action: "add" | "describe" | "rename" | "move" | "delete" | "create" | "append" | "file" | "link" | "replace" | "edit" | "restore";
  kind: "subject" | "topic" | "note";
  name: string;              // the item as it is called now (or will be, when added)
  where: string | null;      // where it is now ("Physics › Mechanics")
  to: string | null;         // a new name, or where it goes
  detail: string | null;     // what else: topics added, characters added
  destructive: boolean;
  text: string;              // the whole line, plain language
  // A whole map (delete_map): the tree, its numbers, and that the learner
  // chooses on the approval page what happens to its notes.
  tree?: Array<{ name: string; depth: number; topics: number; notes: number }>;
  counts?: { subjects: number; topics: number; studiedTopics: number; notes: number; savedPages: number; sessions: number; tasks: number };
  choice?: "notes";
  // Which one it is, when names are alike (2 Dec): id, date, source, same-named others.
  identity?: MapIdentity;
}

const quote = (s: string) => `“${s}”`;

export function subjectPath(st: StudyStructure, sid: string | null | undefined): string | null {
  if (!sid) return null;
  const names: string[] = [];
  let s = subjectById(st, sid);
  for (let guard = 0; s && guard < 12; guard++) { names.unshift(s.name); s = s.parentId ? subjectById(st, s.parentId) : null; }
  return names.length ? names.join(" › ") : null;
}

export function topicPath(st: StudyStructure, tid: string | null | undefined, includeSelf = false): string | null {
  const found = tid ? topicById(st, tid) : null;
  if (!found) return null;
  const chain: string[] = includeSelf ? [found.topic.name] : [];
  let parent = found.topic.parentId ? found.subject.topics.find(t => t.id === found.topic.parentId) : undefined;
  for (let guard = 0; parent && guard < 12; guard++) { chain.unshift(parent.name); parent = parent.parentId ? found.subject.topics.find(t => t.id === parent!.parentId) : undefined; }
  return [subjectPath(st, found.subject.id) ?? found.subject.name, ...chain].join(" › ");
}

const filing = (subject: string | null | undefined, topic: string | null | undefined) =>
  subject ? `${subject}${topic ? ` › ${topic}` : ""}` : topic ? topic : "not filed anywhere";

export function approvalItem(c: Change, st: StudyStructure, notes: NoteVersion[] = []): ApprovalItem {
  const sub = (sid?: string | null, sname?: string) => (sid ? subjectPath(st, sid) ?? "a subject that no longer exists" : sname ?? null);
  const topName = (tid: string) => topicById(st, tid)?.topic.name ?? "a topic that no longer exists";
  const note = (nid: string) => notes.find(n => n.id === nid);
  const noteName = (nid: string) => note(nid)?.title ?? "a note that no longer exists";
  const noteWhere = (nid: string) => { const n = note(nid); return n ? filing(n.subjectName, n.topicName) : null; };
  const item = (a: Omit<ApprovalItem, "text" | "destructive" | "where" | "to" | "detail"> & Partial<ApprovalItem>, text: string): ApprovalItem =>
    ({ where: null, to: null, detail: null, destructive: false, ...a, text });
  switch (c.op) {
    case "add_subject": {
      const parent = sub(c.parentSubjectId, c.parentSubjectName);
      const detail = c.topics?.length ? `with ${c.topics.length} topic${c.topics.length === 1 ? "" : "s"}: ${c.topics.join(", ")}` : null;
      return item({ action: "add", kind: "subject", name: c.name, to: parent, detail }, `Add subject ${quote(c.name)}${parent ? ` inside ${parent}` : " at the top level"}${detail ? `, ${detail}` : ""}`);
    }
    case "add_topics": {
      const where = sub(c.subjectId, c.subjectName) ?? "the subject";
      const under = c.parentTopicId ? topicPath(st, c.parentTopicId, true) : c.parentTopicName ? `${where} › ${c.parentTopicName}` : where;
      return item({ action: "add", kind: "topic", name: c.names.join(", "), to: under, detail: `${c.names.length} topic${c.names.length === 1 ? "" : "s"}` }, `Add ${c.names.length} topic${c.names.length === 1 ? "" : "s"} to ${under}: ${c.names.join(", ")}`);
    }
    case "describe_topic": return item({ action: "describe", kind: "topic", name: topName(c.topicId), where: topicPath(st, c.topicId) }, `Set the explanation of topic ${quote(topName(c.topicId))}${topicPath(st, c.topicId) ? ` in ${topicPath(st, c.topicId)}` : ""}`);
    case "rename_subject": {
      const old = subjectById(st, c.subjectId)?.name ?? "a subject that no longer exists";
      const parent = subjectById(st, c.subjectId)?.parentId ? subjectPath(st, subjectById(st, c.subjectId)!.parentId) : null;
      return item({ action: "rename", kind: "subject", name: old, where: parent, to: c.name }, `Rename subject ${quote(old)} to ${quote(c.name)}${parent ? ` (inside ${parent})` : ""}`);
    }
    case "rename_topic": return item({ action: "rename", kind: "topic", name: topName(c.topicId), where: topicPath(st, c.topicId), to: c.name }, `Rename topic ${quote(topName(c.topicId))} to ${quote(c.name)}${topicPath(st, c.topicId) ? ` (in ${topicPath(st, c.topicId)})` : ""}`);
    case "rename_note": return item({ action: "rename", kind: "note", name: noteName(c.noteId), where: noteWhere(c.noteId), to: c.title }, `Rename note ${quote(noteName(c.noteId))} to ${quote(c.title)}${noteWhere(c.noteId) ? ` (filed under ${noteWhere(c.noteId)})` : ""}`);
    case "move_subject": {
      const s = subjectById(st, c.subjectId);
      const from = s?.parentId ? subjectPath(st, s.parentId) : "the top level";
      const to = c.parentSubjectId || c.parentSubjectName ? sub(c.parentSubjectId, c.parentSubjectName) : "the top level";
      const name = s?.name ?? "a subject that no longer exists";
      return item({ action: "move", kind: "subject", name, where: from, to }, `Move subject ${quote(name)} from ${from} to ${to === "the top level" ? to : `inside ${to}`}`);
    }
    case "move_topic": {
      const found = topicById(st, c.topicId);
      const from = topicPath(st, c.topicId);
      const destSubject = c.toSubjectId ? subjectPath(st, c.toSubjectId) ?? "a subject that no longer exists" : found ? subjectPath(st, found.subject.id) ?? found.subject.name : null;
      const to = c.parentTopicId ? topicPath(st, c.parentTopicId, true) : c.parentTopicName ? `${destSubject} › ${c.parentTopicName}` : destSubject;
      return item({ action: "move", kind: "topic", name: topName(c.topicId), where: from, to }, `Move topic ${quote(topName(c.topicId))} from ${from ?? "where it is"} to ${to ?? "the top of its subject"}`);
    }
    case "remove_topic": return item({ action: "delete", kind: "topic", name: topName(c.topicId), where: topicPath(st, c.topicId), destructive: true }, `Delete topic ${quote(topName(c.topicId))}${topicPath(st, c.topicId) ? ` from ${topicPath(st, c.topicId)}` : ""}`);
    case "remove_subject": {
      if (c.cascade) return approvalItem({ op: "delete_map", subjectId: c.subjectId, notes: c.notes }, st, notes);
      const s = subjectById(st, c.subjectId);
      const name = s?.name ?? "a subject that no longer exists";
      const parent = s?.parentId ? subjectPath(st, s.parentId) : null;
      const detail = s ? `${s.topics.length} topic${s.topics.length === 1 ? "" : "s"} in it` : null;
      return item({ action: "delete", kind: "subject", name, where: parent, detail, destructive: true }, `Delete subject ${quote(name)}${parent ? ` from ${parent}` : ""}${detail ? ` (${detail})` : ""}`);
    }
    case "create_note": {
      const where = c.subjectId || c.subjectName ? filing(sub(c.subjectId, c.subjectName), c.topicName) : null;
      return item({ action: "create", kind: "note", name: c.title, to: where }, `Create note ${quote(c.title)}${where ? ` in ${where}` : ""}`);
    }
    case "append_to_note": {
      const detail = `${c.text.length.toLocaleString("en-US")} characters at the end`;
      return item({ action: "append", kind: "note", name: noteName(c.noteId), where: noteWhere(c.noteId), detail }, `Add ${detail} of note ${quote(noteName(c.noteId))}`);
    }
    case "replace_note_body": {
      const detail = `whole text replaced with ${c.body.length.toLocaleString("en-US")} characters (the current text is kept as a version)`;
      return item({ action: "replace", kind: "note", name: noteName(c.noteId), where: noteWhere(c.noteId), detail }, `Replace the text of note ${quote(noteName(c.noteId))}: ${detail}`);
    }
    case "edit_note_text": {
      const detail = `${c.edits.length} passage${c.edits.length === 1 ? "" : "s"} replaced`;
      return item({ action: "edit", kind: "note", name: noteName(c.noteId), where: noteWhere(c.noteId), detail }, `Edit note ${quote(noteName(c.noteId))}: ${detail}`);
    }
    case "restore_note_version": return item({ action: "restore", kind: "note", name: noteName(c.noteId), where: noteWhere(c.noteId), detail: "its previous text" }, `Put back the previous text of note ${quote(noteName(c.noteId))}`);
    case "insert_into_note": {
      const detail = c.afterHeading ? `at the end of the section ${quote(c.afterHeading)}` : "at the end";
      return item({ action: "append", kind: "note", name: noteName(c.noteId), where: noteWhere(c.noteId), detail }, `Add to note ${quote(noteName(c.noteId))} ${detail}`);
    }
    case "file_note": {
      const to = c.subjectId === null ? "not filed anywhere" : filing(sub(c.subjectId, c.subjectName) ?? note(c.noteId)?.subjectName ?? null, c.topicName === undefined ? note(c.noteId)?.topicName : c.topicName);
      return item({ action: "file", kind: "note", name: noteName(c.noteId), where: noteWhere(c.noteId), to }, `Move note ${quote(noteName(c.noteId))} from ${noteWhere(c.noteId) ?? "where it is"} to ${to}`);
    }
    case "link_notes": {
      const target = c.toNoteTitle ?? c.toTopicName ?? "";
      return item({ action: "link", kind: "note", name: noteName(c.fromNoteId), where: noteWhere(c.fromNoteId), to: target }, `Link note ${quote(noteName(c.fromNoteId))} to the ${c.toNoteTitle ? "note" : "topic"} ${quote(target)}`);
    }
    case "delete_map":
    case "clear_map": {
      const s = c.subjectId ? subjectById(st, c.subjectId) : null;
      const name = s?.name ?? (c.workspaceId ? "a workspace's map" : "a subject that no longer exists");
      return item({ action: "delete", kind: "subject", name, where: s?.parentId ? subjectPath(st, s.parentId) : null, destructive: true, choice: "notes" }, `${c.op === "clear_map" ? "Clear" : "Delete"} the map ${quote(name)} and everything in it`);
    }
    case "delete_note": return item({ action: "delete", kind: "note", name: noteName(c.noteId), where: noteWhere(c.noteId), destructive: true }, `Delete note ${quote(noteName(c.noteId))}${noteWhere(c.noteId) ? ` (filed under ${noteWhere(c.noteId)})` : ""}`);
  }
}

export const describe = (c: Change, st: StudyStructure, notes: NoteVersion[] = []): string => approvalItem(c, st, notes).text;

// ── Preview: everything checked, nothing written ─────────────────────────────

export async function previewChanges(profileId: string, changes: Change[], opts: { userId?: string | null } = {}): Promise<{ report: ChangeReport; summary: string[]; items: ApprovalItem[]; state: Awaited<ReturnType<typeof stateOf>> }> {
  const state = await stateOf(profileId, changes);
  const st = state.structure;
  const plan = planStructure(st, changes);
  const items: ItemResult[] = [...plan.skipped, ...plan.refused];
  const { issues } = checkStudyEdits(st, plan.first.map(p => p.edit));
  for (const issue of issues) {
    const at = plan.first[issue.index];
    if (at) items.push({ index: at.index, op: changes[at.index]!.op, status: "failed", message: changes[at.index]!.op === "remove_subject" && /still has topics|has dates/.test(issue.message) ? `${issue.message} Or send remove_subject with cascade: true to delete it with everything inside it in one approval.` : issue.message });
  }
  for (const p of plan.first) if (!items.some(i => i.index === p.index)) items.push({ index: p.index, op: changes[p.index]!.op, status: "planned", message: describe(changes[p.index]!, st, state.notes) });
  for (const p of plan.second) items.push({ index: p.index, op: "add_topics", status: "planned", message: describe(changes[p.index]!, st) });
  changes.forEach((c, index) => {
    if (STRUCTURE.has(c.op) || mapOpOf(c)) return;
    const nid = "noteId" in c ? c.noteId : c.op === "link_notes" ? c.fromNoteId : null;
    if (nid && state.missing.has(nid)) { items.push({ index, op: c.op, status: "failed", message: `Note ${nid} is not one of the learner's notes.` }); return; }
    items.push({ index, op: c.op, status: "planned", message: describe(c, st, state.notes) });
  });
  // A whole map: its tree in words, and which one it is, worked out now (map-deletion.ts).
  const approval = changes.map(c => approvalItem(c, st, state.notes));
  const maps = changes.map(c => mapOpOf(c));
  const many = maps.filter(Boolean).length > MAP_DELETIONS_MAX;
  const zone = maps.some(Boolean) ? await learnerZone(profileId) : "UTC";
  const ids = await identifyMaps(profileId, maps.flatMap(m => (m?.subjectId ? [m.subjectId] : [])), { userId: opts.userId, timeZone: zone });
  for (const [index, m] of maps.entries()) {
    if (!m) continue;
    const c = changes[index]!;
    const put = (r: ItemResult) => { const at = items.findIndex(i => i.index === index); if (at === -1) items.push(r); else items[at] = r; };
    if (many) { put({ index, op: c.op, status: "failed", message: `At most ${MAP_DELETIONS_MAX} subjects or maps can be deleted in one plan; this one has ${maps.filter(Boolean).length}. Send them in two plans.` }); continue; }
    const p = await previewMapDeletionChange(profileId, m);
    if (!p.ok) { put({ index, op: c.op, status: "failed", message: p.message }); continue; }
    const identity = m.subjectId ? ids.get(m.subjectId) : undefined;
    const text = mapDeletionText(p.scope, m.notes ?? "ask", identity, m.op === "clear_map");
    put({ index, op: c.op, status: "planned", message: text });
    approval[index] = { ...approval[index]!, name: p.scope.tree?.[0]?.name ?? approval[index]!.name, text, tree: p.scope.tree, counts: p.scope.counts, ...(identity ? { identity } : {}) };
  }
  items.sort((a, b) => a.index - b.index);
  const failed = items.filter(i => i.status === "failed").length;
  return {
    report: { status: failed ? "failed" : "preview", items, counts: countOf(items), verification: { ran: false, passed: false, checks: [] }, structureVersion: st.version },
    summary: approval.map(a => a.text),
    items: approval,
    state,
  };
}

// ── Apply ────────────────────────────────────────────────────────────────────

const today = () => new Date().toISOString().slice(0, 10);

function withRelatedLink(body: string, target: string): string {
  const line = `- [[${target}]]`;
  const m = /^## Related\s*$/m.exec(body);
  if (!m) return `${body.trimEnd()}\n\n## Related\n\n${line}\n`;
  // After the list that follows the heading.
  const after = body.slice(m.index + m[0].length);
  const listEnd = /^(?:\s*\n)*((?:[-*] .*\n?)*)/.exec(after);
  const at = m.index + m[0].length + (listEnd ? listEnd[0].length : 0);
  const head = body.slice(0, at).replace(/\n*$/, "\n");
  return `${head}${line}\n${body.slice(at)}`;
}

// notes: the learner's choice on the approval page for delete_map.
export async function applyChanges(profileId: string, changes: Change[], options: { expectVersion?: string; notes?: NotesChoice | null } = {}): Promise<ChangeReport> {
  const items: ItemResult[] = [];
  let st = await loadStudyStructure(profileId);
  if (options.expectVersion && options.expectVersion !== st.version) {
    return { status: "conflict", items: [], counts: countOf([]), verification: { ran: false, passed: false, checks: [] }, structureVersion: st.version };
  }

  // 1. Subjects and topics: one batch, all or nothing.
  const plan = planStructure(st, changes);
  items.push(...plan.skipped, ...plan.refused);
  let firstFailed = false;
  if (plan.first.length) {
    const res = await applyStudyEdits(profileId, { version: st.version, edits: plan.first.map(p => p.edit) });
    firstFailed = !res.ok;
    if (!res.ok) {
      if (res.error === "stale") return { status: "conflict", items, counts: countOf(items), verification: { ran: false, passed: false, checks: [] }, structureVersion: res.structure?.version ?? st.version };
      const byIssue = new Map((res.issues ?? []).map(i => [plan.first[i.index]?.index, i.message]));
      for (const p of plan.first) items.push({ index: p.index, op: changes[p.index]!.op, status: "failed", message: byIssue.get(p.index) ?? `Not applied: ${res.message}` });
      for (const p of plan.second) items.push({ index: p.index, op: "add_topics", status: "failed", message: "Not applied: the subject it goes in was not added." });
    } else {
      const before = st;
      st = res.structure;
      for (const p of plan.first) items.push(structureResult(p.index, changes[p.index]!, before, st));
    }
  }
  // 1b. Topics inside subjects added just now.
  if (plan.second.length && !firstFailed) {
    const edits: Array<{ index: number; edit: StudyEdit }> = [];
    for (const p of plan.second) {
      const s = subjectByName(st, p.subjectName);
      if (!s) { items.push({ index: p.index, op: "add_topics", status: "failed", message: `Subject "${p.subjectName}" was not found after it was added.` }); continue; }
      const parent = p.parentTopicName ? s.topics.find(t => key(t.name) === key(p.parentTopicName!)) : null;
      edits.push({ index: p.index, edit: { op: "add_topics", subjectId: s.id, names: p.names, ...(parent ? { parentId: parent.id } : p.parentTopicName ? { parentName: p.parentTopicName } : {}) } });
    }
    if (edits.length) {
      const res = await applyStudyEdits(profileId, { version: st.version, edits: edits.map(e => e.edit) });
      if (res.ok) { const before = st; st = res.structure; for (const e of edits) items.push(structureResult(e.index, changes[e.index]!, before, st)); }
      else for (const e of edits) items.push({ index: e.index, op: "add_topics", status: "failed", message: `Not applied: ${res.message}` });
    }
  }

  // 2. Notes, one at a time, each guarded on the version it was read at.
  for (const [index, c] of changes.entries()) {
    const m = mapOpOf(c);
    if (STRUCTURE.has(c.op) && !m) continue;
    if (m) {
      try {
        const r = await applyMapDeletionChange(profileId, m, options.notes);
        const name = r.ok ? r.scope.tree?.[0]?.name ?? r.scope.title : "";
        const extra = r.ok ? [r.scope.counts?.tasks ? `${r.scope.counts.tasks} task${r.scope.counts.tasks === 1 ? "" : "s"} unfiled` : null, (() => { const gone = r.unlinkedBlocks.filter(b => b.removed), kept = r.unlinkedBlocks.filter(b => !b.removed); return [gone.length ? `${gone.length} plan block${gone.length === 1 ? "" : "s"} removed from today or later (${gone.slice(0, 3).map(b => `${b.title}, ${b.day}`).join("; ")})` : null, kept.length ? `${kept.length} past or started block${kept.length === 1 ? "" : "s"} kept as plain focus items` : null].filter(Boolean).join("; ") || null; })()].filter(Boolean).join("; ") : "";
        items.push(r.ok
          ? { index, op: c.op, status: "deleted", message: `${m.op === "clear_map" ? "Cleared" : "Deleted"} the map “${name}” (${r.scope.counts?.topics ?? r.scope.removes.topics.length} topics${r.scope.notesChoice === "delete" ? `, ${r.scope.counts?.notes ?? 0} notes` : ", notes kept and unfiled"}${extra ? `; ${extra}` : ""}). Sessions and progress history are kept. It is in Recently deleted on Kivo for 30 days.`, resource: { type: "subject", id: m.subjectId ?? r.scope.subjectIds[0] ?? m.workspaceId!, title: name }, ...(r.trashId ? { undo: { kind: "trash" as const, trashId: r.trashId } } : {}) }
          : { index, op: c.op, status: r.gone ? "skipped" : "failed", message: r.message });
      } catch (err) { items.push({ index, op: c.op, status: "failed", message: "Kivo could not delete this map." }); console.error(JSON.stringify({ layer: "kivo_connect", event: "map_delete_failed", error: err instanceof Error ? err.name : "unknown" })); }
      continue;
    }
    try { items.push(await applyNoteChange(profileId, index, c, st)); }
    catch (err) { items.push({ index, op: c.op, status: "failed", message: "Kivo could not save this change." }); console.error(JSON.stringify({ layer: "kivo_connect", event: "note_change_failed", op: c.op, error: err instanceof Error ? err.name : "unknown" })); }
  }
  items.sort((a, b) => a.index - b.index);

  // 3. Read it all back.
  const verification = await verify(profileId, changes, items);
  const counts = countOf(items);
  const done = counts.created + counts.updated + counts.deleted;
  const status = counts.failed === 0 && verification.passed ? "completed" : done > 0 || counts.skipped > 0 ? "completed_with_warnings" : "failed";
  return { status, items, counts, verification, structureVersion: (await loadStudyStructure(profileId)).version };
}

function structureResult(index: number, c: Change, before: StudyStructure, after: StudyStructure): ItemResult {
  switch (c.op) {
    case "add_subject": { const s = subjectByName(after, c.name); return { index, op: c.op, status: s ? "created" : "failed", message: s ? `Added subject "${s.name}".` : "Not found after saving.", ...(s ? { resource: { type: "subject" as const, id: s.id, title: s.name } } : {}) }; }
    case "add_topics": {
      const s = c.subjectId ? subjectById(after, c.subjectId) : subjectByName(after, c.subjectName ?? "");
      const found = s ? c.names.filter(n => s.topics.some(t => key(t.name) === key(n))) : [];
      return { index, op: c.op, status: found.length ? "created" : "failed", message: `Topics now in ${s?.name ?? "the subject"}: ${found.join(", ") || "none"}.`, ...(s ? { resource: { type: "subject" as const, id: s.id, title: s.name } } : {}) };
    }
    case "remove_topic":   return { index, op: c.op, status: topicById(after, c.topicId) ? "failed" : "deleted", message: `Deleted topic "${topicById(before, c.topicId)?.topic.name ?? c.topicId}".` };
    case "remove_subject": return { index, op: c.op, status: subjectById(after, c.subjectId) ? "failed" : "deleted", message: `Deleted subject "${subjectById(before, c.subjectId)?.name ?? c.subjectId}".` };
    default:               return { index, op: c.op, status: "updated", message: describe(c, before) };
  }
}

function subjectFor(st: StudyStructure, c: { subjectId?: string | null; subjectName?: string }): { ok: true; id: string | null | undefined } | { ok: false } {
  if (c.subjectId === null) return { ok: true, id: null };
  if (c.subjectId) return subjectById(st, c.subjectId) ? { ok: true, id: c.subjectId } : { ok: false };
  if (c.subjectName) { const s = subjectByName(st, c.subjectName); return s ? { ok: true, id: s.id } : { ok: false }; }
  return { ok: true, id: undefined };
}

async function applyNoteChange(profileId: string, index: number, c: Change, st: StudyStructure): Promise<ItemResult> {
  const fail = (message: string): ItemResult => ({ index, op: c.op, status: "failed", message });
  switch (c.op) {
    case "create_note": {
      const sub = subjectFor(st, c);
      if (!sub.ok) return fail("That subject is not one of the learner's.");
      // Kivo resolves [[links]] by title, so one title is one note: an
      // existing note of this title is enriched (append_to_note), not doubled.
      const same = (await searchNoteBodies(profileId, [c.title], { take: 20, bodyMax: NOTE_BODY_MAX })).find(n => key(n.title) === key(c.title));
      if (same) {
        if (flat(same.body).includes(flat(c.body))) return { index, op: c.op, status: "skipped", message: `"${same.title}" already holds this text.`, resource: { type: "note", id: same.id, title: same.title } };
        return { index, op: c.op, status: "skipped", message: `A note titled "${same.title}" exists (${same.id}). Use append_to_note to add to it, or choose another title.`, resource: { type: "note", id: same.id, title: same.title } };
      }
      const res = await createNote(profileId, { title: c.title, body: c.body, ...(sub.id !== undefined ? { subjectId: sub.id } : {}), ...(c.topicName ? { topicName: c.topicName } : {}), once: true });
      if (!res.ok) return fail(res.message);
      return { index, op: c.op, status: "created", message: `Created note "${res.note.title}".`, resource: { type: "note", id: res.note.id, title: res.note.title } };
    }
    case "append_to_note": {
      const note = await getNote(profileId, c.noteId);
      if (!note) return fail("That note is not one of the learner's.");
      if (c.baseUpdatedAt && new Date(c.baseUpdatedAt).getTime() !== new Date(note.updatedAt).getTime()) return { index, op: c.op, status: "failed", message: `The note changed since it was read (now ${note.updatedAt}). Read it again; nothing was overwritten.`, resource: { type: "note", id: note.id, title: note.title } };
      if (flat(note.body).includes(flat(c.text))) return { index, op: c.op, status: "skipped", message: "That text is already in the note.", resource: { type: "note", id: note.id, title: note.title } };
      const body = appendToBody(note.body, c.text, today());
      if (body === null) return fail("The note would be longer than a note can hold.");
      await saveNoteVersion(profileId, note, "append");
      const res = await updateNote(profileId, note.id, { body, baseUpdatedAt: note.updatedAt });
      if (!res.ok) return { index, op: c.op, status: "failed", message: res.error === "conflict" ? "The note changed while this was being saved. Nothing was overwritten." : res.message };
      return { index, op: c.op, status: "updated", message: `Added to "${res.note.title}".`, resource: { type: "note", id: res.note.id, title: res.note.title } };
    }
    case "insert_into_note": {
      const note = await getNote(profileId, c.noteId);
      if (!note) return fail("That note is not one of the learner's.");
      const at = { type: "note" as const, id: note.id, title: note.title };
      if (c.baseUpdatedAt && new Date(c.baseUpdatedAt).getTime() !== new Date(note.updatedAt).getTime()) return { index, op: c.op, status: "failed", message: `The note changed since it was read (now ${note.updatedAt}). Read it again; nothing was overwritten.`, resource: at };
      if (flat(note.body).includes(flat(c.text))) return { index, op: c.op, status: "skipped", message: "That is already in the note.", resource: at };
      let place = note.body.length;
      if (c.afterHeading) {
        const s = sectionEnd(note.body, c.afterHeading);
        if (s.at === null) return { index, op: c.op, status: "failed", message: `The note has no heading "${c.afterHeading}". Its headings: ${s.headings.slice(0, 30).join(" | ") || "none"}. Nothing was changed.`, resource: at };
        place = s.at;
      }
      const body = insertAt(note.body, place, c.text);
      if (body.length > NOTE_BODY_MAX) return fail("The note would be longer than a note can hold.");
      await saveNoteVersion(profileId, note, "insert");
      const res = await updateNote(profileId, note.id, { body, baseUpdatedAt: note.updatedAt });
      if (!res.ok) return { index, op: c.op, status: "failed", message: res.error === "conflict" ? "The note changed while this was being saved. Nothing was overwritten." : res.message, resource: at };
      return { index, op: c.op, status: "updated", message: `Added to "${res.note.title}"${c.afterHeading ? ` under "${c.afterHeading}"` : ""}.`, resource: { type: "note", id: res.note.id, title: res.note.title } };
    }
    case "replace_note_body":
    case "edit_note_text": {
      const note = await getNote(profileId, c.noteId);
      if (!note) return fail("That note is not one of the learner's.");
      const at = { type: "note" as const, id: note.id, title: note.title };
      if (new Date(c.baseUpdatedAt).getTime() !== new Date(note.updatedAt).getTime()) return { index, op: c.op, status: "failed", message: `The note changed since it was read (now ${note.updatedAt}). Read it again; nothing was overwritten.`, resource: at };
      let body: string;
      if (c.op === "replace_note_body") body = c.body;
      else {
        const e = applyExactEdits(note.body, c.edits);
        if (!e.ok) return { index, op: c.op, status: "failed", message: e.reason === "missing"
          ? `Edit ${e.index + 1}: that passage is not in the note (it must match exactly). Nothing was changed.`
          : `Edit ${e.index + 1}: that passage is in the note ${e.count} times; give a longer passage that occurs once. Nothing was changed.`, resource: at };
        body = e.body;
      }
      if (body === note.body) return { index, op: c.op, status: "skipped", message: "The note already says exactly that.", resource: at };
      if (body.length > NOTE_BODY_MAX) return fail("The note would be longer than a note can hold.");
      const versionId = await saveNoteVersion(profileId, note, c.op === "replace_note_body" ? "replace" : "edit");
      const res = await updateNote(profileId, note.id, { body, baseUpdatedAt: note.updatedAt });
      if (!res.ok) return { index, op: c.op, status: "failed", message: res.error === "conflict" ? "The note changed while this was being saved. Nothing was overwritten." : res.message, resource: at };
      return { index, op: c.op, status: "updated", message: `${c.op === "replace_note_body" ? "Replaced the text of" : "Edited"} "${res.note.title}" (version saved, undo on Kivo; restore_note_version also undoes it).`, resource: { type: "note", id: res.note.id, title: res.note.title }, undo: { kind: "version", noteId: note.id, versionId } };
    }
    case "restore_note_version": {
      const note = await getNote(profileId, c.noteId);
      if (!note) return fail("That note is not one of the learner's.");
      const at = { type: "note" as const, id: note.id, title: note.title };
      const v = await noteVersion(profileId, note.id, c.versionId);
      if (!v) return { index, op: c.op, status: "failed", message: "This note has no earlier version to put back.", resource: at };
      if (v.body === note.body) return { index, op: c.op, status: "skipped", message: "The note already has that text.", resource: at };
      await saveNoteVersion(profileId, note, "restore");
      const res = await updateNote(profileId, note.id, { body: v.body, baseUpdatedAt: note.updatedAt });
      if (!res.ok) return { index, op: c.op, status: "failed", message: res.error === "conflict" ? "The note changed while this was being saved. Nothing was overwritten." : res.message, resource: at };
      // The version put back is used up, so a second undo goes one further back.
      await prisma.novaNoteVersion.deleteMany({ where: { id: v.id, profileId } });
      return { index, op: c.op, status: "updated", message: `Put back the previous text of "${res.note.title}". The text it replaced is kept as a version too.`, resource: { type: "note", id: res.note.id, title: res.note.title } };
    }
    case "file_note": {
      const note = await getNote(profileId, c.noteId);
      if (!note) return fail("That note is not one of the learner's.");
      const sub = subjectFor(st, c);
      if (!sub.ok) return fail("That subject is not one of the learner's.");
      const base = c.baseUpdatedAt ?? note.updatedAt;
      const res = await updateNote(profileId, note.id, { ...(sub.id !== undefined ? { subjectId: sub.id } : {}), ...(c.topicName !== undefined ? { topicName: c.topicName } : {}), baseUpdatedAt: base });
      if (!res.ok) return fail(res.error === "conflict" ? "The note changed since it was read. Nothing was overwritten." : res.message);
      return { index, op: c.op, status: "updated", message: `Filed "${res.note.title}" under ${res.note.subjectName ?? "nothing"}${res.note.topicName ? ` › ${res.note.topicName}` : ""} (undo on Kivo).`, resource: { type: "note", id: res.note.id, title: res.note.title }, undo: { kind: "file_note", noteId: note.id, subjectId: note.subjectId ?? null, topicName: note.topicName ?? null } };
    }
    case "link_notes": {
      const note = await getNote(profileId, c.fromNoteId);
      if (!note) return fail("That note is not one of the learner's.");
      const target = c.toNoteTitle ?? c.toTopicName;
      if (!target) return fail("Name the note (toNoteTitle) or topic (toTopicName) to link to.");
      if (c.toNoteTitle) {
        const there = (await searchNoteBodies(profileId, [c.toNoteTitle], { take: 20, bodyMax: 0 })).some(n => key(n.title) === key(c.toNoteTitle!));
        if (!there) return fail(`The learner has no note titled "${c.toNoteTitle}".`);
      } else if (!st.subjects.some(s => s.topics.some(t => !t.archived && key(t.name) === key(target)))) {
        return fail(`The learner has no topic named "${target}".`);
      }
      if (linkedTitles(note.body).some(t => linkKey(t) === linkKey(target))) return { index, op: c.op, status: "skipped", message: `"${note.title}" already links to [[${target}]].`, resource: { type: "note", id: note.id, title: note.title } };
      await saveNoteVersion(profileId, note, "link");
      const res = await updateNote(profileId, note.id, { body: withRelatedLink(note.body, target), baseUpdatedAt: note.updatedAt });
      if (!res.ok) return fail(res.error === "conflict" ? "The note changed while this was being saved. Nothing was overwritten." : res.message);
      return { index, op: c.op, status: "updated", message: `"${note.title}" now links to [[${target}]].`, resource: { type: "note", id: note.id, title: note.title } };
    }
    case "rename_note": {
      const note = await getNote(profileId, c.noteId);
      if (!note) return fail("That note is not one of the learner's.");
      if (note.title === c.title.trim().replace(/\s+/g, " ")) return { index, op: c.op, status: "skipped", message: `The note is already called “${note.title}”.`, resource: { type: "note", id: note.id, title: note.title } };
      const res = await updateNote(profileId, note.id, { title: c.title, baseUpdatedAt: c.baseUpdatedAt ?? note.updatedAt });
      if (!res.ok) return fail(res.error === "conflict" ? "The note changed since it was read. Nothing was overwritten." : res.message);
      return { index, op: c.op, status: "updated", message: `Renamed “${note.title}” to “${res.note.title}” (undo on Kivo).`, resource: { type: "note", id: res.note.id, title: res.note.title }, undo: { kind: "rename_note", noteId: note.id, title: note.title } };
    }
    case "delete_note": {
      const note = await getNote(profileId, c.noteId);
      if (!note) return { index, op: c.op, status: "skipped", message: "That note was already gone." };
      // Never for good (29 Nov): to Recently deleted, restorable for 30 days.
      const gone = await deleteNoteToTrash(profileId, c.noteId);
      return gone
        ? { index, op: c.op, status: "deleted", message: `Deleted note "${note.title}". It is in Recently deleted on Kivo for 30 days (Undo on Kivo).`, resource: { type: "note", id: note.id, title: note.title }, undo: { kind: "trash", trashId: gone.trashId } }
        : fail("The note could not be deleted.");
    }
    default: return fail("Not a note change.");
  }
}

// Reads back every created, changed or deleted item.
async function verify(profileId: string, changes: Change[], items: ItemResult[]): Promise<ChangeReport["verification"]> {
  const checks: Array<{ what: string; ok: boolean }> = [];
  const st = await loadStudyStructure(profileId);
  for (const it of items) {
    const c = changes[it.index]!;
    if (it.status === "failed" || it.status === "skipped") continue;
    if (it.resource?.type === "note") {
      const n = await getNote(profileId, it.resource.id);
      if (c.op === "delete_note") { checks.push({ what: `note ${it.resource.id} is gone`, ok: !n }); continue; }
      let ok = !!n;
      if (n && (c.op === "append_to_note" || c.op === "insert_into_note")) ok = flat(n.body).includes(flat(c.text));
      if (n && c.op === "create_note") ok = n.title === c.title.trim().replace(/\s+/g, " ");
      if (n && c.op === "rename_note") ok = n.title === c.title.trim().replace(/\s+/g, " ");
      if (n && c.op === "replace_note_body") ok = n.body === c.body;
      if (n && c.op === "edit_note_text") ok = c.edits.every(e => n.body.includes(e.replace));
      if (n && c.op === "link_notes") ok = linkedTitles(n.body).some(t => linkKey(t) === linkKey(c.toNoteTitle ?? c.toTopicName ?? ""));
      checks.push({ what: `note "${it.resource.title}" ${c.op === "create_note" ? "exists" : "has the change"}`, ok });
    } else if (c.op === "add_subject") {
      checks.push({ what: `subject "${c.name}" exists`, ok: !!subjectByName(st, c.name) });
    } else if (c.op === "add_topics") {
      const s = c.subjectId ? subjectById(st, c.subjectId) : subjectByName(st, c.subjectName ?? "");
      checks.push({ what: `topics in ${s?.name ?? c.subjectName}`, ok: !!s && c.names.every(n => s.topics.some(t => key(t.name) === key(n))) });
    } else if (c.op === "rename_subject") checks.push({ what: `subject renamed to "${c.name}"`, ok: subjectById(st, c.subjectId)?.name === c.name.trim().replace(/\s+/g, " ") });
    else if (c.op === "rename_topic") checks.push({ what: `topic renamed to "${c.name}"`, ok: key(topicById(st, c.topicId)?.topic.name ?? "") === key(c.name) });
    else if (c.op === "remove_topic") checks.push({ what: `topic ${c.topicId} is gone`, ok: !topicById(st, c.topicId) });
    else if (c.op === "remove_subject") checks.push({ what: `subject ${c.subjectId} is gone`, ok: !subjectById(st, c.subjectId) });
    else if (c.op === "delete_map" && c.subjectId) checks.push({ what: `map ${c.subjectId} is gone`, ok: !subjectById(st, c.subjectId) });
    else if (c.op === "clear_map" && c.subjectId) checks.push({ what: `map ${c.subjectId} is empty`, ok: (subjectById(st, c.subjectId)?.topics.length ?? 0) === 0 });
    else if (c.op === "move_subject") checks.push({ what: "subject moved", ok: !!subjectById(st, c.subjectId) });
    else if (c.op === "move_topic") checks.push({ what: "topic moved", ok: !!topicById(st, c.topicId) && (!c.toSubjectId || topicById(st, c.topicId)!.subject.id === c.toSubjectId) });
  }
  for (const ch of checks) if (!ch.ok) { const it = items.find(i => ch.what.includes(i.resource?.title ?? "\u0000")); if (it && it.status !== "failed") it.message += " (could not be confirmed on read-back)"; }
  return { ran: true, passed: checks.every(c => c.ok), checks };
}
