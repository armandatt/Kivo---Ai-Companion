// ─── The planning snapshot (1 Dec, planner v2) ──────────────────────────────
// One function every planning surface uses: Today's Propose a plan, the plan
// prepared at check-in, Telegram's /today and Nova's "plan my day". It reads
// the learner's record through learner-state.ts (account-scoped, read-only)
// and returns the planner's inputs (engines/plan-v2.ts) and a compact block
// of facts for the model, each a line from the record.

import { dayKey } from "../engines/learner-calendar";
import { candidatesOf, draftOf, type Candidate, type Draft, type PlanInputs } from "../engines/plan-v2";
import { PLAN_V2 } from "../engines/plan-v2.config";
import { getAvailability, getPlanHistory, getRecentSessions, getRecentStatusChanges, getTopicProgress, getUpcomingDeadlines, getOpenTasks, learnerZone, type Availability } from "./learner-state";
import { loadDayFlow } from "./day-flow";

const DAY = 86_400_000;
export const plannerV2Enabled = () => (process.env.NOVA_PLANNER_V2 ?? "on").toLowerCase() !== "off";

export interface PlanningSnapshot {
  day: string; today: boolean;
  availability: Availability;
  inputs: PlanInputs;
  candidates: Candidate[];
  draft: Draft;
  block: number; blockWhy: string | null;
  facts: string[];
}

export async function buildPlanningSnapshot(profileId: string, platformChatId: string, at = new Date(), now = new Date()): Promise<PlanningSnapshot> {
  const tz = await learnerZone(profileId);
  const day = dayKey(at, tz), today = day === dayKey(now, tz);
  const [availability, topics, deadlines, tasks, sessions30, history, changes, flow] = await Promise.all([
    getAvailability(profileId, at, now),
    getTopicProgress(profileId, {}, at),
    getUpcomingDeadlines(profileId, PLAN_V2.horizonDays, at),
    getOpenTasks(profileId, { limit: 40 }, now),
    getRecentSessions(profileId, 30, now, 100),
    getPlanHistory(profileId, 7, now),
    getRecentStatusChanges(profileId, { limit: 5 }),
    today ? loadDayFlow(profileId, platformChatId, now) : Promise.resolve(null),
  ]);
  const open = (flow?.items ?? []).filter(i => i.status === "planned" || i.status === "active");
  const taken = (flow?.items ?? []).flatMap(i => (i.taskId ? [`task:${i.taskId}`] : i.topicId ? [`topic:${i.topicId}`] : []));
  const spent = (flow?.items ?? []).reduce((s, i) => s + (i.spentMinutes ?? 0), 0);
  const committed = open.reduce((s, i) => s + Math.max(0, (i.minutes ?? 0) - (i.spentMinutes ?? 0)), 0);
  const budget = Math.max(0, availability.minutes - committed - spent);
  const daysAgo = (iso: string | null) => (iso ? Math.max(0, Math.floor((at.getTime() - new Date(iso).getTime()) / DAY)) : null);
  const order = new Map<string, number>();
  const inputs: PlanInputs = {
    budget, slotsLeft: Math.max(0, PLAN_V2.itemsMax - open.length), taken,
    topics: topics.filter(t => t.studiable).map(t => { const n = order.get(t.subjectId) ?? 0; order.set(t.subjectId, n + 1); return { id: t.id, name: t.name, subjectId: t.subjectId, subject: t.subject, status: t.status, studiable: t.studiable, reviewDue: t.reviewDue, memoryPercent: t.memory?.percent ?? null, lastStudiedDaysAgo: daysAgo(t.lastStudiedAt), order: n } }),
    tasks: tasks.map(t => ({ id: t.id, title: t.title, priority: t.priority, estimate: t.estimate, dueInDays: t.dueInDays, subject: t.subject })),
    deadlines: deadlines.map(d => ({ kind: d.kind, id: d.id, title: d.title, subjectId: d.subjectId, daysLeft: d.daysLeft })),
    sessions: sessions30.map(s => ({ minutes: s.minutes, planned: s.planned, status: s.status })),
    skipped: history.skipped.map(s => ({ ref: s.ref, skippedDays: s.skippedDays })),
    everStudied: sessions30.length > 0 || topics.some(t => t.sessions > 0 || t.status !== "not_started"),
  };
  const { candidates, block, blockWhy } = candidatesOf(inputs);
  const draft = draftOf(inputs, candidates);

  // The facts, compact: what the model may state, and nothing else.
  const facts: string[] = [];
  facts.push(`DAY: ${availability.weekday} ${day}${today ? " (today)" : ""}. ${availability.avoided ? "A day they keep free." : `Free for new items: ${budget} min (their focus cap ${availability.focusCap} min${availability.usual ? `, usual ${availability.usual} min` : ""}${availability.busyMinutes ? `, ${availability.busyMinutes} min on the calendar` : ""}${committed + spent ? `, ${committed + spent} min already planned or done today` : ""}).`}`);
  for (const d of deadlines.slice(0, 8)) facts.push(`DEADLINE: ${d.kind === "exam" ? "exam" : "task"} "${d.title}"${d.subject ? ` (${d.subject})` : ""} in ${d.daysLeft} day(s), ${d.day}.`);
  for (const c of changes) facts.push(`STATUS: "${c.topic}" (${c.subject}) set to ${c.status.replace("_", " ")} on ${c.day}.`);
  const recent = sessions30.filter(s => s.status === "completed" && new Date(s.at).getTime() >= at.getTime() - 7 * DAY);
  facts.push(recent.length ? `LAST 7 DAYS: ${recent.length} finished session(s), ${recent.reduce((s, x) => s + x.minutes, 0)} min.` : "LAST 7 DAYS: no finished session.");
  if (blockWhy) facts.push(`BLOCKS: ${block} min (${blockWhy}).`);
  const y = history.days[0];
  if (y) facts.push(`PREVIOUS PLAN (${y.day}): ${y.done} of ${y.planned} done.`);
  if (!inputs.everStudied) facts.push("NEW LEARNER: no study on record yet.");
  return { day, today, availability, inputs, candidates, draft, block, blockWhy, facts };
}

