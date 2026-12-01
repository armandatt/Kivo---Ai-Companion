// ─── Today's flow: the learner's own list for the day ────────────────────────
// The only reader and writer of NovaDayFlow. The rules are day-flow-rules.ts
// (pure); this file reads what they need, checks every reference against the
// learner's own records, and writes the result.
//
//   - The day is the server's: the learner's calendar day in their zone.
//     Nothing from the request names a learner, a profile or a day.
//   - Reading writes nothing. With no flow saved for today, Nova's draft is
//     worked out from the record (tasks due, the planner's blocks) on every
//     read and named by a fingerprint of its items, like a recovery proposal;
//     taking it is a write that checks the fingerprint is still the one shown.
//     A saved flow is never replaced by a draft.
//   - Every change is made against the version it was read at; a change to a
//     newer version is refused (stale) with the flow as it now stands.
//     Several operations apply together or not at all.
//   - Items name tasks and topics by id, each checked to be the learner's own.
//     Nothing here writes a task, a topic, a session, an exam or the roadmap:
//     removing an item leaves its task as it is, "done for today" is not the
//     task's status, and a time for today is not the task's estimate.
//   - Starting a focus session from an item goes through the one session
//     command (session.ts) and records the session on the item.
//   - Undo puts back the state before the last change (FLOW_UNDO_MAX kept).

import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@repo/db/client";
import { dayKey, localHour, localMinute, resolveTimezone } from "../engines/learner-calendar";
import { getAllTopicMasteries } from "../engines/knowledge-engine";
import { listTasks, updateTask } from "./tasks";
import { listWorkspaces } from "./workspaces";
import { loadNovaToday } from "./today";
import { runNovaSessionCommand } from "./session";
import { applyFlowOps, draftFrom, ordered, planPicks, wantMore, type FlowState, type PlanPick, type Resolved, type TopicSignal } from "./day-flow-rules";
import { effectiveTopicStatus } from "./topic-status";
import { recentNoteActivity } from "./notes";
import {
  FLOW_OPS_MAX, FLOW_UNDO_MAX,
  type DayFlowResponse, type FlowCandidate, type FlowDraft, type FlowItem, type FlowItemView, type FlowOp, type FlowView, type NewFlowItem, type NovaDayView,
} from "./day-flow.types";
import type { NovaTaskItem } from "./tasks.types";
import type { NovaTodayReady } from "./today.types";

type Refusal = Extract<DayFlowResponse, { ok: false }>;
const refuse = (error: Refusal["error"], message: string, flow?: NovaDayView): Refusal => ({ ok: false, error, message, ...(flow ? { flow } : {}) });

const newId = () => `f${randomUUID().split("-").join("").slice(0, 12)}`;

interface Row { id: string; day: string; intention: string | null; items: unknown; saved: boolean; view: string; history: unknown; version: number }

function readItems(raw: unknown): FlowItem[] {
  return Array.isArray(raw) ? raw.filter((x): x is FlowItem => !!x && typeof x === "object" && typeof (x as FlowItem).id === "string" && typeof (x as FlowItem).title === "string") : [];
}
function readHistory(raw: unknown): Array<{ items: FlowItem[]; intention: string | null }> {
  return Array.isArray(raw) ? raw.filter(h => h && typeof h === "object").map(h => ({ items: readItems((h as { items: unknown }).items), intention: typeof (h as { intention?: unknown }).intention === "string" ? (h as { intention: string }).intention : null })) : [];
}

async function learnerClock(profileId: string, now: Date): Promise<{ day: string; nowMinutes: number }> {
  const p = await prisma.novaAcademicProfile.findUnique({ where: { id: profileId }, select: { timezone: true } });
  const tz = resolveTimezone(p?.timezone ?? null);
  return { day: dayKey(now, tz), nowMinutes: localHour(now, tz) * 60 + localMinute(now, tz) };
}

// ── What the flow is made from ───────────────────────────────────────────────

interface Context {
  tasks:   Map<string, NovaTaskItem>;
  topics:  Map<string, { topicName: string; subjectName: string }>;
  blocks:  NovaTodayReady["alternatives"];
  budget:  number | null;
  activeSessionId: string | null;
  workspaceOf: (subjectName: string | null) => string | null;
  // Each topic's record, for filling a thin day (item 12, 28 Nov).
  signals: TopicSignal[];
}

