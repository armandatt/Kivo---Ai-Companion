// ─── Workspaces ───────────────────────────────────────────────────────────────
// The only reader and writer of NovaWorkspace. Creating a workspace writes
// its subjects, topics, dates, tasks and notes through their own owners
// (setup.ts, exams.ts, tasks.ts, notes.ts), all in one transaction with the
// workspace row: it is made whole or not at all.
//
//   - The plan is checked again here (checkWorkspacePlan): the page's copy is
//     the learner's edit, never trusted as it comes.
//   - One creation per clientKey (unique per learner): a double click, a
//     retry or a second tab gets the workspace that exists.
//   - A new workspace like one the learner has (same template, or same name)
//     is not made until they say so (confirmAnother); they may instead add
//     to the one they have.
//   - Adding to a workspace merges: subjects by name, topics once, tasks by
//     key, notes only where no note of theirs has that title. Nothing the
//     learner has is changed or removed.
//   - The learner is the one behind the session; a workspace id from the
//     request is used only together with their profile.
//
// The workspace row owns no learning data. Its subjects keep living in
// Knowledge, the Map and the Planner whatever happens to it.

import { putNoteCopyBackIn, takeNotesIn } from "./note-trash";
import { masteryHistoryIn } from "./progress";
import { putMasteryHistoryBackIn } from "../engines/topic-mastery-engine";
import { relinkTopicsIn, unlinkTopicsIn } from "./day-flow";
import { prisma } from "@repo/db/client";
import { dayKey, resolveTimezone } from "../engines/learner-calendar";
import { checkWorkspacePlan, planWrites, readStoredPlan, type WorkspacePlan } from "./workspace-plan";
import { templateById } from "./templates";
import { archivedTopicsIn, subjectsWithArchivedTopics } from "./topic-archive";
import { TrashGone, claimIn, listTrash, pagesFiledUnder, putBackIn, snapshotIn, trashIn, type TrashItem, type TrashSnapshot } from "./knowledge-trash";
import { declareWorkspaceSubjectsIn, ensureSetupProfile } from "./setup";
import { addDatesIn } from "./exams";
import { createTasksIn } from "./tasks";
import { createNotesIn, listNoteTitlesIn, noteFilingIn, removeNotesIn, unfileNotesIn, untouchedNotesIn } from "./notes";
import { unfileResourcesIn } from "./learning-events";
import { subjectsForMatching, subjectsWithTopics } from "./setup";
import { TaskChanged, listTasksInSubjects, listTasksWithKeyPrefix, placeTasksIn, liftStepsIn, removeOpenTasksIn, removeTasksIn, setWaitsIn, tasksMadeUnder, unfileTasksIn, updateTasksIn } from "./tasks";
import { DateChanged, listExams, removeDatesIn, unfileDatesIn, updateDatesIn } from "./exams";
import { StaleStructure, checkStudyEdits, loadStudyStructure, playStudyEditsIn } from "./setup-edit";
import type { StudyEdit } from "./setup-edit.types";
import { bareOps, checkChanges, type ResourceCandidates } from "./builder-changes";
import type { CreateWorkspaceResponse, WorkspaceSummary, WorkspacesView } from "./workspaces.types";
import type { ChangeOp, ChangeSet, DeletionScope, ResourceRef, WorkspaceAbout, WorkspaceDetail } from "./builder.types";

export const WORKSPACES_MAX = 100;
const KEY_MIN = 8, KEY_MAX = 64;

const SUMMARY_SELECT = { id: true, kind: true, templateId: true, title: true, summary: true, createdAt: true, subjectIds: true } as const;
type Row = { id: string; kind: string; templateId: string | null; title: string; summary: string | null; createdAt: Date; subjectIds: string[] };

// ── Only workspaces that still hold something ────────────────────────────────
// A workspace is a record of what Nova built; its subjects are the knowledge.
// When those subjects are deleted (from the map, from Knowledge, before the
// trash existed), the record must not go on telling Nova, the map or Today
// that it is there. Every listing reads its subjectIds against the subjects
// that exist, and a workspace with none left is not listed.
async function liveSubjectIds(profileId: string): Promise<Set<string>> {
  return new Set((await prisma.novaSubject.findMany({ where: { profileId }, select: { id: true } })).map(s => s.id));
}
function liveRows<T extends { subjectIds: string[] }>(rows: T[], live: Set<string>): T[] {
  return rows.flatMap(r => {
    const subjectIds = r.subjectIds.filter(id => live.has(id));
    return subjectIds.length ? [{ ...r, subjectIds }] : [];
  });
}

async function summaries(profileId: string, rows: Row[]): Promise<WorkspaceSummary[]> {
  const ids = [...new Set(rows.flatMap(r => r.subjectIds))];
  const subjects = ids.length ? await prisma.novaSubject.findMany({ where: { profileId, id: { in: ids } }, select: { id: true, name: true } }) : [];
  return rows.map(r => ({
    id: r.id, kind: r.kind === "template" ? "template" : "custom", templateId: r.templateId,
    templateName: r.templateId ? templateById(r.templateId)?.name ?? null : null,
    title: r.title, summary: r.summary, createdAt: r.createdAt.toISOString(),
    subjects: r.subjectIds.flatMap(id => subjects.filter(s => s.id === id)),
  }));
}

export async function listWorkspaces(profileId: string): Promise<WorkspacesView> {
  const [rows, live] = await Promise.all([
    prisma.novaWorkspace.findMany({ where: { profileId }, select: SUMMARY_SELECT, orderBy: { createdAt: "desc" }, take: WORKSPACES_MAX }),
    liveSubjectIds(profileId),
  ]);
  return { status: "ready", workspaces: await summaries(profileId, liveRows(rows, live)) };
}

// Workspaces of theirs a plan would repeat: made from the same template, or
// with the same name.
export async function similarWorkspaces(profileId: string, plan: Pick<WorkspacePlan, "templateId" | "title">): Promise<WorkspaceSummary[]> {
  const rows = await prisma.novaWorkspace.findMany({
    where: { profileId, OR: [...(plan.templateId ? [{ templateId: plan.templateId }] : []), { title: { equals: plan.title, mode: "insensitive" as const } }] },
    select: SUMMARY_SELECT, orderBy: { createdAt: "desc" }, take: 5,
  });
  return summaries(profileId, liveRows(rows, await liveSubjectIds(profileId)));
}

export interface CreateInput {
  plan:            unknown;
  clientKey:       unknown;
  // Add to this workspace of theirs instead of making a new one.
  addTo?:          unknown;
  // They have seen the similar ones and want another.
  confirmAnother?: unknown;
}

