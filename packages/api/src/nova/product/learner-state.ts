// ─── What Nova may know about the learner's own record (1 Dec, planner v2) ──
// Typed, read-only, per-account reads: the "tools" Nova's planner and chat
// use, and the ones Kivo Connect mirrors. Every one takes the profile the
// caller resolved from its own session or token, and every query is scoped by
// it in code (never by a prompt, never by an id from the request). Small
// default limits and compact rows, so a whole set fits a turn many times over
// inside the 100K-token guard. Nothing here writes or calls a model.

import { prisma } from "@repo/db/client";
import { calendarDaysUntil, dayKey, dayKeyOfNumber, dayNumber, resolveTimezone } from "../engines/learner-calendar";
import { effectiveTopicStatus } from "./topic-status";
import { loadMemory } from "./memory";
import { listTasks } from "./tasks";
import { loadPlanSettings } from "./plan-runs";
import { loadCalendar } from "./calendar";
import type { MemoryLabel } from "../engines/memory-strength";

const DAY = 86_400_000;
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const shortDay = (d: Date, tz: string) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: tz });

export async function learnerZone(profileId: string): Promise<string> {
  const p = await prisma.novaAcademicProfile.findUnique({ where: { id: profileId }, select: { timezone: true } });
  return resolveTimezone(p?.timezone ?? null);
}

// ── get_topic_progress ───────────────────────────────────────────────────────
export type TopicStatusValue = "not_started" | "in_progress" | "completed";
export interface TopicProgress {
  id: string; name: string; subjectId: string; subject: string;
  status: TopicStatusValue; statusChangedAt: string | null;
  memory: { label: MemoryLabel; percent: number | null; nextReviewAt: string | null; early: boolean } | null;
  reviewDue: boolean; lastStudiedAt: string | null; sessions: number; minutes: number;
  // A topic with topics inside it is studied through them; a milestone is never studied.
  studiable: boolean;
}
export interface TopicFilter { subjectId?: string; subjectName?: string; status?: TopicStatusValue; due?: boolean; limit?: number }

export async function getTopicProgress(profileId: string, filter: TopicFilter = {}, now = new Date()): Promise<TopicProgress[]> {
  const [rows, memory, sessions] = await Promise.all([
    prisma.novaTopicMastery.findMany({
      where: { subject: { profileId }, archivedAt: null },
      select: { id: true, name: true, subjectId: true, parentId: true, kind: true, status: true, statusChangedAt: true, lastStudiedAt: true, nextReviewAt: true, reviewCount: true, subject: { select: { name: true } } },
      orderBy: [{ subjectId: "asc" }, { position: "asc" }, { createdAt: "asc" }],
    }),
    loadMemory(profileId, now),
    prisma.novaStudySession.groupBy({ by: ["subjectId", "topicName"], where: { profileId, status: "completed", activityType: { not: "self_reported" }, subjectId: { not: null }, topicName: { not: null }, durationMinutes: { gte: 10 } }, _count: { _all: true }, _sum: { durationMinutes: true } }),
  ]);
  const parents = new Set(rows.map(r => r.parentId).filter(Boolean));
  const key = (s: string, n: string) => `${s}\n${n.trim().toLowerCase()}`;
  const tally = new Map(sessions.map(s => [key(s.subjectId!, s.topicName!), { n: s._count._all, m: s._sum.durationMinutes ?? 0 }]));
  const want = filter.subjectName?.trim().toLowerCase();
  const out: TopicProgress[] = [];
  for (const r of rows) {
    if (filter.subjectId && r.subjectId !== filter.subjectId) continue;
    if (want && r.subject.name.toLowerCase() !== want) continue;
    const t = tally.get(key(r.subjectId, r.name)) ?? { n: 0, m: 0 };
    const m = memory?.of(r.subjectId, r.name) ?? null;
    const status = effectiveTopicStatus(r.status, t.n > 0 || r.reviewCount > 0) as TopicStatusValue;
    const nextReview = m?.nextReviewAt ? new Date(m.nextReviewAt) : r.nextReviewAt;
    const reviewDue = (m ? m.sessions > 0 : r.reviewCount > 0) && !!nextReview && nextReview.getTime() <= now.getTime();
    const p: TopicProgress = {
      id: r.id, name: r.name, subjectId: r.subjectId, subject: r.subject.name, status, statusChangedAt: iso(r.statusChangedAt),
      memory: m ? { label: m.label, percent: m.percent, nextReviewAt: m.nextReviewAt, early: m.early } : null,
      reviewDue, lastStudiedAt: iso(r.lastStudiedAt), sessions: t.n, minutes: t.m,
      studiable: r.kind !== "milestone" && !parents.has(r.id),
    };
    if (filter.status && p.status !== filter.status) continue;
    if (filter.due && !p.reviewDue) continue;
    out.push(p);
  }
  return out.slice(0, filter.limit ?? 200);
}