const DAY_MS = 86_400_000;
// What the record says about each of the learner's topics: review due,
// mastery, status, the subject's next exam or dated item, the latest note.
async function topicSignals(profileId: string, masteries: Awaited<ReturnType<typeof getAllTopicMasteries>>, now: Date): Promise<TopicSignal[]> {
  if (!masteries.length) return [];
  const [rows, exams, notes] = await Promise.all([
    prisma.novaTopicMastery.findMany({ where: { id: { in: masteries.map(m => m.topicId) } }, select: { id: true, subjectId: true, status: true } }),
    prisma.novaExam.findMany({ where: { profileId, scheduledAt: { gte: new Date(now.getTime() - DAY_MS) } }, select: { subjectId: true, scheduledAt: true }, orderBy: { scheduledAt: "asc" } }),
    recentNoteActivity(profileId, new Date(now.getTime() - 14 * DAY_MS), 200),
  ]);
  const row = new Map(rows.map(r => [r.id, r]));
  const examIn = new Map<string, number>();
  for (const e of exams) if (e.subjectId && !examIn.has(e.subjectId)) examIn.set(e.subjectId, Math.max(0, Math.floor((e.scheduledAt.getTime() - now.getTime()) / DAY_MS)));
  const noted = new Map<string, number>();
  for (const n of notes) { if (!n.topicName) continue; const k = `${n.subjectId}\n${n.topicName!.toLowerCase()}`; if (!noted.has(k)) noted.set(k, Math.floor((now.getTime() - n.updatedAt.getTime()) / DAY_MS)); }
  return masteries.map(m => {
    const r = row.get(m.topicId);
    const studied = m.reviewCount > 0 || m.lastStudied !== null;
    return {
      topicId: m.topicId, topicName: m.topicName, subjectName: m.subjectName,
      reviewDue: m.reviewDueAt !== null && m.reviewDueAt.getTime() <= now.getTime(),
      mastery: m.masteryProbability, reviewCount: m.reviewCount,
      status: effectiveTopicStatus(r?.status ?? null, studied),
      examInDays: r ? examIn.get(r.subjectId) ?? null : null,
      notedDaysAgo: r ? noted.get(`${r.subjectId}\n${m.topicName.toLowerCase()}`) ?? null : null,
    };
  });
}

async function loadContext(profileId: string, platformChatId: string, now: Date): Promise<Context> {
  const [board, topics, today, workspaces] = await Promise.all([
    listTasks(profileId, { now }),
    getAllTopicMasteries(profileId, now),
    loadNovaToday(platformChatId, { now }).catch(() => null),
    listWorkspaces(profileId).catch(() => ({ status: "ready" as const, workspaces: [] })),
  ]);
  const ready = today && today.status === "ready" ? today as NovaTodayReady : null;
  const bySubject = new Map<string, string>();
  for (const w of workspaces.workspaces) for (const s of w.subjects) if (!bySubject.has(s.name.toLowerCase())) bySubject.set(s.name.toLowerCase(), w.title);
  return {
    tasks: new Map(board.tasks.map(t => [t.id, t])),
    topics: new Map(topics.map(t => [t.topicId, { topicName: t.topicName, subjectName: t.subjectName }])),
    blocks: ready ? [...(ready.recommendation ? [ready.recommendation] : []), ...ready.alternatives] : [],
    budget: ready ? ready.plan.budgetMinutes : null,
    activeSessionId: ready?.activeSession?.id ?? null,
    workspaceOf: s => (s ? bySubject.get(s.toLowerCase()) ?? null : null),
    signals: await topicSignals(profileId, topics, now).catch(() => []),
  };
}

function resolver(ctx: Context): (item: NewFlowItem) => Resolved | null {
  return item => {
    if (!item || typeof item !== "object") return null;
    if (item.kind === "task") {
      const t = typeof item.taskId === "string" ? ctx.tasks.get(item.taskId) : undefined;
      return t ? { kind: "task", taskId: t.id, topicId: null, title: t.title, subjectName: t.subjectName, topicName: t.topicName, minutes: t.estimatedMinutes } : null;
    }
    if (item.kind === "topic") {
      const t = typeof item.topicId === "string" ? ctx.topics.get(item.topicId) : undefined;
      if (!t) return null;
      const block = ctx.blocks.find(b => b.topicId === item.topicId);
      return { kind: "topic", taskId: null, topicId: item.topicId, title: t.topicName, subjectName: t.subjectName, topicName: t.topicName, minutes: block?.durationMinutes ?? null };
    }
    if (item.kind === "focus") {
      const title = typeof item.title === "string" ? item.title.trim() : "";
      if (!title) return null;
      // A focus item whose words ARE one of the learner's topics (exactly, any
      // case) is that topic: its session is filed on it and shows on the map
      // (bug batch 28 Nov, item 3: a copilot "focus" on "Startup Valuation"
      // started a session on no topic). Two topics of that name: left as words.
      const key = title.toLowerCase().replace(/\s+/g, " ");
      const same = [...ctx.topics.entries()].filter(([, t]) => t.topicName.toLowerCase().replace(/\s+/g, " ") === key);
      if (same.length === 1) {
        const [topicId, t] = same[0]!;
        const block = ctx.blocks.find(b => b.topicId === topicId);
        return { kind: "topic", taskId: null, topicId, title: t.topicName, subjectName: t.subjectName, topicName: t.topicName, minutes: block?.durationMinutes ?? null };
      }
      return { kind: "focus", taskId: null, topicId: null, title, subjectName: null, topicName: null, minutes: null };
    }
    return null;
  };
}

