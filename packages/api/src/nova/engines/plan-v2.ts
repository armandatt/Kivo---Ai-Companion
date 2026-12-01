// ─── Planner v2: code ranks, the model chooses and explains (1 Dec) ─────────
// Pure. From a planning snapshot (product/planning-snapshot.ts) it ranks every
// candidate with a reason built from the record, builds a feasible draft day,
// and checks whatever the model sends back against the same rules; the
// caller falls back to the draft when a check fails. No database, no model.
//
//   candidates  reviews due (memory strength), topics in progress, topics not
//               started (pushed by a near exam), open tasks; completed topics
//               only as reviews; an item skipped day after day shrinks
//   draft       best first, inside the day's minutes, reviews at most 40% of
//               them unless an exam is critical, blocks the learner finishes,
//               a short break every 50 minutes
//   validate    only candidates, nothing twice, inside the budget, no
//               completed topic as new learning, every critical item that fits

import { PLAN_V2 } from "./plan-v2.config";

export type CandidateRole = "review" | "continue" | "new" | "task";
export interface Candidate {
  ref: string; kind: "topic" | "task"; id: string; title: string; subject: string | null;
  role: CandidateRole; score: number; minutes: number; reason: string; critical: boolean;
}

export interface SnapshotTopic {
  id: string; name: string; subjectId: string; subject: string; status: "not_started" | "in_progress" | "completed";
  studiable: boolean; reviewDue: boolean; memoryPercent: number | null; lastStudiedDaysAgo: number | null; order: number;
}
export interface SnapshotTask { id: string; title: string; priority: string | null; estimate: number | null; dueInDays: number | null; subject: string | null }
export interface SnapshotDeadline { kind: "exam" | "task"; id: string; title: string; subjectId: string | null; daysLeft: number }
export interface SnapshotSession { minutes: number; planned: number | null; status: string }
export interface PlanInputs {
  budget: number;                       // minutes free for new items today
  slotsLeft: number;                    // items the day can still take
  taken: string[];                      // refs already in today's flow
  topics: SnapshotTopic[];
  tasks: SnapshotTask[];
  deadlines: SnapshotDeadline[];
  sessions: SnapshotSession[];          // the last 30 days
  skipped: Array<{ ref: string; skippedDays: number }>;
  everStudied: boolean;
}

const r5 = (n: number) => Math.max(PLAN_V2.minBlock, Math.round(n / 5) * 5);
const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

// The block length this learner actually finishes, from their own sessions.
export function blockLength(sessions: SnapshotSession[]): { minutes: number; why: string | null } {
  const timed = sessions.filter(s => s.planned && s.planned > 0);
  const finished = (s: SnapshotSession) => s.status === "completed" && s.minutes >= s.planned! * PLAN_V2.finishedShare;
  const rate = (list: SnapshotSession[]) => (list.length ? list.filter(finished).length / list.length : null);
  const short = timed.filter(s => s.planned! <= 30), long = timed.filter(s => s.planned! >= 45);
  const rs = rate(short), rl = rate(long);
  if (long.length >= 2 && rl !== null && rl < PLAN_V2.fitBad && short.length >= PLAN_V2.fitMinSamples && rs !== null && rs >= PLAN_V2.fitGood) {
    const typical = Math.round(short.reduce((a, s) => a + s.planned!, 0) / short.length);
    return { minutes: r5(typical), why: `you finish ${typical}-minute blocks and usually stop longer ones early` };
  }
  if (long.length >= PLAN_V2.fitMinSamples && rl !== null && rl >= PLAN_V2.fitGood) {
    const typical = Math.round(long.reduce((a, s) => a + s.planned!, 0) / long.length);
    return { minutes: Math.min(60, r5(typical)), why: `you usually finish ${typical}-minute blocks` };
  }
  return { minutes: PLAN_V2.defaultBlock, why: null };
}