// ── get_recent_status_changes ────────────────────────────────────────────────
export interface StatusChange { topicId: string; topic: string; subject: string; status: TopicStatusValue; at: string; day: string }
export async function getRecentStatusChanges(profileId: string, opts: { limit?: number; since?: Date; status?: TopicStatusValue } = {}): Promise<StatusChange[]> {
  const tz = await learnerZone(profileId);
  const rows = await prisma.novaTopicMastery.findMany({
    where: { subject: { profileId }, archivedAt: null, statusChangedAt: { not: null, ...(opts.since ? { gte: opts.since } : {}) }, ...(opts.status ? { status: opts.status } : { status: { not: null } }) },
    orderBy: { statusChangedAt: "desc" }, take: Math.min(50, opts.limit ?? 10),
    select: { id: true, name: true, status: true, statusChangedAt: true, subject: { select: { name: true } } },
  });
  return rows.map(r => ({ topicId: r.id, topic: r.name, subject: r.subject.name, status: r.status as TopicStatusValue, at: r.statusChangedAt!.toISOString(), day: shortDay(r.statusChangedAt!, tz) }));
}

// ── get_recent_sessions ──────────────────────────────────────────────────────
export interface RecentSession { id: string; what: string; subjectId: string | null; topic: string | null; minutes: number; planned: number | null; rating: string | null; status: string; at: string; day: string }
export async function getRecentSessions(profileId: string, days = 7, now = new Date(), limit = 20): Promise<RecentSession[]> {
  const tz = await learnerZone(profileId);
  const rows = await prisma.novaStudySession.findMany({
    where: { profileId, status: { in: ["completed", "abandoned"] }, sessionDate: { gte: new Date(now.getTime() - days * DAY) } },
    orderBy: { sessionDate: "desc" }, take: Math.min(100, limit),
    select: { id: true, topicName: true, currentFocus: true, subjectId: true, durationMinutes: true, plannedDurationMinutes: true, executionReport: true, status: true, sessionDate: true },
  });
  return rows.map(r => {
    const o = (r.executionReport as { outcome?: unknown } | null)?.outcome;
    return { id: r.id, what: r.topicName ?? r.currentFocus ?? "Focus", subjectId: r.subjectId, topic: r.topicName, minutes: r.durationMinutes, planned: r.plannedDurationMinutes ?? null, rating: typeof o === "string" && o !== "unreported" ? o : null, status: r.status, at: r.sessionDate.toISOString(), day: shortDay(r.sessionDate, tz) };
  });
}

// ── get_due_reviews ──────────────────────────────────────────────────────────
// Due or overdue by memory strength (or the review schedule when MASTERY_V2 is
// off), most faded first.
export async function getDueReviews(profileId: string, at = new Date(), limit = 10): Promise<TopicProgress[]> {
  const due = await getTopicProgress(profileId, { due: true }, at);
  return due.filter(t => t.studiable).sort((a, b) => (a.memory?.percent ?? 50) - (b.memory?.percent ?? 50)).slice(0, limit);
}