function draftOf(ctx: Context, now: Date): (FlowDraft & { id: string }) | null {
  // Ids that do not change between reads, so the draft shown is the draft taken.
  let n = 0;
  const draft = draftFrom({
    tasks: [...ctx.tasks.values()], blocks: ctx.blocks, budgetMinutes: ctx.budget, now: now.toISOString(), topics: ctx.signals,
  }, () => `d${++n}`);
  if (!draft) return null;
  const id = createHash("sha256").update(JSON.stringify(draft.items.map(i => [i.kind, i.taskId, i.topicId, i.minutes, i.status]))).digest("hex").slice(0, 16);
  return { ...draft, id };
}

function candidatesOf(ctx: Context, items: FlowItem[]): FlowCandidate[] {
  const inFlow = (kind: string, id: string) => items.some(i => (kind === "task" ? i.taskId === id : i.topicId === id));
  const due = (d: number | null) => (d === null ? null : d < 0 ? `overdue ${-d} day${d === -1 ? "" : "s"}` : d === 0 ? "due today" : d === 1 ? "due tomorrow" : `due in ${d} days`);
  const tasks: FlowCandidate[] = [...ctx.tasks.values()].filter(t => t.status !== "done" && !inFlow("task", t.id))
    .sort((a, b) => (a.dueInDays ?? 999) - (b.dueInDays ?? 999))
    .map(t => ({ kind: "task", id: t.id, title: t.title, subjectName: t.subjectName, topicName: t.topicName, minutes: t.estimatedMinutes, why: due(t.dueInDays), workspace: ctx.workspaceOf(t.subjectName) }));
  const planned = new Set(ctx.blocks.map(b => b.topicId));
  const topics: FlowCandidate[] = [...ctx.topics.entries()].filter(([id]) => !inFlow("topic", id))
    .sort(([a], [b]) => Number(planned.has(b)) - Number(planned.has(a)))
    .map(([id, t]) => {
      const block = ctx.blocks.find(b => b.topicId === id);
      return { kind: "topic", id, title: t.topicName, subjectName: t.subjectName, topicName: t.topicName, minutes: block?.durationMinutes ?? null, why: block ? `planned today: ${block.reasons[0] ?? block.activityType.replace("_", " ")}` : null, workspace: ctx.workspaceOf(t.subjectName) };
    });
  return [...tasks.slice(0, 60), ...topics.slice(0, 80)];
}

// Every session an item was focused in today, current one last, each once.
export const sessionIdsOf = (i: Pick<FlowItem, "sessionId" | "earlierSessionIds">): string[] =>
  [...new Set([...(i.earlierSessionIds ?? []), ...(i.sessionId ? [i.sessionId] : [])])];

// Time spent today: the sessions that have ended, added up. null: none has.
export function spentOn(i: Pick<FlowItem, "sessionId" | "earlierSessionIds">, sessions: Map<string, { status: string; minutes: number }>): number | null {
  let total = 0, any = false;
  for (const id of sessionIdsOf(i)) {
    const s = sessions.get(id);
    // Finished focus time only (bug batch 28 Nov, item 2): an open session is
    // not done yet, and an abandoned one was not study.
    if (!s || s.status !== "completed") continue;
    total += s.minutes; any = true;
  }
  return any ? total : null;
}

async function sessionsOf(profileId: string, items: FlowItem[]) {
  const ids = [...new Set(items.flatMap(sessionIdsOf))];
  if (!ids.length) return new Map<string, { status: string; minutes: number }>();
  const rows = await prisma.novaStudySession.findMany({ where: { profileId, id: { in: ids } }, select: { id: true, status: true, durationMinutes: true } });
  return new Map(rows.map(r => [r.id, { status: r.status, minutes: r.durationMinutes }]));
}

async function viewOf(profileId: string, row: Row | null, ctx: Context, clock: { day: string; nowMinutes: number }, now: Date): Promise<NovaDayView> {
  const items = ordered(readItems(row?.items));
  const sessions = await sessionsOf(profileId, items);
  const views: FlowItemView[] = items.map(i => {
    const task = i.taskId ? ctx.tasks.get(i.taskId) : undefined;
    const topic = i.topicId ? ctx.topics.get(i.topicId) : undefined;
    const block = i.topicId ? ctx.blocks.find(b => b.topicId === i.topicId) : undefined;
    const s = i.sessionId ? sessions.get(i.sessionId) : undefined;
    const open = s && (s.status === "in_progress" || s.status === "paused");
    return {
      ...i,
      // A task's title as it is now, renamed or not.
      title: task ? (i.title.endsWith(")") && i.title.startsWith(task.title) ? i.title : task.title) : i.title,
      ref: i.kind === "task" ? { status: task?.status ?? null, minutes: task?.estimatedMinutes ?? null, dueInDays: task?.dueInDays ?? null, gone: !task }
        : i.kind === "topic" ? { status: null, minutes: block?.durationMinutes ?? null, dueInDays: null, gone: !topic } : null,
      spentMinutes: spentOn(i, sessions),
      remainingMinutes: i.minutes ? Math.max(0, i.minutes - (spentOn(i, sessions) ?? 0)) : null,
      sessionEnded: i.status === "active" && !!i.sessionId && !open && i.sessionId !== ctx.activeSessionId,
    };
  });
  const saved = row?.saved === true;
  const draft = !saved && items.length === 0 ? draftOf(ctx, now) : null;
  return {
    status: "ready", day: clock.day, version: row?.version ?? 0, saved, intention: row?.intention ?? null,
    view: row?.view === "schedule" ? "schedule" : "list", items: views, draft,
    canUndo: readHistory(row?.history).length > 0,
    budgetMinutes: ctx.budget,
    plannedMinutes: views.filter(v => v.status === "planned" || v.status === "active").reduce((s, v) => s + (v.minutes ?? 0), 0),
    candidates: candidatesOf(ctx, items), activeSessionId: ctx.activeSessionId, nowMinutes: clock.nowMinutes,
  };
}