const validKey = (v: unknown): v is string =>
  typeof v === "string" && v.length >= KEY_MIN && v.length <= KEY_MAX && [...v].every(c => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9") || c === "-" || c === "_");

export async function createWorkspace(platformChatId: string, input: CreateInput, now = new Date()): Promise<CreateWorkspaceResponse> {
  if (!validKey(input.clientKey)) return { ok: false, error: "invalid", message: "That request is missing its key. Reload and try again." };
  const ensured = await ensureSetupProfile(platformChatId);
  if (!ensured) return { ok: false, error: "not_ready", message: "Finish setting up with Nova first." };
  const { profileId } = ensured;
  const clientKey = input.clientKey;

  // The same request again: what it made.
  const before = await prisma.novaWorkspace.findUnique({ where: { profileId_clientKey: { profileId, clientKey } }, select: SUMMARY_SELECT });
  if (before) return { ok: true, status: "exists", workspace: (await summaries(profileId, [before]))[0]! };

  const today = dayKey(now, resolveTimezone(ensured.timezone));
  const raw = input.plan as Record<string, unknown> | null;
  // Sources and links the learner's own plan names are theirs to keep: the
  // files were read when the plan was proposed, and are not sent again.
  const files = Array.isArray(raw?.sources) ? (raw!.sources as Array<{ file?: unknown }>).map(s => (typeof s?.file === "string" ? s.file : "")).filter(Boolean) : [];
  const resources = [
    ...(Array.isArray(raw?.resources) ? raw!.resources : []),
    ...(Array.isArray(raw?.phases) ? (raw!.phases as Array<{ resources?: unknown }>).flatMap(p => (Array.isArray(p?.resources) ? p.resources : [])) : []),
  ] as Array<{ origin?: unknown; url?: unknown }>;
  const userText = resources.filter(r => r?.origin === "user" && typeof r.url === "string").map(r => r.url as string).join(" ");
  const checked = checkWorkspacePlan(input.plan, { today, files, userText });
  if (!checked.ok) return { ok: false, error: "invalid", message: checked.message };
  const plan = checked.plan;
  // A template id must name a template; otherwise it is the learner's own.
  if (plan.kind === "template" && (!plan.templateId || !templateById(plan.templateId))) { plan.kind = "custom"; plan.templateId = null; plan.templateVersion = null; }

  let target: { id: string; clientKey: string; subjectIds: string[] } | null = null;
  if (input.addTo !== undefined && input.addTo !== null) {
    if (typeof input.addTo !== "string") return { ok: false, error: "invalid", message: "That isn't one of your workspaces." };
    target = await prisma.novaWorkspace.findFirst({ where: { id: input.addTo, profileId }, select: { id: true, clientKey: true, subjectIds: true } });
    if (!target) return { ok: false, error: "not_found", message: "That workspace isn't one of yours." };
  } else if (input.confirmAnother !== true) {
    const similar = await similarWorkspaces(profileId, plan);
    if (similar.length > 0) return { ok: true, status: "similar", similar };
    if (await prisma.novaWorkspace.count({ where: { profileId } }) >= WORKSPACES_MAX) {
      return { ok: false, error: "too_many", message: `You have ${WORKSPACES_MAX} workspaces. Remove one before making another.` };
    }
  }

  const writes = planWrites(plan);
  // Tasks are keyed by the workspace they belong to, so adding the same plan
  // to it again makes nothing twice.
  const keyBase = target?.clientKey ?? clientKey;

  try {
    const result = await prisma.$transaction(async tx => {
      const subjects = await declareWorkspaceSubjectsIn(tx, profileId, writes.subjects.map(s => ({ ...s, topics: s.topics.map(t => ({ name: t.name, parent: t.parent, kind: t.kind, details: t.details })) })));
      const idOf = (name: string | null) => (name ? subjects.ids.get(name.toLowerCase()) ?? null : null);
      const dates = await addDatesIn(tx, profileId, writes.dates.map(d => ({ title: d.title, subjectId: idOf(d.subject), kind: d.kind, day: d.day })), today, now);
      const tasks = await createTasksIn(tx, profileId, writes.tasks.map(t => ({
        title: t.title, priority: t.priority, subjectId: idOf(t.subject), topicName: t.topic, dueDay: t.dueDay,
        estimatedMinutes: t.estimatedMinutes, clientKey: `ws:${keyBase}:${t.key}`.slice(0, 120),
        // A step is made under its task (createTasksIn writes parents first).
        ...(t.parent ? { parentKey: `ws:${keyBase}:${t.parent}`.slice(0, 120) } : {}),
        ...(t.after?.length ? { afterKeys: t.after.map(k => `ws:${keyBase}:${k}`.slice(0, 120)) } : {}),
      })));
      if (!tasks.ok) throw new RefusedError("too_many", tasks.message);
      const notes = await createNotesIn(tx, profileId, writes.notes.map(n => ({ title: n.title, body: n.body, subjectId: idOf(n.subject), topicName: n.topic })));
      if (!notes.ok) throw new RefusedError("invalid", notes.message);
      const subjectIds = [...new Set([...(target?.subjectIds ?? []), ...subjects.ids.values()])];
      const row = target
        ? await tx.novaWorkspace.update({ where: { id: target.id }, data: { subjectIds, plan: await withAbout(tx, target.id, plan) }, select: SUMMARY_SELECT })
        : await tx.novaWorkspace.create({
            data: {
              profileId, kind: plan.kind, templateId: plan.templateId, templateVersion: plan.templateVersion, title: plan.title,
              summary: plan.summary || null, plan: plan as unknown as object, clientKey, subjectIds,
              sources: plan.sources.length ? (plan.sources as unknown as object) : undefined,
            },
            select: SUMMARY_SELECT,
          });
      return {
        row,
        counts: {
          subjectsAdded: subjects.subjectsAdded, topicsAdded: subjects.topicsAdded, datesAdded: dates.added, tasksAdded: tasks.added,
          notesAdded: notes.added, notesSkipped: notes.skipped, datesSkipped: dates.skipped.map(d => d.title),
        },
      };
    }, { timeout: 30_000, maxWait: 10_000 });
    return { ok: true, status: target ? "updated" : "created", workspace: (await summaries(profileId, [result.row]))[0]!, counts: result.counts };
  } catch (err) {
    if (err instanceof RefusedError) return { ok: false, error: err.code, message: err.message };
    // Two requests with one key at once: the other made it.
    if ((err as { code?: string } | null)?.code === "P2002") {
      const made = await prisma.novaWorkspace.findUnique({ where: { profileId_clientKey: { profileId, clientKey } }, select: SUMMARY_SELECT });
      if (made) return { ok: true, status: "exists", workspace: (await summaries(profileId, [made]))[0]! };
    }
    throw err;
  }
}

class RefusedError extends Error {
  constructor(readonly code: "too_many" | "invalid", message: string) { super(message); }
}
// A note a change set removes had already gone.
class NoteChanged extends Error {}

// Their workspaces, the one they worked on last first: what the Knowledge
// Map draws one of (its subjects, and the tasks it made by its key).
export async function workspaceScopes(profileId: string): Promise<Array<{ id: string; title: string; subjectIds: string[]; clientKey: string; templateId?: string | null }>> {
  const [rows, live] = await Promise.all([
    prisma.novaWorkspace.findMany({ where: { profileId }, select: { id: true, title: true, subjectIds: true, clientKey: true, templateId: true }, orderBy: { updatedAt: "desc" }, take: WORKSPACES_MAX }),
    liveSubjectIds(profileId),
  ]);
  return liveRows(rows, live);
}

// Their newest workspaces' titles and summaries, for what Nova is told
// (builder.ts): a record of what exists.
export async function recentWorkspaceTitles(profileId: string, take: number): Promise<Array<{ title: string; summary: string | null }>> {
  const [rows, live] = await Promise.all([
    prisma.novaWorkspace.findMany({ where: { profileId }, select: { title: true, summary: true, subjectIds: true }, orderBy: { createdAt: "desc" }, take: Math.max(take * 3, take) }),
    liveSubjectIds(profileId),
  ]);
  return liveRows(rows, live).slice(0, take).map(r => ({ title: r.title, summary: r.summary }));
}

// These workspaces of theirs, as summaries, in the order asked.
export async function workspaceSummaries(profileId: string, ids: string[]): Promise<WorkspaceSummary[]> {
  if (ids.length === 0) return [];
  const rows = await prisma.novaWorkspace.findMany({ where: { profileId, id: { in: ids } }, select: SUMMARY_SELECT });
  const list = await summaries(profileId, liveRows(rows, await liveSubjectIds(profileId)));
  return ids.flatMap(id => list.filter(w => w.id === id));
}

// A workspace as it now is: the real records it made, read through their
// owners. Its tasks are the ones keyed under it (renamed or moved ones as
// they stand, deleted ones gone) and those filed under its subjects; its
// notes and dates are those filed under its subjects. null: not theirs.
export async function workspaceDetail(platformChatId: string, profileId: string, id: string, now = new Date()): Promise<WorkspaceDetail | null> {
  return resourceDetail(platformChatId, profileId, { workspaceId: id, subjectIds: [] }, now);
}

// What a Build with Nova conversation works on, as it is now: a workspace of
// theirs, or subjects that belong to none (their tasks, notes and dates are
// those filed under them). Read through each record's owner, every time, so
// the page shows what is stored and nothing else. null: not theirs.
export async function resourceDetail(platformChatId: string, profileId: string, ref: Pick<ResourceRef, "workspaceId" | "subjectIds">, now = new Date()): Promise<WorkspaceDetail | null> {
  const row = ref.workspaceId ? await prisma.novaWorkspace.findFirst({ where: { id: ref.workspaceId, profileId }, select: { ...SUMMARY_SELECT, clientKey: true, plan: true } }) : null;
  if (ref.workspaceId && !row) return null;
  // A workspace's subjects, and any given with it (the subjects inside them, for a whole map).
  const subjectIds = row ? [...new Set([...row.subjectIds, ...ref.subjectIds])] : ref.subjectIds;
  const [summary, subjects, keyed, filed, notes, exams] = await Promise.all([
    row ? summaries(profileId, [row]) : Promise.resolve([]),
    subjectsWithTopics(profileId, subjectIds),
    row ? listTasksWithKeyPrefix(profileId, `ws:${row.clientKey}:`, { now }) : Promise.resolve([]),
    listTasksInSubjects(profileId, subjectIds, { now }),
    listNoteTitlesIn(profileId, subjectIds),
    listExams(platformChatId, now),
  ]);
  if (!row && subjects.length === 0) return null;
  const tasks = [...keyed, ...filed.filter(t => !keyed.some(k => k.id === t.id))];
  const names = new Set(subjects.map(s => s.name.toLowerCase()));
  const shown = new Set(tasks.map(t => t.id));
  return {
    workspace: summary[0] ?? null,
    title: row?.title ?? subjects.map(s => s.name).join(", "),
    // The topics as stored, by id, with their places, kinds and details: nothing matched by name.
    subjects: subjects.map(s => ({ id: s.id, name: s.name, parentId: s.parentId, topics: s.topics.map(t => ({ id: t.id, name: t.name, parentId: t.parentId, kind: t.kind, details: t.details })) })),
    tasks: tasks.map(t => ({
      id: t.id, title: t.title, status: t.status, priority: t.priority, dueDay: t.dueDay, subjectId: t.subjectId, topicName: t.topicName,
      estimatedMinutes: t.estimatedMinutes, parentId: t.parentId, after: (t.after ?? []).filter(a => shown.has(a)),
    })),
    notes: notes.map(n => ({ id: n.id, title: n.title, subjectId: n.subjectId, updatedAt: n.updatedAt.toISOString() })),
    dates: (exams ?? []).filter(e => e.subjectName && names.has(e.subjectName.toLowerCase()))
      .map(e => ({ id: e.id, title: e.title, day: e.date, kind: e.type, subjectId: subjects.find(s => s.name.toLowerCase() === e.subjectName!.toLowerCase())?.id ?? null })),
    about: aboutOf(row?.plan ?? null),
  };
}

// What applies to the whole workspace, as kept with its row.
export function aboutOf(plan: unknown): WorkspaceAbout | null {
  const p = plan as Partial<WorkspacePlan> | null;
  if (!p || typeof p !== "object") return null;
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const about: WorkspaceAbout = {
    prerequisites: strings(p.prerequisites),
    resources: (Array.isArray(p.resources) ? p.resources : []).filter(r => r && typeof r.title === "string").map(r => ({ title: r.title, kind: r.kind, url: r.url ?? null, origin: r.origin })),
    assumptions: strings(p.assumptions),
  };
  return about.prerequisites.length || about.resources.length || about.assumptions.length ? about : null;
}

// A workspace's record, with what a plan added to it kept beside what it had:
// prerequisites, resources and assumptions once each.
async function withAbout(tx: Pick<typeof prisma, "novaWorkspace">, id: string, plan: WorkspacePlan): Promise<object> {
  const row = await tx.novaWorkspace.findUnique({ where: { id }, select: { plan: true } });
  const was = (row?.plan ?? {}) as Partial<WorkspacePlan> & Record<string, unknown>;
  const once = <T>(list: T[], by: (x: T) => string) => list.filter((x, i) => list.findIndex(y => by(y) === by(x)) === i);
  return {
    ...was,
    prerequisites: once([...(was.prerequisites ?? []), ...plan.prerequisites], x => x.toLowerCase()),
    resources: once([...(was.resources ?? []), ...plan.resources], x => x.title.toLowerCase()),
    assumptions: once([...(was.assumptions ?? []), ...plan.assumptions], x => x.toLowerCase()),
  };
}

// Their workspaces and subjects, for finding the one a name refers to.
export async function resourceCandidates(profileId: string): Promise<ResourceCandidates> {
  const [workspaces, subjects] = await Promise.all([
    prisma.novaWorkspace.findMany({ where: { profileId }, select: { id: true, title: true, subjectIds: true }, orderBy: { createdAt: "desc" }, take: WORKSPACES_MAX }),
    subjectsForMatching(profileId),
  ]);
  return { workspaces: liveRows(workspaces, new Set(subjects.map(s => s.id))), subjects };
}

// Topics of theirs with recorded study: renamed, never removed.
export async function studiedTopicIds(profileId: string): Promise<Set<string>> {
  const s = await loadStudyStructure(profileId);
  return new Set(s.subjects.flatMap(x => x.topics.filter(t => t.hasHistory).map(t => t.id)));
}

// ── Changing what they have (Build with Nova, after approval) ─────────────────
// An approved change set, applied in one transaction through each record's
// own writer: topics through study setup's edit batch (playStudyEditsIn, the
// same rules and lock as Subject Studio), tasks, dates and notes through
// theirs. Checked again first against the records as they are now: a record
// a change names that has gone, or a change the rules now refuse, stops the
// whole set and nothing is written. Additions that are already there are
// left out, so applying a set again adds nothing twice (tasks are keyed by
// the change set, notes and dates are never added twice).

export type ChangeResult =
  // detail: what is there now; null when nothing of it is left (its last subject removed).
  | { ok: true; detail: WorkspaceDetail | null; title: string; counts: { added: number; changed: number; removed: number }; subjectIds: string[] }
  | { ok: false; error: "not_found" | "changed" | "too_many" | "invalid"; message: string };

const target = (o: ChangeOp): string | null =>
  o.op === "rename_topic" || o.op === "remove_topic" ? `topic:${o.topicId}`
  : o.op === "move_topic" ? `topic-place:${o.topicId}` : o.op === "update_topic" ? `topic-details:${o.topicId}` : o.op === "order_topics" ? `topic-order:${o.topicIds.join(",")}`
  : o.op === "update_task" || o.op === "remove_task" ? `task:${o.taskId}`
  : o.op === "update_date" ? `date:${o.dateId}` : o.op === "order_tasks" ? `order:${o.taskIds.join(",")}`
  : o.op === "remove_subject" ? `subject:${o.subjectId}` : o.op === "remove_date" ? `date:${o.dateId}`
  : o.op === "remove_note" ? `note:${o.noteId}`
  : o.op === "move_subject" ? `subject-place:${o.subjectId}` : o.op === "rename_subject" ? `subject-name:${o.subjectId}` : o.op === "rename" ? "title" : null;

export async function changeResource(
  platformChatId: string,
  input: { ref: Pick<ResourceRef, "workspaceId" | "subjectIds">; set: ChangeSet; key: string },
  now = new Date(),
): Promise<ChangeResult> {
  const ensured = await ensureSetupProfile(platformChatId);
  if (!ensured) return { ok: false, error: "not_found", message: "Finish setting up with Nova first." };
  const { profileId } = ensured;
  const today = dayKey(now, resolveTimezone(ensured.timezone));
  const row = input.ref.workspaceId ? await prisma.novaWorkspace.findFirst({ where: { id: input.ref.workspaceId, profileId }, select: { id: true, clientKey: true, subjectIds: true } }) : null;
  if (input.ref.workspaceId && !row) return { ok: false, error: "not_found", message: "That workspace isn't one of yours any more." };
  const current = await resourceDetail(platformChatId, profileId, input.ref, now);
  if (!current) return { ok: false, error: "not_found", message: "Those subjects aren't yours any more." };
  const structure = await loadStudyStructure(profileId);
  const studied = new Set(structure.subjects.flatMap(x => x.topics.filter(t => t.hasHistory).map(t => t.id)));
  const again = checkChanges(bareOps(input.set), current, { today, studied });
  // A change or removal that no longer holds stops everything.
  const lost = input.set.ops.filter(o => target(o) !== null && !again.ops.some(a => target(a) === target(o)));
  if (lost.length > 0) {
    return { ok: false, error: "changed", message: `Since Nova proposed this, ${lost.map(o => o.says.charAt(0).toLowerCase() + o.says.slice(1)).slice(0, 2).join("; ")} no longer fits what's there. Nothing was changed; ask Nova again.` };
  }
  const ops = again.ops;
  // A subject this set adds is named, for a subject going inside it, by its name.
  const parentOf = (o: { parentId?: string | null; parentKey?: string | null }): { parentId: string | null; parentName?: string } => {
    const added = o.parentKey ? ops.find((a): a is Extract<typeof a, { op: "add_subject" }> => a.op === "add_subject" && a.key === o.parentKey) : undefined;
    return added ? { parentId: null, parentName: added.name } : { parentId: o.parentId ?? null };
  };
  // A topic this set adds is named, for one going inside it, by its name (a subject holds a name once).
  const topicPlace = (o: { parentId?: string | null; parentKey?: string | null }): { parentId: string | null; parentName?: string } => {
    if (o.parentKey) {
      for (const a of ops) if (a.op === "add_topics" && a.keys) { const i = a.keys.indexOf(o.parentKey); if (i >= 0) return { parentId: null, parentName: a.names[i]! }; }
    }
    return { parentId: o.parentId ?? null };
  };
  const edits: StudyEdit[] = ops.flatMap((o): StudyEdit[] => (
    o.op === "add_topics" ? [{ op: "add_topics", subjectId: o.subjectId, names: o.names, ...topicPlace(o), ...(o.kind ? { kind: o.kind } : {}) }]
    : o.op === "move_topic" ? [{ op: "move_topic", topicId: o.topicId, ...topicPlace(o), index: o.index ?? null }]
    : o.op === "order_topics" ? [{ op: "order_topics", topicIds: o.topicIds }]
    : o.op === "update_topic" ? [{ op: "update_topic", topicId: o.topicId, details: o.patch as Record<string, unknown> }]
    : o.op === "add_subject" ? [{ op: "add_subject", name: o.name, topics: o.topics, ...parentOf(o) }]
    : o.op === "move_subject" ? [{ op: "move_subject", subjectId: o.subjectId, ...parentOf(o) }]
    : o.op === "rename_subject" ? [{ op: "rename_subject", subjectId: o.subjectId, name: o.name }]
    : o.op === "rename_topic" ? [{ op: "rename_topic", topicId: o.topicId, name: o.name }]
    : o.op === "remove_topic" ? [{ op: "remove_topic", topicId: o.topicId }] : []))
    // A subject is removed once its topics are gone.
    .concat(ops.flatMap((o): StudyEdit[] => (o.op === "remove_subject" ? [{ op: "remove_subject", subjectId: o.subjectId }] : [])));
  // Dates go before the subjects they belong to: past ones, never listed, are kept unfiled.
  const goingSubjects = ops.flatMap(o => (o.op === "remove_subject" ? [o.subjectId] : []));
  const checkable = { ...structure, subjects: structure.subjects.map(x => (goingSubjects.includes(x.id) ? { ...x, dates: 0 } : x)) };
  if (checkStudyEdits(checkable, edits).issues.length > 0) {
    return { ok: false, error: "changed", message: "Your subjects changed since Nova proposed this. Nothing was changed; ask Nova again." };
  }
  const prefix = row ? `ws:${row.clientKey}:${input.key}-` : `nb:${input.key}-`;
  const pick = <K extends ChangeOp["op"]>(k: K) => ops.filter((o): o is Extract<typeof o, { op: K }> => o.op === k);
  try {
    const subjectIds = await prisma.$transaction(async tx => {
      await removeDatesIn(tx, profileId, pick("remove_date").map(o => o.dateId));
      await unfileDatesIn(tx, profileId, goingSubjects);
      await playStudyEditsIn(tx, profileId, edits, structure.version);
      // A subject added here belongs to the workspace from now on.
      const added = pick("add_subject").length
        ? await tx.novaSubject.findMany({ where: { profileId, name: { in: pick("add_subject").map(o => o.name), mode: "insensitive" } }, select: { id: true } })
        : [];
      const gone = new Set(pick("remove_subject").map(o => o.subjectId));
      const ids = [...new Set([...(row?.subjectIds ?? input.ref.subjectIds), ...added.map(a => a.id)])].filter(id => !gone.has(id));
      // A wait names a task here by id, or one this set adds by its key.
      const addedKeys = new Set(pick("add_task").map(o => o.key));
      const waitRefs = (after: string[] | undefined) => ({
        afterKeys: (after ?? []).filter(a => addedKeys.has(a)).map(a => `${prefix}${a}`.slice(0, 120)),
        afterIds: (after ?? []).filter(a => !addedKeys.has(a)),
      });
      const made = await createTasksIn(tx, profileId, pick("add_task").map(o => ({
        title: o.title, priority: o.priority, subjectId: o.subjectId, topicName: o.topicName, dueDay: o.dueDay, clientKey: `${prefix}${o.key}`.slice(0, 120),
        ...(o.estimatedMinutes ? { estimatedMinutes: o.estimatedMinutes } : {}),
        ...(o.parentId ? { parentId: o.parentId } : o.parentKey ? { parentKey: `${prefix}${o.parentKey}`.slice(0, 120) } : {}),
        ...waitRefs(o.after),
      })));
      if (!made.ok) throw new RefusedError("too_many", made.message);
      await updateTasksIn(tx, profileId, pick("update_task").map(({ taskId, title, dueDay, priority, parentId, estimatedMinutes, topicName }) => ({ taskId, title, dueDay, priority, parentId, estimatedMinutes, topicName })));
      const keyed = new Map((await tx.novaTask.findMany({ where: { profileId, clientKey: { in: [...addedKeys].map(k => `${prefix}${k}`.slice(0, 120)) } }, select: { id: true, clientKey: true } })).map(t => [t.clientKey!, t.id]));
      await setWaitsIn(tx, profileId, pick("update_task").filter(o => o.after !== undefined).map(o => ({
        taskId: o.taskId, after: o.after!.map(a => (addedKeys.has(a) ? keyed.get(`${prefix}${a}`.slice(0, 120)) ?? "" : a)).filter(Boolean),
      })));
      await removeOpenTasksIn(tx, profileId, pick("remove_task").map(o => o.taskId));
      for (const o of pick("order_tasks")) await placeTasksIn(tx, profileId, o.taskIds);
      await addDatesIn(tx, profileId, pick("add_date").map(o => ({ title: o.title, subjectId: o.subjectId, kind: o.kind, day: o.day })), today, now);
      await updateDatesIn(tx, profileId, pick("update_date").map(({ dateId, title, day }) => ({ dateId, title, day })), today, now);
      const notes = await createNotesIn(tx, profileId, pick("add_note").map(o => ({ title: o.title, body: o.body, subjectId: o.subjectId, topicName: o.topicName })));
      if (!notes.ok) throw new RefusedError("invalid", notes.message);
      if (!(await removeNotesIn(tx, profileId, pick("remove_note").map(o => o.noteId)))) throw new NoteChanged();
      // What Nova adds to a workspace is recorded as Nova's (deletionScope).
      if (row) await recordAdded(tx, row.id, ops, id => current.subjects.find(x => x.id === id)?.name ?? null);
      if (row && (ids.length !== row.subjectIds.length || gone.size > 0)) await tx.novaWorkspace.update({ where: { id: row.id }, data: { subjectIds: ids } });
      // A new name: the workspace's own (subjects keep theirs).
      const renamed = pick("rename")[0];
      if (row && renamed) await tx.novaWorkspace.update({ where: { id: row.id }, data: { title: renamed.title } });
      return ids;
    }, { timeout: 30_000, maxWait: 10_000 });
    const detail = await resourceDetail(platformChatId, profileId, row ? { workspaceId: row.id, subjectIds: [] } : { workspaceId: null, subjectIds }, now);
    // Items, not operations: two topics added in one go are two added.
    const count = (e: string) => ops.filter(o => o.effect === e).reduce((n, o) => n + (o.op === "add_topics" ? o.names.length : 1), 0);
    return { ok: true, detail, title: current.title, subjectIds, counts: { added: count("add"), changed: count("change"), removed: count("remove") } };
  } catch (err) {
    if (err instanceof RefusedError) return { ok: false, error: err.code, message: err.message };
    if (err instanceof StaleStructure || err instanceof TaskChanged || err instanceof DateChanged || err instanceof NoteChanged || (err as { code?: string } | null)?.code === "P2002" || (err as { code?: string } | null)?.code === "P2025") {
      return { ok: false, error: "changed", message: "Something here changed while this was being saved. Nothing was changed; ask Nova again." };
    }
    throw err;
  }
}

// The plan a workspace was built from, as stored with it (the history's
// snapshots read note text from it). null: none, or not theirs.
export async function workspacePlanOf(profileId: string, workspaceId: string | null): Promise<unknown> {
  if (!workspaceId) return null;
  return (await prisma.novaWorkspace.findFirst({ where: { id: workspaceId, profileId }, select: { plan: true } }))?.plan ?? null;
}

// ── Deleting what Nova made (Build with Nova, on confirmation) ────────────────
// Only what Nova made for a workspace goes: the tasks it made (and their
// steps), the notes it wrote that nobody has edited since, the dates it
// added, the topics it made that have no study behind them, and its
// subjects once nothing else is left in them and no other workspace holds
// them. What the learner wrote, edited, studied or keeps elsewhere stays,
// and is said. For subjects of theirs that no workspace made, deleting them
// is their subject removal: topics with study keep the subject; their tasks
// and notes stay, unfiled.
//
// What Nova added later (through changes approved in Build with Nova) is
// recorded on the workspace's plan as it is applied (recordAdded), so it is
// known as Nova's too.

const low = (x: string) => x.trim().toLowerCase();
interface Added { topics: Array<{ subject: string; name: string }>; notes: string[]; dates: string[]; subjects: string[] }
const addedOf = (plan: unknown): Added => {
  const a = (plan as { nova?: { added?: Partial<Added> } } | null)?.nova?.added;
  return {
    topics: Array.isArray(a?.topics) ? a!.topics : [], notes: Array.isArray(a?.notes) ? a!.notes : [], dates: Array.isArray(a?.dates) ? a!.dates : [],
    subjects: Array.isArray(a?.subjects) ? a!.subjects : [],
  };
};

// What Nova made for a workspace, by name: from the plan it was built from
// and the changes since.
function madeBy(plan: unknown): { subjects: Set<string>; topics: Set<string>; notes: Set<string>; dates: Set<string> } {
  // An older record's plan is read into the current shape (milestones are topics there too).
  const p = readStoredPlan(plan);
  const written = p ? planWrites(p) : null;
  const added = addedOf(plan);
  return {
    subjects: new Set([...(written?.subjects ?? []).map(s => low(s.name)), ...added.subjects.map(low)]),
    topics: new Set([...(written?.subjects ?? []).flatMap(s => s.topics.map(t => `${low(s.name)}\n${low(t.name)}`)), ...added.topics.map(t => `${low(t.subject)}\n${low(t.name)}`)]),
    notes: new Set([...(written?.notes ?? []).map(n => low(n.title)), ...added.notes.map(low)]),
    dates: new Set([...(written?.dates ?? []).map(d => low(d.title)), ...added.dates.map(low)]),
  };
}

// whole: the learner chose to delete a whole map from the Knowledge Map, so its
// subjects, topics and dates go whoever made them. What is never taken with it:
// a topic with recorded study (and so the subject holding it), and notes and
// tasks they wrote, which stay, filed under nothing.
// keep (clearing a map): these subjects stay, emptied of everything above, and
// the learner's own notes, tasks and saved pages in them are unfiled, as when
// their subject goes; the workspace record stays too.
//
// whole (1 Dec, the cascade): everything in the map goes, studied and
// archived topics too, into one Recently deleted item; sessions are never
// touched (they keep the topic's name and come back linked on restore), and
// notes stay unfiled or go too (notes: "delete", copied whole into the trash).
export type NotesChoice = "keep" | "delete";

export async function deletionScope(platformChatId: string, profileId: string, ref: Pick<ResourceRef, "workspaceId" | "subjectIds">, now = new Date(), opts: { whole?: boolean; keep?: string[]; notes?: NotesChoice } = {}): Promise<DeletionScope | null> {
  const whole = opts.whole === true;
  const dropNotes = whole && opts.notes === "delete";
  const keep = new Set(opts.keep ?? []);
  const clears: string[] = [];
  const row = ref.workspaceId ? await prisma.novaWorkspace.findFirst({ where: { id: ref.workspaceId, profileId }, select: { id: true, title: true, clientKey: true, plan: true, subjectIds: true } }) : null;
  if (ref.workspaceId && !row) return null;
  const detail = await resourceDetail(platformChatId, profileId, ref, now);
  if (!detail) return null;
  const [studied, others] = await Promise.all([
    studiedTopicIds(profileId),
    prisma.novaWorkspace.findMany({ where: { profileId, ...(row ? { id: { not: row.id } } : {}) }, select: { title: true, subjectIds: true } }),
  ]);
  const keeps: string[] = [];
  // An archived topic keeps its history, and a subject can't go from under it.
  const withArchived = await subjectsWithArchivedTopics(detail.subjects.map(s => s.id));

  let tasks: DeletionScope["removes"]["tasks"] = [], notes: DeletionScope["removes"]["notes"] = [], dates: DeletionScope["removes"]["dates"] = [], topics: DeletionScope["removes"]["topics"] = [];
  let made: ReturnType<typeof madeBy> | null = null;
  let lifts: string[] = [];
  if (row) {
    made = madeBy(row.plan);
    const under = await tasksMadeUnder(profileId, `ws:${row.clientKey}:`);
    // A step the learner added under one of Nova's tasks is theirs: lifted out, kept.
    const yours = under.filter(t => !t.made);
    const madeIds = new Set(under.filter(t => t.made).map(t => t.id));
    lifts = yours.filter(t => t.parentId !== null && madeIds.has(t.parentId)).map(t => t.id);
    tasks = under.filter(t => t.made).map(t => ({ id: t.id, name: t.title, done: t.status === "done", step: t.parentId !== null }));
    if (yours.length) keeps.push(`${yours.length} step${yours.length === 1 ? "" : "s"} you added under its tasks, as tasks of your own`);
    notes = (await untouchedNotesIn(profileId, detail.subjects.map(s => s.id), [...made.notes])).map(n => ({ id: n.id, name: n.title }));
    dates = detail.dates.filter(d => whole || made!.dates.has(low(d.title))).map(d => ({ id: d.id, name: `${d.title} (${d.day})` }));
    topics = detail.subjects.flatMap(s => s.topics.filter(t => (whole || made!.topics.has(`${low(s.name)}\n${low(t.name)}`)) && (whole || !studied.has(t.id))).map(t => ({ id: t.id, name: t.name })));
  } else {
    // Subjects of theirs, asked away: the subjects with their unstudied topics and their dates.
    dates = detail.dates.map(d => ({ id: d.id, name: `${d.title} (${d.day})` }));
    topics = detail.subjects.flatMap(s => s.topics.filter(t => whole || !studied.has(t.id)).map(t => ({ id: t.id, name: t.name })));
  }
  // A whole map takes its archived topics too (they are not on the map).
  const archived = whole ? await archivedTopicsIn(detail.subjects.map(s => s.id)) : [];
  if (whole) topics = [...topics, ...archived.map(t => ({ id: t.id, name: t.name }))];
  // A topic goes only with everything inside it: one that keeps a topic of
  // the learner's (or one with study) inside it stays, and goes after them.
  for (let settled = false; !settled;) {
    settled = true;
    const going = new Set(topics.map(t => t.id));
    for (const s of detail.subjects) for (const t of s.topics) {
      if (!going.has(t.id)) continue;
      if (s.topics.some(x => x.parentId === t.id && !going.has(x.id))) { topics = topics.filter(x => x.id !== t.id); settled = false; }
    }
  }
  const parentOf = new Map<string, string | null>([...detail.subjects.flatMap(s => s.topics.map(t => [t.id, t.parentId ?? null] as const)), ...archived.map(t => [t.id, t.parentId] as const)]);
  const depthOf = (id: string) => { let d = 0; for (let at = parentOf.get(id) ?? null; at && d < 12; d++) at = parentOf.get(at) ?? null; return d; };
  topics = [...topics].sort((a, b) => depthOf(b.id) - depthOf(a.id));
  const goingTopics = new Set(topics.map(t => t.id));
  const goingTasks = new Set(tasks.map(t => t.id));
  const goingNotes = new Set(notes.map(n => n.id));
  const goingDates = new Set(dates.map(d => d.id));
  const subjects: DeletionScope["removes"]["subjects"] = [];
  for (const s of detail.subjects) {
    const elsewhere = others.find(w => w.subjectIds.includes(s.id));
    const studiedHere = s.topics.filter(t => studied.has(t.id));
    const topicsLeft = s.topics.filter(t => !goingTopics.has(t.id));
    const tasksLeft = detail.tasks.filter(t => t.subjectId === s.id && !goingTasks.has(t.id));
    const notesLeft = detail.notes.filter(n => n.subjectId === s.id && !goingNotes.has(n.id));
    const datesLeft = detail.dates.filter(d => d.subjectId === s.id && !goingDates.has(d.id));
    if (keep.has(s.id)) {
      // The map itself stays, emptied.
      clears.push(s.id);
      if (studiedHere.length && !whole) keeps.push(`In ${s.name}: ${studiedHere.slice(0, 2).map(t => t.name).join(", ")}${studiedHere.length > 2 ? ` and ${studiedHere.length - 2} more` : ""}, because you've studied ${studiedHere.length === 1 ? "it" : "them"}`);
      if (tasksLeft.length || (notesLeft.length && !dropNotes)) keeps.push(`Your ${[tasksLeft.length && `${tasksLeft.length} task${tasksLeft.length === 1 ? "" : "s"}`, !dropNotes && notesLeft.length && `${notesLeft.length} note${notesLeft.length === 1 ? "" : "s"}`].filter(Boolean).join(" and ")} in ${s.name}, unfiled`);
      continue;
    }
    if (studiedHere.length && !whole) keeps.push(`${s.name}, because you've studied ${studiedHere.slice(0, 2).map(t => t.name).join(", ")}`);
    else if (withArchived.has(s.id) && !whole) keeps.push(`${s.name}, because it holds archived topics and their history`);
    else if (elsewhere && !whole) keeps.push(`${s.name}, which ${elsewhere.title} also uses`);
    else if (row && !whole && !made!.subjects.has(low(s.name))) keeps.push(`${s.name}: it was yours before this workspace`);
    else if (row && !whole && (topicsLeft.length || tasksLeft.length || notesLeft.length || datesLeft.length)) {
      keeps.push(`${s.name}, with what you added to it yourself (${[topicsLeft.length && `${topicsLeft.length} topic${topicsLeft.length === 1 ? "" : "s"}`, tasksLeft.length && `${tasksLeft.length} task${tasksLeft.length === 1 ? "" : "s"}`, notesLeft.length && `${notesLeft.length} note${notesLeft.length === 1 ? "" : "s"}`].filter(Boolean).join(", ") || "its dates"})`);
    } else {
      subjects.push({ id: s.id, name: s.name });
      if ((!row || whole) && (tasksLeft.length || (notesLeft.length && !dropNotes))) keeps.push(`Your ${[tasksLeft.length && `${tasksLeft.length} task${tasksLeft.length === 1 ? "" : "s"}`, !dropNotes && notesLeft.length && `${notesLeft.length} note${notesLeft.length === 1 ? "" : "s"}`].filter(Boolean).join(" and ")} in ${s.name}, unfiled`);
    }
  }
  if (row && !whole) {
    const yourNotes = detail.notes.filter(n => !goingNotes.has(n.id)).length;
    if (yourNotes) keeps.push(`${yourNotes} note${yourNotes === 1 ? "" : "s"} you wrote or edited`);
  }
  const removes = { subjects, topics, tasks, notes, dates };
  const fingerprint = [row?.id ?? "-", ...Object.values(removes).flatMap(list => list.map(x => x.id)).sort(), "|", ...lifts, "|clear", ...clears].join(",");
  // The whole tree in numbers and lines a learner recognises (1 Dec), for the
  // map's dialog and an assistant's approval page.
  let whole_: Pick<DeletionScope, "counts" | "tree" | "notesChoice"> = {};
  if (whole) {
    const filed = [...subjects.map(s => s.id), ...clears];
    const [noteRows, pages, sessions] = await Promise.all([
      listNoteTitlesIn(profileId, filed, 5_000),
      pagesFiledUnder(profileId, filed),
      filed.length ? prisma.novaStudySession.count({ where: { profileId, subjectId: { in: filed } } }) : Promise.resolve(0),
    ]);
    const going = new Set(subjects.map(s => s.id));
    const depth = (id: string) => { let d = 0; for (let at = detail.subjects.find(s => s.id === id)?.parentId ?? null; at && d < 12; d++) at = detail.subjects.find(s => s.id === at)?.parentId ?? null; return d; };
    whole_ = {
      notesChoice: dropNotes ? "delete" : "keep",
      counts: {
        subjects: subjects.length, topics: topics.length, studiedTopics: topics.filter(t => studied.has(t.id)).length,
        notes: noteRows.length, savedPages: pages, sessions,
        tasks: detail.tasks.filter(t => t.subjectId && filed.includes(t.subjectId) && !goingTasks.has(t.id)).length,
      },
      tree: detail.subjects.filter(s => going.has(s.id) || clears.includes(s.id)).map(s => ({
        name: s.name, depth: depth(s.id), topics: s.topics.length + archived.filter(t => t.subjectId === s.id).length, notes: noteRows.filter(n => n.subjectId === s.id).length,
      })).slice(0, 60),
    };
  }
  return { title: detail.title, workspaceId: row?.id ?? null, subjectIds: detail.subjects.map(s => s.id), ...(keep.size ? { clears } : {}), removes, lifts, keeps: keeps.slice(0, 8), fingerprint: fingerprintOf(fingerprint), ...whole_ };
}

const fingerprintOf = (text: string): string => {
  // A short, stable hash (FNV-1a), only to tell "the same scope" from "a changed one".
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
};

export type DeleteResult =
  | { ok: true; scope: DeletionScope; trashId?: string | null; unlinkedBlocks?: Array<{ day: string; title: string; removed: boolean }> }
  | { ok: false; error: "not_found" | "changed"; message: string };

type TxClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type JsonInput = object;
// takesNotes: the before hook has taken scope.removes.notes itself (into the trash).
type DeleteHooks = { before?: (tx: TxClient, scope: DeletionScope) => Promise<void>; after?: (tx: TxClient, scope: DeletionScope) => Promise<void>; takesNotes?: boolean };

export async function deleteResource(platformChatId: string, input: { ref: Pick<ResourceRef, "workspaceId" | "subjectIds">; fingerprint: string; whole?: boolean; keep?: string[]; notes?: NotesChoice }, now = new Date(), hooks: DeleteHooks = {}): Promise<DeleteResult> {
  const ensured = await ensureSetupProfile(platformChatId);
  if (!ensured) return { ok: false, error: "not_found", message: "Finish setting up with Nova first." };
  const { profileId } = ensured;
  const scope = await deletionScope(platformChatId, profileId, input.ref, now, { whole: input.whole, keep: input.keep, notes: input.notes });
  if (!scope) return { ok: false, error: "not_found", message: "That isn't in your Kivo any more, so there's nothing to delete." };
  // Unfiled: what is in a subject that goes, and (clearing) in one emptied.
  const unfile = [...scope.removes.subjects.map(s => s.id), ...(scope.clears ?? [])];
  if (scope.fingerprint !== input.fingerprint) return { ok: false, error: "changed", message: "What this would delete changed since it was shown. Nothing was deleted; here is what it would delete now." };
  const structure = await loadStudyStructure(profileId);
  const going = new Set(scope.removes.subjects.map(s => s.id));
  const edits: StudyEdit[] = [
    ...scope.removes.topics.map(t => ({ op: "remove_topic" as const, topicId: t.id })),
    ...[...going].map(subjectId => ({ op: "remove_subject" as const, subjectId })),
  ];
  // A whole map takes its studied topics (their history is kept in the trash first).
  const checkable = { ...structure, subjects: structure.subjects.map(x => ({ ...(going.has(x.id) ? { ...x, dates: 0 } : x), topics: input.whole ? x.topics.map(t => ({ ...t, hasHistory: false })) : x.topics })) };
  if (checkStudyEdits(checkable, edits).issues.length > 0) return { ok: false, error: "changed", message: "Your subjects changed since this was shown. Nothing was deleted; look at it again." };
  try {
    await prisma.$transaction(async tx => {
      if (hooks.before) await hooks.before(tx, scope);
      // The learner's own steps first come out from under what goes.
      await liftStepsIn(tx, profileId, scope.lifts);
      await removeTasksIn(tx, profileId, scope.removes.tasks.map(t => t.id));
      if (!hooks.takesNotes && !(await removeNotesIn(tx, profileId, scope.removes.notes.map(n => n.id)))) throw new NoteChanged();
      await removeDatesIn(tx, profileId, scope.removes.dates.map(d => d.id));
      await unfileDatesIn(tx, profileId, [...going]);
      // What stays of the learner's own (notes, tasks, saved pages) is filed
      // under nothing, topic name included, before its subject goes.
      await unfileNotesIn(tx, profileId, unfile);
      await unfileTasksIn(tx, profileId, unfile);
      await unfileResourcesIn(tx, profileId, unfile);
      await playStudyEditsIn(tx, profileId, edits, structure.version, { history: input.whole === true });
      // Clearing keeps the workspace record (its map stays, empty).
      if (scope.workspaceId && !scope.clears) await tx.novaWorkspace.deleteMany({ where: { id: scope.workspaceId, profileId } });
      if (hooks.after) await hooks.after(tx, scope);
    }, { timeout: 30_000, maxWait: 10_000 });
  } catch (err) {
    if (err instanceof StaleStructure || err instanceof TaskChanged || err instanceof DateChanged || err instanceof NoteChanged || (err as { code?: string } | null)?.code === "P2025") {
      return { ok: false, error: "changed", message: "Something here changed while it was being deleted. Nothing was deleted; look at it again." };
    }
    throw err;
  }
  return { ok: true, scope };
}

// ── Deleting a whole map, from the Knowledge Map ──────────────────────────────
// A workspace's map, or one subject with the subjects inside it, in one go
// instead of card by card. The same scope and the same one transaction as above:
// the page shows what goes (preview), and the server deletes exactly that, or
// nothing (its fingerprint). Ids are used only with the learner's own profile.
export type MapTarget = { workspaceId: string } | { subjectId: string };

// A whole map is its subjects and every subject inside them, as the map draws
// it (knowledge-map.ts): for a workspace too (20 Nov: before, a subject inside
// a workspace's subject was left behind, floating on its own, when its map was
// deleted, and stayed full when it was cleared).
async function refOfMap(profileId: string, target: MapTarget): Promise<Pick<ResourceRef, "workspaceId" | "subjectIds"> | null> {
  const all = await prisma.novaSubject.findMany({ where: { profileId }, select: { id: true, parentId: true } });
  const inside = (roots: string[]) => {
    const ids = [...roots];
    for (let i = 0; i < ids.length; i++) for (const s of all) if (s.parentId === ids[i] && !ids.includes(s.id)) ids.push(s.id);
    return ids;
  };
  if ("workspaceId" in target) {
    const row = await prisma.novaWorkspace.findFirst({ where: { id: target.workspaceId, profileId }, select: { subjectIds: true } });
    return { workspaceId: target.workspaceId, subjectIds: row ? inside(row.subjectIds.filter(id => all.some(s => s.id === id))) : [] };
  }
  if (!all.some(s => s.id === target.subjectId)) return null;
  return { workspaceId: null, subjectIds: inside([target.subjectId]) };
}

// Clearing a map keeps the map: a workspace's own subjects (and its record),
// or the subject itself; everything inside them goes as in a delete.
async function shellOf(profileId: string, target: MapTarget): Promise<string[]> {
  if ("subjectId" in target) return [target.subjectId];
  const row = await prisma.novaWorkspace.findFirst({ where: { id: target.workspaceId, profileId }, select: { subjectIds: true } });
  return row?.subjectIds ?? [];
}

export type MapDeleteMode = "delete" | "clear";

export async function previewMapDeletion(platformChatId: string, profileId: string, target: MapTarget, mode: MapDeleteMode = "delete", notes: NotesChoice = "keep"): Promise<DeletionScope | null> {
  const ref = await refOfMap(profileId, target);
  if (!ref) return null;
  return deletionScope(platformChatId, profileId, ref, new Date(), { whole: true, notes, ...(mode === "clear" ? { keep: await shellOf(profileId, target) } : {}) });
}

// The delete keeps a copy in the trash (knowledge-trash.ts), and every other
// workspace that listed a deleted subject stops listing it; one left with no
// subjects goes too, into the same trash item. All in the delete's one transaction.
export async function deleteMap(platformChatId: string, profileId: string, target: MapTarget, fingerprint: string, now = new Date(), mode: MapDeleteMode = "delete", notes: NotesChoice = "keep"): Promise<DeleteResult> {
  const ref = await refOfMap(profileId, target);
  if (!ref) return { ok: false, error: "not_found", message: "That isn't in your Kivo any more, so there's nothing to delete." };
  let copy: Omit<TrashSnapshot, "workspaces"> | null = null;
  let extra: Pick<TrashSnapshot, "deletedNotes" | "history" | "flowLinks"> = {};
  let unlinked: NonNullable<TrashSnapshot["flowLinks"]> = [];
  const workspaces: TrashSnapshot["workspaces"] = [];
  const keep = mode === "clear" ? await shellOf(profileId, target) : undefined;
  let trashId: string | null = null;
  const result = await deleteResource(platformChatId, { ref, fingerprint, whole: true, keep, notes }, now, {
    takesNotes: true,
    before: async (tx, scope) => {
      const going = scope.removes.subjects.map(s => s.id);
      const filedUnder = [...going, ...(scope.clears ?? [])];
      const topicIds = scope.removes.topics.map(t => t.id);
      copy = await snapshotIn(tx, profileId, { subjectIds: going, topicIds, dateIds: scope.removes.dates.map(d => d.id), filedUnder });
      // Kept whole in the same item: the history of studied topics, and every
      // note that goes (Nova's untouched ones always; the learner's when chosen).
      const noteIds = [...scope.removes.notes.map(n => n.id), ...(notes === "delete" ? (await noteFilingIn(tx, profileId, filedUnder)).map(n => n.id) : [])];
      const [history, taken] = [await masteryHistoryIn(tx, topicIds), await takeNotesIn(tx, profileId, noteIds)];
      if (taken.length < scope.removes.notes.length) throw new NoteChanged();
      // A day's block on one of its topics stays, as a plain focus item (2 Dec).
      unlinked = await unlinkTopicsIn(tx, profileId, topicIds, now);
      extra = { ...(history.length ? { history } : {}), ...(taken.length ? { deletedNotes: taken as unknown as Array<Record<string, unknown>> } : {}), ...(unlinked.length ? { flowLinks: unlinked } : {}) };
      const touched = await tx.novaWorkspace.findMany({ where: { profileId, OR: [{ subjectIds: { hasSome: going.length ? going : ["-"] } }, ...(scope.workspaceId ? [{ id: scope.workspaceId }] : [])] } });
      for (const w of touched) workspaces.push({ id: w.id, removed: w.id === scope.workspaceId && !scope.clears, row: w as unknown as Record<string, unknown>, subjectIds: w.subjectIds });
    },
    after: async (tx, scope) => {
      const going = new Set(scope.removes.subjects.map(s => s.id));
      for (const w of workspaces) {
        if (w.removed) continue;
        const left = w.subjectIds.filter(id => !going.has(id));
        if (left.length === 0) { await tx.novaWorkspace.deleteMany({ where: { id: w.id, profileId } }); w.removed = true; }
        else if (left.length !== w.subjectIds.length) await tx.novaWorkspace.updateMany({ where: { id: w.id, profileId }, data: { subjectIds: left } });
      }
      const kept = workspaces.map(w => ({ ...w, row: w.removed ? w.row : null }));
      // A subject's map is named by the subject (gone with it, or, cleared, still there).
      const named = "subjectId" in target
        ? (copy!.subjects.find(x => x.id === target.subjectId)?.name as string | undefined) ?? (await tx.novaSubject.findFirst({ where: { id: target.subjectId, profileId }, select: { name: true } }))?.name
        : undefined;
      const title = named ?? scope.title;
      trashId = await trashIn(tx, profileId, { kind: "workspaceId" in target ? "workspace" : "subject", title: scope.clears ? `${title} (cleared)` : title, snapshot: { ...copy!, workspaces: kept, ...extra } }, now);
    },
  });
  return result.ok ? { ...result, trashId, unlinkedBlocks: unlinked.map(l => ({ day: l.day, title: l.title, removed: l.removed === true })) } : result;
}

export const listDeletedKnowledge = (profileId: string) => listTrash(profileId);
export type { TrashItem };

// renamed: names taken since, so it came back under another; left: topics
// whose subject is gone, which could not come back.
export type RestoreResult = { ok: true; title: string; renamed: string[]; left: string[] } | { ok: false; error: "not_found"; message: string };

// Puts one deleted map or subject back, with the same ids, and the workspace
// records it took with it. Nova sees it again because it is active again.
export async function restoreKnowledge(profileId: string, trashId: string, now = new Date()): Promise<RestoreResult> {
  try {
    return await prisma.$transaction(async tx => {
      const { title, snapshot } = await claimIn(tx, profileId, trashId, now);
      if (snapshot.note) { await putNoteCopyBackIn(tx, profileId, snapshot.note); return { ok: true as const, title, renamed: [], left: [] }; }
      const { renamed, left } = await putBackIn(tx, profileId, snapshot);
      // A whole map's notes and its topics' history (1 Dec), after the subjects and topics they hang on.
      for (const n of snapshot.deletedNotes ?? []) await putNoteCopyBackIn(tx, profileId, n);
      if (snapshot.history?.length) await putMasteryHistoryBackIn(tx, profileId, snapshot.history, new Set(snapshot.topics.map(t => t.id as string)));
      if (snapshot.flowLinks?.length) await relinkTopicsIn(tx, profileId, snapshot.flowLinks);
      const back = new Set(snapshot.subjects.map(s => s.id as string));
      for (const w of snapshot.workspaces) {
        const ids = w.subjectIds.filter(id => back.has(id));
        if (w.removed && w.row) {
          const r = w.row;
          const taken = await tx.novaWorkspace.findFirst({ where: { profileId, clientKey: r.clientKey as string }, select: { id: true } });
          const exists = await tx.novaWorkspace.findFirst({ where: { id: w.id }, select: { id: true } });
          if (exists) continue;
          await tx.novaWorkspace.create({ data: {
            id: w.id, profileId, kind: r.kind as string, templateId: (r.templateId as string | null) ?? null, templateVersion: (r.templateVersion as number | null) ?? null,
            title: r.title as string, summary: (r.summary as string | null) ?? null, plan: (r.plan ?? {}) as JsonInput,
            sources: (r.sources ?? undefined) as JsonInput | undefined, subjectIds: (r.subjectIds as string[]).filter(id => back.has(id)),
            clientKey: taken ? `${r.clientKey as string}-restored-${now.getTime().toString(36)}` : r.clientKey as string, createdAt: new Date(r.createdAt as string),
          } });
        } else {
          const row = await tx.novaWorkspace.findFirst({ where: { id: w.id, profileId }, select: { subjectIds: true } });
          if (row) await tx.novaWorkspace.updateMany({ where: { id: w.id, profileId }, data: { subjectIds: [...new Set([...row.subjectIds, ...ids])] } });
        }
      }
      return { ok: true as const, title, renamed, left };
    }, { timeout: 30_000, maxWait: 10_000 });
  } catch (err) {
    if (err instanceof TrashGone) return { ok: false, error: "not_found", message: "That isn't in Recently deleted any more. It may have been restored already." };
    throw err;
  }
}

// What Nova added to a workspace through an approved change, recorded on
// its plan so that it is known as Nova's (deletionScope).
async function recordAdded(tx: Pick<typeof prisma, "novaWorkspace">, workspaceId: string, ops: ChangeOp[], subjectName: (id: string | null) => string | null): Promise<void> {
  const row = await tx.novaWorkspace.findUnique({ where: { id: workspaceId }, select: { plan: true } });
  if (!row) return;
  const added = addedOf(row.plan);
  for (const o of ops) {
    if (o.op === "add_topics") for (const name of o.names) added.topics.push({ subject: subjectName(o.subjectId) ?? "", name });
    if (o.op === "add_subject") { added.subjects.push(o.name); for (const name of o.topics) added.topics.push({ subject: o.name, name }); }
    if (o.op === "add_note") added.notes.push(o.title);
    if (o.op === "add_date") added.dates.push(o.title);
  }
  const plan = { ...(row.plan as object), nova: { added } };
  await tx.novaWorkspace.update({ where: { id: workspaceId }, data: { plan: plan as object } });
}

// Removing a workspace removes its record only. Its subjects, topics, notes
// and tasks are the learner's and stay; they are edited where they live.
export async function removeWorkspace(profileId: string, id: string): Promise<boolean> {
  return (await prisma.novaWorkspace.deleteMany({ where: { id, profileId } })).count === 1;
}