// ── get_upcoming_deadlines ───────────────────────────────────────────────────
export interface Deadline { kind: "exam" | "task"; id: string; title: string; subjectId: string | null; subject: string | null; daysLeft: number; day: string }
export async function getUpcomingDeadlines(profileId: string, days = 14, now = new Date()): Promise<Deadline[]> {
  const tz = await learnerZone(profileId);
  const [exams, tasks] = await Promise.all([
    prisma.novaExam.findMany({ where: { profileId, scheduledAt: { gte: new Date(now.getTime() - DAY), lte: new Date(now.getTime() + (days + 1) * DAY) } }, orderBy: { scheduledAt: "asc" }, take: 20, select: { id: true, title: true, subjectId: true, scheduledAt: true, subject: { select: { name: true } } } }),
    listTasks(profileId, { now }),
  ]);
  const out: Deadline[] = [];
  for (const e of exams) {
    const left = calendarDaysUntil(e.scheduledAt, now, tz);
    if (left >= 0 && left <= days) out.push({ kind: "exam", id: e.id, title: e.title, subjectId: e.subjectId, subject: e.subject?.name ?? null, daysLeft: left, day: shortDay(e.scheduledAt, tz) });
  }
  for (const t of tasks.tasks) {
    if (t.status === "done" || t.dueInDays === null || t.dueInDays > days) continue;
    out.push({ kind: "task", id: t.id, title: t.title, subjectId: t.subjectId, subject: t.subjectName, daysLeft: t.dueInDays, day: t.dueDay! });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

// ── get_open_tasks ───────────────────────────────────────────────────────────
export interface OpenTask { id: string; title: string; status: string; priority: string | null; estimate: number | null; dueDay: string | null; dueInDays: number | null; subjectId: string | null; subject: string | null; topic: string | null }
export async function getOpenTasks(profileId: string, filter: { subjectId?: string; limit?: number } = {}, now = new Date()): Promise<OpenTask[]> {
  const tasks = await listTasks(profileId, { now });
  return tasks.tasks.filter(t => t.status !== "done" && (!filter.subjectId || t.subjectId === filter.subjectId)).slice(0, filter.limit ?? 30)
    .map(t => ({ id: t.id, title: t.title, status: t.status, priority: t.priority, estimate: t.estimatedMinutes, dueDay: t.dueDay, dueInDays: t.dueInDays, subjectId: t.subjectId, subject: t.subjectName, topic: t.topicName }));
}

// ── get_availability ─────────────────────────────────────────────────────────
// The learner's own numbers for a day: their working hours and daily focus cap
// (Plan your time), their usual study time, a day they keep free, and what is
// already on the calendar inside their hours.
export interface Availability { day: string; weekday: string; avoided: boolean; dayStart: number; dayEnd: number; focusCap: number; usual: number | null; busyMinutes: number; minutes: number }
export async function getAvailability(profileId: string, at = new Date(), now = new Date()): Promise<Availability> {
  const tz = await learnerZone(profileId);
  const day = dayKey(at, tz);
  const [settings, profile, cal] = await Promise.all([
    loadPlanSettings(profileId),
    prisma.novaAcademicProfile.findUnique({ where: { id: profileId }, select: { dailyStudyMinutes: true } }),
    loadCalendar(profileId, day, day, now).catch(() => null),
  ]);
  const weekdayIdx = new Date(`${day}T12:00:00Z`).getUTCDay();
  const avoided = (settings.avoidDays ?? []).includes(weekdayIdx);
  let busy = 0;
  if (cal?.ok) for (const e of cal.view.events) {
    if (e.allDay || !e.startAt || !e.endAt || e.task || e.category === "study") continue;
    const s = new Date(e.startAt), f = new Date(e.endAt);
    if (dayKey(s, tz) !== day) continue;
    busy += Math.max(0, (f.getTime() - s.getTime()) / 60_000);
  }
  const window = Math.max(0, settings.dayEnd - settings.dayStart - busy);
  const usual = profile?.dailyStudyMinutes ?? null;
  const minutes = avoided ? 0 : Math.round(Math.max(0, Math.min(settings.focusPerDay, usual ?? settings.focusPerDay, window)));
  return { day, weekday: new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" }), avoided, dayStart: settings.dayStart, dayEnd: settings.dayEnd, focusCap: settings.focusPerDay, usual, busyMinutes: Math.round(busy), minutes };
}

// ── get_plan_history ─────────────────────────────────────────────────────────
// Earlier days' saved plans: what was planned, what was done, and items
// carried day to day undone (skippedDays: consecutive days up to yesterday).
export interface PlanHistory { days: Array<{ day: string; planned: number; done: number }>; completionRate: number | null; skipped: Array<{ ref: string; title: string; skippedDays: number }> }
export async function getPlanHistory(profileId: string, days = 7, now = new Date()): Promise<PlanHistory> {
  const tz = await learnerZone(profileId);
  const today = dayKey(now, tz);
  const rows = await prisma.novaDayFlow.findMany({ where: { profileId, day: { lt: today } }, orderBy: { day: "desc" }, take: days, select: { day: true, items: true, saved: true } });
  type Item = { taskId?: string | null; topicId?: string | null; title?: string; status?: string };
  const out: PlanHistory["days"] = [];
  const perDay = new Map<string, Map<string, { title: string; done: boolean }>>();
  for (const r of rows) {
    if (r.saved === false) continue;
    const items = (Array.isArray(r.items) ? r.items : []) as Item[];
    const counted = items.filter(i => i.status !== "later");
    out.push({ day: r.day, planned: counted.length, done: counted.filter(i => i.status === "done").length });
    const refs = new Map<string, { title: string; done: boolean }>();
    for (const i of counted) { const ref = i.taskId ? `task:${i.taskId}` : i.topicId ? `topic:${i.topicId}` : null; if (ref) refs.set(ref, { title: i.title ?? "", done: i.status === "done" }) }
    perDay.set(r.day, refs);
  }
  const planned = out.reduce((s, d) => s + d.planned, 0);
  // Consecutive days back from yesterday on which each item was planned and not done.
  const skipped = new Map<string, { title: string; n: number }>();
  const yesterday = dayNumber(today) - 1;
  const first = perDay.get(dayKeyOfNumber(yesterday));
  for (const [ref, v] of first ?? new Map()) {
    if (v.done) continue;
    let n = 0;
    for (let d = yesterday; ; d--) {
      const it = perDay.get(dayKeyOfNumber(d))?.get(ref);
      if (!it || it.done) break;
      n++;
    }
    skipped.set(ref, { title: v.title, n });
  }
  return { days: out, completionRate: planned ? Math.round((out.reduce((s, d) => s + d.done, 0) / planned) * 100) / 100 : null, skipped: [...skipped].map(([ref, v]) => ({ ref, title: v.title, skippedDays: v.n })).sort((a, b) => b.skippedDays - a.skippedDays) };
}