const SELECT = { id: true, day: true, intention: true, items: true, saved: true, view: true, history: true, version: true } as const;

export async function loadDayFlow(profileId: string, platformChatId: string, now = new Date()): Promise<NovaDayView> {
  const clock = await learnerClock(profileId, now);
  const [row, ctx] = await Promise.all([
    prisma.novaDayFlow.findUnique({ where: { profileId_day: { profileId, day: clock.day } }, select: SELECT }),
    loadContext(profileId, platformChatId, now),
  ]);
  return viewOf(profileId, row, ctx, clock, now);
}

// ── Writing ──────────────────────────────────────────────────────────────────

// Writes the next state only over the version it was read at. A first write
// for the day creates the row (a second create racing it is stale too).
async function write(profileId: string, day: string, row: Row | null, version: number, next: { items: FlowItem[]; intention: string | null; view?: FlowView; history?: Array<{ items: FlowItem[]; intention: string | null }> }): Promise<boolean> {
  const data = {
    items: next.items as unknown as object, intention: next.intention, saved: true,
    ...(next.view ? { view: next.view } : {}),
    ...(next.history ? { history: next.history as unknown as object } : {}),
  };
  if (!row) {
    if (version !== 0) return false;
    try { await prisma.novaDayFlow.create({ data: { profileId, day, ...data, version: 1 } }); return true; } catch { return false; }
  }
  const done = await prisma.novaDayFlow.updateMany({ where: { id: row.id, version }, data: { ...data, version: { increment: 1 } } });
  return done.count === 1;
}

interface Changing { profileId: string; platformChatId: string; version: unknown; now?: Date }

async function begin(input: Changing) {
  const now = input.now ?? new Date();
  const clock = await learnerClock(input.profileId, now);
  const [row, ctx] = await Promise.all([
    prisma.novaDayFlow.findUnique({ where: { profileId_day: { profileId: input.profileId, day: clock.day } }, select: SELECT }),
    loadContext(input.profileId, input.platformChatId, now),
  ]);
  const current = row?.version ?? 0;
  const version = typeof input.version === "number" && Number.isInteger(input.version) ? input.version : -1;
  return { now, clock, row, ctx, current, version, stale: version !== current };
}

const stale = async (profileId: string, ctx: Context, clock: { day: string; nowMinutes: number }, now: Date) => {
  const row = await prisma.novaDayFlow.findUnique({ where: { profileId_day: { profileId, day: clock.day } }, select: SELECT });
  return refuse("stale", "Today's flow changed in another tab or by Nova a moment ago. Here it is as it now stands.", await viewOf(profileId, row, ctx, clock, now));
};

// Operations on today's flow, from the learner (the page) or Nova (the
// copilot, after its reading is checked). All or none.
export async function changeDayFlow(input: Changing & { ops: unknown; by: "learner" | "nova" }): Promise<DayFlowResponse & { touched?: string[] }> {
  if (!Array.isArray(input.ops) || input.ops.length === 0 || input.ops.length > FLOW_OPS_MAX) return refuse("invalid", "That isn't a change Today can make.");
  const b = await begin(input);
  if (b.stale) return stale(input.profileId, b.ctx, b.clock, b.now);
  const state: FlowState = { items: readItems(b.row?.items), intention: b.row?.intention ?? null };
  const applied = applyFlowOps(state, input.ops as FlowOp[], { resolve: resolver(b.ctx), newId, by: input.by });
  if (!applied.ok) return refuse("invalid", applied.message, await viewOf(input.profileId, b.row, b.ctx, b.clock, b.now));
  const history = [...readHistory(b.row?.history), state].slice(-FLOW_UNDO_MAX);
  if (!await write(input.profileId, b.clock.day, b.row, b.version, { items: applied.state.items, intention: applied.state.intention, history })) return stale(input.profileId, b.ctx, b.clock, b.now);
  const flow = await loadDayFlow(input.profileId, input.platformChatId, b.now);
  return { ok: true, flow, changed: applied.changed, message: applied.changed.join(" "), touched: applied.touched };
}