export function candidatesOf(p: PlanInputs): { candidates: Candidate[]; block: number; blockWhy: string | null } {
  const { minutes: block, why: blockWhy } = blockLength(p.sessions);
  const taken = new Set(p.taken);
  const exam = new Map<string, SnapshotDeadline>();
  for (const d of p.deadlines) if (d.kind === "exam" && d.subjectId && d.daysLeft <= PLAN_V2.horizonDays && (!exam.has(d.subjectId) || exam.get(d.subjectId)!.daysLeft > d.daysLeft)) exam.set(d.subjectId, d);
  const skipped = new Map(p.skipped.map(s => [s.ref, s.skippedDays]));
  const out: Candidate[] = [];
  // Subjects in the order a newcomer should start: nearest exam, else as listed.
  const subjectRank = new Map<string, number>();
  [...new Set(p.topics.map(t => t.subjectId))].sort((a, b) => (exam.get(a)?.daysLeft ?? 99) - (exam.get(b)?.daysLeft ?? 99)).forEach((s, i) => subjectRank.set(s, i));
  const W = PLAN_V2;
  for (const t of p.topics) {
    if (!t.studiable || taken.has(`topic:${t.id}`)) continue;
    const e = exam.get(t.subjectId);
    const examLine = e ? `${e.title} in ${days(e.daysLeft)}` : null;
    if (t.reviewDue) {
      const faded = 100 - (t.memoryPercent ?? 50);
      out.push({ ref: `topic:${t.id}`, kind: "topic", id: t.id, title: t.name, subject: t.subject, role: "review",
        score: W.review.base + faded * W.review.perPointFaded + (e ? W.review.examBonus : 0), minutes: Math.min(W.reviewBlockMax, block),
        reason: `Review: memory at ${t.memoryPercent ?? "?"}%${t.lastStudiedDaysAgo !== null ? `, last studied ${days(t.lastStudiedDaysAgo)} ago` : ""}${examLine ? `; ${examLine}` : ""}`, critical: false });
      continue;
    }
    if (t.status === "completed") continue;   // never new learning; only a due review (above)
    if (t.status === "in_progress") {
      const recent = t.lastStudiedDaysAgo !== null && t.lastStudiedDaysAgo <= W.continueTopic.recentDays;
      out.push({ ref: `topic:${t.id}`, kind: "topic", id: t.id, title: t.name, subject: t.subject, role: "continue",
        score: (e ? W.continueTopic.examBase + (W.horizonDays - e.daysLeft) * W.continueTopic.examPerDayCloser : W.continueTopic.base) + (recent ? W.continueTopic.recentBonus : 0),
        minutes: block, reason: examLine ? `${examLine}: ${t.name} is in progress` : `In progress${t.lastStudiedDaysAgo !== null ? `, last studied ${days(t.lastStudiedDaysAgo)} ago` : ""}`,
        critical: !!e && e.daysLeft <= W.criticalDays });
      continue;
    }
    out.push({ ref: `topic:${t.id}`, kind: "topic", id: t.id, title: t.name, subject: t.subject, role: "new",
      score: e ? W.newTopic.examBase + (W.horizonDays - e.daysLeft) * W.newTopic.examPerDayCloser - t.order * 0.01 : W.newTopic.base - (subjectRank.get(t.subjectId) ?? 0) - t.order * 0.01,
      minutes: block,
      reason: e ? `${examLine}: ${t.name} not started` : p.everStudied ? `Next in ${t.subject}, not started` : `A first step in ${t.subject}${subjectRank.get(t.subjectId) === 0 && exam.size ? " (nearest deadline)" : ""}`,
      critical: !!e && e.daysLeft <= W.criticalDays });
  }
  for (const k of p.tasks) {
    if (taken.has(`task:${k.id}`)) continue;
    const d = k.dueInDays;
    const s = d === null ? W.task.later : d < 0 ? W.task.overdue : d === 0 ? W.task.today : d <= 3 ? W.task.soon3 : d <= 7 ? W.task.soon7 : W.task.later;
    out.push({ ref: `task:${k.id}`, kind: "task", id: k.id, title: k.title, subject: k.subject, role: "task",
      score: s + (k.priority === "high" ? W.task.high : k.priority === "medium" ? W.task.medium : 0),
      minutes: Math.min(W.maxBlock, k.estimate ?? block),
      reason: d === null ? `Open task${k.priority === "high" ? ", high priority" : ""}` : d < 0 ? `Overdue by ${days(-d)}` : d === 0 ? "Due today" : `Due in ${days(d)}`, critical: d !== null && d <= 0 });
  }
  // An item carried undone day after day shrinks instead of repeating as it was.
  for (const c of out) {
    const n = skipped.get(c.ref) ?? 0;
    if (n >= W.skipPenaltyAfter) { c.score -= W.skipPenalty; c.minutes = r5(c.minutes / 2); c.reason += `; skipped ${days(n)} running, so a shorter block`; }
  }
  out.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return { candidates: out, block, blockWhy };
}