// Last completed and in-progress topics, recent sessions, reviews due, what
// is left by subject: the facts a progress question is answered from.
export async function progressFacts(profileId: string, now = new Date()): Promise<string[]> {
  const [changes, topics, sessions, deadlines] = await Promise.all([
    getRecentStatusChanges(profileId, { limit: 8 }),
    getTopicProgress(profileId, {}, now),
    getRecentSessions(profileId, 7, now, 10),
    getUpcomingDeadlines(profileId, 14, now),
  ]);
  const lines: string[] = [];
  const completed = changes.filter(c => c.status === "completed");
  lines.push(completed.length ? `COMPLETED (newest first): ${completed.map(c => `"${c.topic}" (${c.subject}) on ${c.day}`).join("; ")}.` : "COMPLETED: no topic is marked completed yet.");
  const inProgress = topics.filter(t => t.studiable && t.status === "in_progress").slice(0, 10);
  if (inProgress.length) lines.push(`IN PROGRESS: ${inProgress.map(t => `"${t.name}" (${t.subject})`).join("; ")}.`);
  const due = topics.filter(t => t.studiable && t.reviewDue).sort((a, b) => (a.memory?.percent ?? 50) - (b.memory?.percent ?? 50)).slice(0, 8);
  lines.push(due.length ? `REVIEWS DUE: ${due.map(t => `"${t.name}" (memory ${t.memory?.percent ?? "?"}%)`).join("; ")}.` : "REVIEWS DUE: none.");
  const bySubject = new Map<string, { left: number; done: number }>();
  for (const t of topics.filter(x => x.studiable)) { const s = bySubject.get(t.subject) ?? { left: 0, done: 0 }; if (t.status === "completed") s.done++; else s.left++; bySubject.set(t.subject, s) }
  for (const [subject, s] of [...bySubject].slice(0, 12)) lines.push(`SUBJECT "${subject}": ${s.done} completed, ${s.left} left (${topics.filter(t => t.subject === subject && t.studiable && t.status !== "completed").slice(0, 8).map(t => t.name).join(", ") || "none"}).`);
  lines.push(sessions.length ? `SESSIONS (7 days): ${sessions.filter(s => s.status === "completed").map(s => `${s.what} ${s.minutes} min ${s.day}${s.rating ? ` (${s.rating.replace("_", " ")})` : ""}`).join("; ")}.` : "SESSIONS (7 days): none.");
  for (const d of deadlines.slice(0, 5)) lines.push(`DEADLINE: "${d.title}" in ${d.daysLeft} day(s).`);
  return lines;
}