// What operations would do to today's flow, worked out by the same rules and
// reference checks as changeDayFlow, written nowhere: how Nova's proposal is
// shown before the learner says yes. The ids of added items are the
// preview's own; applying makes new ones.
export async function previewDayFlow(input: Changing & { ops: unknown; by: "learner" | "nova" }): Promise<
  | { ok: true; before: FlowItem[]; after: FlowItem[]; changed: string[]; touched: string[]; budgetMinutes: number | null; intention: string | null }
  | Refusal
> {
  if (!Array.isArray(input.ops) || input.ops.length === 0 || input.ops.length > FLOW_OPS_MAX) return refuse("invalid", "That isn't a change Today can make.");
  const b = await begin(input);
  if (b.stale) return stale(input.profileId, b.ctx, b.clock, b.now);
  const state: FlowState = { items: readItems(b.row?.items), intention: b.row?.intention ?? null };
  const applied = applyFlowOps(state, input.ops as FlowOp[], { resolve: resolver(b.ctx), newId, by: input.by });
  if (!applied.ok) return refuse("invalid", applied.message);
  return { ok: true, before: ordered(state.items), after: ordered(applied.state.items), changed: applied.changed, touched: applied.touched, budgetMinutes: b.ctx.budget, intention: applied.state.intention };
}

// Nova's draft, taken as the day's flow: only when today has no flow saved,
// and only the draft the learner saw (its fingerprint).
export async function acceptDraft(input: Changing & { draftId: unknown }): Promise<DayFlowResponse> {
  const b = await begin(input);
  if (b.stale) return stale(input.profileId, b.ctx, b.clock, b.now);
  if (b.row?.saved && readItems(b.row.items).length) return refuse("invalid", "Today already has a flow. Nova's draft never replaces it.", await viewOf(input.profileId, b.row, b.ctx, b.clock, b.now));
  const draft = draftOf(b.ctx, b.now);
  if (!draft || draft.id !== input.draftId) return refuse("stale", "Your tasks or plan changed since Nova drafted this. Here is the draft as it now stands.", await viewOf(input.profileId, b.row, b.ctx, b.clock, b.now));
  const items = draft.items.map(i => ({ ...i, id: newId() }));
  if (!await write(input.profileId, b.clock.day, b.row, b.version, { items, intention: b.row?.intention ?? null, history: [...readHistory(b.row?.history), { items: [], intention: b.row?.intention ?? null }].slice(-FLOW_UNDO_MAX) })) return stale(input.profileId, b.ctx, b.clock, b.now);
  return { ok: true, flow: await loadDayFlow(input.profileId, input.platformChatId, b.now), changed: ["Took Nova's draft as today's flow."], message: "Took Nova's draft as today's flow. Change anything in it." };
}

export async function undoDayFlow(input: Changing): Promise<DayFlowResponse> {
  const b = await begin(input);
  if (b.stale) return stale(input.profileId, b.ctx, b.clock, b.now);
  const history = readHistory(b.row?.history);
  const last = history.pop();
  if (!b.row || !last) return refuse("invalid", "There is nothing to undo today.");
  if (!await write(input.profileId, b.clock.day, b.row, b.version, { items: last.items, intention: last.intention, history })) return stale(input.profileId, b.ctx, b.clock, b.now);
  return { ok: true, flow: await loadDayFlow(input.profileId, input.platformChatId, b.now), changed: ["Undone."], message: "Undone: today's flow is as it was before that change." };
}

export async function setDayView(input: Changing & { view: unknown }): Promise<DayFlowResponse> {
  if (input.view !== "list" && input.view !== "schedule") return refuse("invalid", "That isn't a view.");
  const b = await begin(input);
  if (b.stale) return stale(input.profileId, b.ctx, b.clock, b.now);
  const items = readItems(b.row?.items);
  if (!await write(input.profileId, b.clock.day, b.row, b.version, { items, intention: b.row?.intention ?? null, view: input.view })) return stale(input.profileId, b.ctx, b.clock, b.now);
  return { ok: true, flow: await loadDayFlow(input.profileId, input.platformChatId, b.now), changed: [], message: null };
}

// ── The learner says the task is finished ───────────────────────────────────
// After a session, "Task finished" on the item: the learner's own tick, not
// the timer's. A session reaching zero completes nothing (focus durations in
// CLAUDE.md), and "done for today" alone is not the task's status. This is the
// one step that does both, on the learner's word: the task is marked done
// through tasks.ts (entering done stamps it once, so a repeat writes nothing
// new), then the item is done for today. If the flow changed meanwhile it is
// read again once; the task is done either way, and the reply says what was
// saved, never more.
export async function finishItemTask(input: Changing & { itemId: unknown }): Promise<DayFlowResponse> {
  const now = input.now ?? new Date();
  const first = await loadDayFlow(input.profileId, input.platformChatId, now);
  const item = first.items.find(i => i.id === input.itemId);
  if (!item) return refuse("not_found", "That item isn't in today's flow any more.", first);
  if (item.kind !== "task" || !item.taskId) return refuse("invalid", "Only a task can be marked finished. Use Done for today instead.", first);
  const task = await updateTask(input.profileId, item.taskId, { status: "done" }, { now });
  if (!task.ok) return refuse(task.error === "not_found" ? "not_found" : "failed", task.error === "not_found" ? "That task doesn't exist any more." : "The task couldn't be marked done. Nothing changed; try again.", first);
  for (let attempt = 0; attempt < 2; attempt++) {
    const flow = attempt === 0 ? first : await loadDayFlow(input.profileId, input.platformChatId, now);
    const still = flow.items.find(i => i.id === item.id);
    if (!still || still.status === "done") return { ok: true, flow, changed: [`${item.title} is done.`], message: null };
    const res = await changeDayFlow({ profileId: input.profileId, platformChatId: input.platformChatId, version: flow.version, ops: [{ op: "set_status", id: item.id, status: "done" }], by: "learner", now });
    if (res.ok) return { ...res, changed: [`${item.title} is done.`] };
    if (res.error !== "stale") break;
  }
  const flow = await loadDayFlow(input.profileId, input.platformChatId, now);
  return { ok: true, flow, changed: [`${item.title} is done on your board.`], message: "The task is marked done; today's flow changed meanwhile, so tick it there too." };
}