export interface Draft { items: Candidate[]; minutes: number; breaks: number; criticalExam: boolean; note: string | null }

export function draftOf(p: PlanInputs, candidates: Candidate[]): Draft {
  const W = PLAN_V2;
  const criticalExam = candidates.some(c => c.critical && c.kind === "topic");
  const reviewCap = criticalExam ? Infinity : Math.floor(p.budget * W.reviewShareMax);
  const items: Candidate[] = [];
  let used = 0, reviews = 0, sinceBreak = 0, breaks = 0;
  if (p.budget < W.minBlock || p.slotsLeft <= 0) return { items, minutes: 0, breaks: 0, criticalExam, note: p.budget < W.minBlock ? "There's no free time left in your day." : "Your day is full." };
  // Critical items first (in score order), then the rest.
  const order = [...candidates.filter(c => c.critical), ...candidates.filter(c => !c.critical)];
  for (const c0 of order) {
    if (items.length >= p.slotsLeft) break;
    const room = p.budget - used;
    if (room < W.minBlock) break;
    let minutes = c0.minutes;
    if (minutes > room) { if (c0.kind === "task" && c0.minutes > room) continue; minutes = Math.floor(room / 5) * 5; if (minutes < W.minBlock) continue }
    if (c0.role === "review" && reviews + minutes > reviewCap) continue;
    // A short break after every 50 minutes of work, counted in the day.
    const needBreak = items.length > 0 && sinceBreak + minutes > W.breakEvery;
    if (needBreak && used + W.breakMinutes + minutes > p.budget) continue;
    if (needBreak) { used += W.breakMinutes; breaks++; sinceBreak = 0 }
    items.push({ ...c0, minutes }); used += minutes; sinceBreak += minutes;
    if (c0.role === "review") reviews += minutes;
  }
  const note = items.length ? null : candidates.length ? "Nothing on record fits in the time you have today." : "Nothing is due or in progress today.";
  return { items, minutes: used, breaks, criticalExam, note };
}

// Whether the model's day keeps the rules. adds: what it would add, in order.
export function validatePlan(adds: Array<{ ref: string; minutes: number | null }>, p: PlanInputs, candidates: Candidate[]): { ok: true } | { ok: false; problems: string[] } {
  const W = PLAN_V2;
  const byRef = new Map(candidates.map(c => [c.ref, c]));
  const problems: string[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const a of adds) {
    const c = byRef.get(a.ref);
    if (!c) { problems.push(`${a.ref} is not a candidate (unknown, already planned, or completed and not due for review)`); continue }
    if (seen.has(a.ref)) problems.push(`${a.ref} twice`);
    seen.add(a.ref);
    const m = a.minutes ?? c.minutes;
    if (m < 10 || m > W.maxBlock) problems.push(`${c.title}: ${m} minutes is outside 10–${W.maxBlock}`);
    // Lengths may move, within limits: never past 1.5x what code worked out
    // (a block shrunk for being skipped stays short).
    else if (m > Math.max(c.minutes * 1.5, c.minutes + 10)) problems.push(`${c.title}: ${m} minutes, more than 1.5x the ${c.minutes} worked out`);
    total += m;
  }
  if (adds.length > p.slotsLeft) problems.push(`${adds.length} items, the day takes ${p.slotsLeft}`);
  if (total > p.budget) problems.push(`${total} minutes, the day has ${p.budget}`);
  const critical = candidates.filter(c => c.critical);
  const criticalFits = critical.reduce((s, c) => s + c.minutes, 0) <= p.budget && critical.length <= p.slotsLeft;
  if (criticalFits) for (const c of critical) if (!seen.has(c.ref)) problems.push(`${c.title} is exam-critical and fits, but is missing`);
  return problems.length ? { ok: false, problems } : { ok: true };
}