// ── For reminders (Telegram launch, 28 Nov) ──────────────────────────────────

// The items a learner saved for a day, as stored, and whether they saved a
// flow at all. Read-only: what plan notifications are scheduled from.
export async function savedItemsOn(profileId: string, day: string): Promise<{ saved: boolean; items: FlowItem[] }> {
  const row = await prisma.novaDayFlow.findUnique({ where: { profileId_day: { profileId, day } }, select: SELECT });
  return { saved: !!row && (row as { saved?: boolean }).saved !== false, items: readItems(row?.items) };
}

// ── Focus on an item ─────────────────────────────────────────────────────────

// The item, now focused in this session; a session started on it before
// is kept among the earlier ones.
export function withSession(i: FlowItem, sessionId: string): FlowItem {
  const earlier = i.sessionId && i.sessionId !== sessionId ? [...(i.earlierSessionIds ?? []), i.sessionId] : i.earlierSessionIds ?? [];
  // Study more on an item already done keeps it done (29 Nov): the extra
  // minutes still count for its topic.
  return { ...i, status: i.status === "done" ? "done" : "active", sessionId, ...(earlier.length ? { earlierSessionIds: [...new Set(earlier)].slice(-20) } : {}) };
}

// minutes: a length for this session only (the item's time for today and the
// task's estimate are left as they are); 0: no time limit.
export async function startFocus(input: Changing & { itemId: unknown; minutes: unknown; surface?: "web" | "telegram" }): Promise<DayFlowResponse & { started?: boolean }> {
  const b = await begin(input);
  if (b.stale) return stale(input.profileId, b.ctx, b.clock, b.now);
  const items = readItems(b.row?.items);
  const item = items.find(i => i.id === input.itemId);
  if (!item) return refuse("not_found", "That item isn't in today's flow any more.", await viewOf(input.profileId, b.row, b.ctx, b.clock, b.now));
  // One session at a time: a second Start would answer with the one running,
  // and must not be recorded on this item as if it were its own.
  if (b.ctx.activeSessionId) return refuse("invalid", "A focus session is already running. Finish or pause it first.", await viewOf(input.profileId, b.row, b.ctx, b.clock, b.now));
  const minutes = input.minutes === 0 ? 0 : typeof input.minutes === "number" && Number.isInteger(input.minutes) && input.minutes >= 5 && input.minutes <= 240 ? input.minutes : null;
  if (minutes === null) return refuse("invalid", "Choose a length from 5 minutes to 4 hours, or no time limit.");
  // A topic is studied as that topic; a task or a focus item with no topic is
  // a session with no topic, its words as the label, so it moves no mastery.
  const topicName = item.topicName ?? null;
  const res = await runNovaSessionCommand(input.platformChatId, topicName
    ? { action: "start", topicName, subjectName: item.subjectName, plannedMinutes: minutes, label: item.kind === "topic" ? null : item.title }
    : { action: "start", topicName: null, subjectName: null, plannedMinutes: minutes, label: item.title }, b.now, input.surface ?? "web");
  if (!res.ok || !res.session) return refuse(res.ok ? "failed" : res.error === "session_abandoned" ? "failed" : "invalid", res.ok ? "The session did not start. Try again." : res.message, await viewOf(input.profileId, b.row, b.ctx, b.clock, b.now));
  const mark = (list: FlowItem[]) => list.map(i => (i.id === item.id ? withSession(i, res.session!.id) : i.status === "active" ? { ...i, status: "planned" as const } : i));
  // The session is running whatever happens to this write. A flow that
  // changed meanwhile is read again and the item marked on it, once: an item
  // that loses its session loses the time spent on it.
  if (!await write(input.profileId, b.clock.day, b.row, b.version, { items: mark(items), intention: b.row?.intention ?? null })) {
    const row = await prisma.novaDayFlow.findUnique({ where: { profileId_day: { profileId: input.profileId, day: b.clock.day } }, select: SELECT });
    const fresh = readItems(row?.items);
    if (fresh.some(i => i.id === item.id)) await write(input.profileId, b.clock.day, row, row?.version ?? 0, { items: mark(fresh), intention: row?.intention ?? null });
  }
  return { ok: true, started: true, flow: await loadDayFlow(input.profileId, input.platformChatId, b.now), changed: [`Started ${item.title}.`], message: null };
}

// ── "Propose a plan" (item 12, 28 Nov) ───────────────────────────────────────
// What Nova would add to today's flow as it stands, best first, each with its
// reason: enough that the day holds at least MIN_PLAN_ITEMS open items and
// fills its time (wantMore). Read-only: the copilot shows it as a proposal and
// nothing is written until the learner approves it.
export async function planAdditions(profileId: string, platformChatId: string, now = new Date()): Promise<{ picks: PlanPick[]; budget: number | null; open: number }> {
  const [ctx, flow] = await Promise.all([loadContext(profileId, platformChatId, now), loadDayFlow(profileId, platformChatId)]);
  const live = flow.items.filter(i => i.status === "planned" || i.status === "active");
  const subjects = new Map<string, number>();
  for (const i of live) if (i.kind === "topic" && i.subjectName) subjects.set(i.subjectName, (subjects.get(i.subjectName) ?? 0) + 1);
  const taken = { taskIds: new Set(flow.items.flatMap(i => (i.taskId ? [i.taskId] : []))), topicIds: new Set(flow.items.flatMap(i => (i.topicId ? [i.topicId] : []))), subjects };
  const all = planPicks({ tasks: [...ctx.tasks.values()], topics: ctx.signals }, taken);
  const picks: PlanPick[] = [];
  let count = live.length, minutes = live.reduce((s, i) => s + (i.minutes ?? 0), 0);
  for (const p of all) {
    if (!wantMore(count, minutes, ctx.budget)) break;
    picks.push(p); count++; minutes += p.minutes ?? 0;
  }
  return { picks, budget: ctx.budget, open: live.length };
}

// ── The session reducer (29 Nov) ─────────────────────────────────────────────
// One place a finished focus session is applied to today's plan. Topic
// mastery, the review date, Progress and Learning DNA are already applied by
// the session's own end (persistSessionEnd, in one transaction); this applies
// it to the flow item it was on:
//   time    the item's spent minutes are its finished sessions (spentOn)
//   task    a task item whose finished time meets today's time (or the task's
//           own estimate when today has none) is done: the task through
//           tasks.ts, the item done for today, autoDone kept for Undo
//   remind  a done item's plan reminder is retired by the reminder reconcile
//           (plan-reminders.ts), which reads the saved flow
// Idempotent per session: settledSessionIds. A topic is never completed by
// time (topic status is the learner's word); only a task is.
export interface SessionSettled { itemId: string; taskId: string | null; title: string; spentMinutes: number; plannedMinutes: number | null; completed: boolean }

export async function settleFinishedSession(input: { profileId: string; platformChatId: string; sessionId: string; now?: Date }): Promise<SessionSettled | null> {
  const now = input.now ?? new Date();
  for (let attempt = 0; attempt < 2; attempt++) {
    const view = await loadDayFlow(input.profileId, input.platformChatId, now);
    const item = view.items.find(i => sessionIdsOf(i).includes(input.sessionId));
    if (!item) return null;
    const planned = item.minutes ?? item.ref?.minutes ?? null;
    const spent = item.spentMinutes ?? 0;
    const settled: SessionSettled = { itemId: item.id, taskId: item.taskId, title: item.title, spentMinutes: spent, plannedMinutes: planned, completed: false };
    if (item.settledSessionIds?.includes(input.sessionId)) return { ...settled, completed: item.autoDone?.sessionId === input.sessionId };
    const complete = item.kind === "task" && !!item.taskId && planned !== null && spent >= planned && item.status !== "done" && item.ref?.status !== "done";
    const clock = await learnerClock(input.profileId, now);
    const row = await prisma.novaDayFlow.findUnique({ where: { profileId_day: { profileId: input.profileId, day: clock.day } }, select: SELECT });
    if (!row) return null;
    const items = readItems(row.items);
    const before = item.ref?.status ?? "todo";
    const next = items.map(i => i.id !== item.id ? i : {
      ...i, settledSessionIds: [...(i.settledSessionIds ?? []), input.sessionId].slice(-20),
      ...(complete ? { status: "done" as const, autoDone: { sessionId: input.sessionId, taskStatus: before } } : {}),
    });
    if (!await write(input.profileId, clock.day, row, row.version, { items: next, intention: row.intention ?? null })) continue;
    if (complete) {
      const t = await updateTask(input.profileId, item.taskId!, { status: "done" }, { now });
      if (!t.ok) return { ...settled, completed: false };
    }
    return { ...settled, completed: complete };
  }
  return null;
}

// Undo of a finish the reducer made: the task back to the status it had, the
// item back in today's plan. Only an item the reducer finished.
export async function undoAutoDone(input: Changing & { itemId: unknown }): Promise<DayFlowResponse> {
  const now = input.now ?? new Date();
  const clock = await learnerClock(input.profileId, now);
  const row = await prisma.novaDayFlow.findUnique({ where: { profileId_day: { profileId: input.profileId, day: clock.day } }, select: SELECT });
  const items = readItems(row?.items);
  const item = items.find(i => i.id === input.itemId);
  const flow = () => loadDayFlow(input.profileId, input.platformChatId, now);
  if (!row || !item?.autoDone) return refuse("not_found", "That wasn't finished by a session, or was undone already.", await flow());
  const back = item.autoDone.taskStatus === "in_progress" ? "in_progress" : "todo";
  if (item.taskId) await updateTask(input.profileId, item.taskId, { status: back }, { now });
  const next = items.map(i => i.id === item.id ? { ...i, status: "planned" as const, autoDone: null } : i);
  if (!await write(input.profileId, clock.day, row, row.version, { items: next, intention: row.intention ?? null })) return refuse("stale", "Today's plan changed meanwhile. Try again.", await flow());
  return { ok: true, flow: await flow(), changed: [`${item.title} is back in today's plan.`], message: null };
}

// ── A deleted map's topics on the learner's days (2 Dec) ─────────────────────
// A whole map deleted (workspaces.ts deleteMap): a block on one of its topics
// today or on a later day is removed from that day (owner's choice, 2 Dec),
// so its plan reminder retires through the usual reconcile. A block already
// running or done, and any block on a past day, stays as a plain focus item
// under the same title: its session and time are history. Every change is
// kept with the deleted map and undone on restore (a removed block goes back
// where it was, a kept one is linked again) when the day is still as it was.
export type FlowLink = { flowId: string; itemId: string; topicId: string; day: string; title: string; removed?: boolean; at?: number; item?: FlowItem };
type FlowTx = Pick<typeof prisma, "novaDayFlow" | "novaAcademicProfile">;

export async function unlinkTopicsIn(tx: FlowTx, profileId: string, topicIds: string[], now = new Date()): Promise<FlowLink[]> {
  if (topicIds.length === 0) return [];
  const going = new Set(topicIds);
  const profile = await tx.novaAcademicProfile.findUnique({ where: { id: profileId }, select: { timezone: true } });
  const today = dayKey(now, resolveTimezone(profile?.timezone ?? null));
  const rows = await tx.novaDayFlow.findMany({ where: { profileId }, orderBy: { day: "desc" }, take: 60, select: { id: true, day: true, items: true } });
  const out: FlowLink[] = [];
  for (const r of rows) {
    const items = (Array.isArray(r.items) ? r.items : []) as unknown as FlowItem[];
    if (!items.some(i => i.kind === "topic" && i.topicId && going.has(i.topicId))) continue;
    const next: FlowItem[] = [];
    items.forEach((i, at) => {
      if (i.kind !== "topic" || !i.topicId || !going.has(i.topicId)) { next.push(i); return; }
      const removable = r.day >= today && (i.status === "planned" || i.status === "later") && !i.sessionId;
      out.push({ flowId: r.id, itemId: i.id, topicId: i.topicId, day: r.day, title: i.title, ...(removable ? { removed: true, at, item: i } : {}) });
      if (!removable) next.push({ ...i, kind: "focus" as const, topicId: null });
    });
    await tx.novaDayFlow.updateMany({ where: { id: r.id, profileId }, data: { items: next as never, version: { increment: 1 } } });
  }
  return out;
}

export async function relinkTopicsIn(tx: FlowTx & Pick<typeof prisma, "novaTopicMastery">, profileId: string, links: FlowLink[]): Promise<number> {
  if (links.length === 0) return 0;
  const back = new Set((await tx.novaTopicMastery.findMany({ where: { id: { in: links.map(l => l.topicId) }, subject: { profileId } }, select: { id: true } })).map(t => t.id));
  let n = 0;
  for (const flowId of [...new Set(links.map(l => l.flowId))]) {
    const row = await tx.novaDayFlow.findFirst({ where: { id: flowId, profileId }, select: { items: true } });
    if (!row) continue;
    const mine = links.filter(l => l.flowId === flowId && back.has(l.topicId));
    let items = (Array.isArray(row.items) ? row.items : []) as unknown as FlowItem[];
    let changed = false;
    items = items.map(i => {
      const l = mine.find(x => !x.removed && x.itemId === i.id);
      if (!l || i.kind !== "focus" || i.topicId !== null) return i;
      changed = true; n++;
      return { ...i, kind: "topic" as const, topicId: l.topicId };
    });
    // Removed blocks back where they were, in their old order, once each.
    for (const l of mine.filter(x => x.removed && x.item).sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) {
      if (items.some(i => i.id === l.itemId)) continue;
      items = [...items.slice(0, l.at ?? items.length), l.item!, ...items.slice(l.at ?? items.length)];
      changed = true; n++;
    }
    if (changed) await tx.novaDayFlow.updateMany({ where: { id: flowId, profileId }, data: { items: items as never, version: { increment: 1 } } });
  }
  return n;
}
