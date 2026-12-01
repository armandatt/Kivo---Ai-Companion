// A learner built from a small spec (planner v2's integration tests and the
// planning eval, 1 Dec). Real Postgres only: import test-database first.

import { prisma } from "@repo/db/client";
import { ensureSetupProfile } from "../product/setup";
import { applyStudyEdits, loadStudyStructure } from "../product/setup-edit";
import { createTask } from "../product/tasks";
import { savePlanSettings } from "../product/plan-runs";

export interface LearnerSpec {
  name: string;
  timezone?: string;
  dailyMinutes?: number;
  settings?: { dayStart?: number; dayEnd?: number; focusPerDay?: number; avoidDays?: number[] };
  subjects: Array<{ name: string; topics: string[] }>;
  // "Subject/Topic" → status, with how many days ago it was set.
  status?: Record<string, { status: "in_progress" | "completed"; daysAgo: number }>;
  sessions?: Array<{ topic?: string; daysAgo: number; minutes: number; planned?: number; outcome?: string; abandoned?: boolean }>;
  exams?: Array<{ subject: string; title: string; inDays: number }>;
  tasks?: Array<{ title: string; dueInDays?: number; estimate?: number; priority?: "low" | "medium" | "high" }>;
  // Earlier days' saved plans: items left undone on the days given.
  undone?: Array<{ topic: string; daysAgo: number[] }>;
}

const DAY = 86_400_000;
const dayStr = (d: Date) => d.toISOString().slice(0, 10);

export async function seedLearner(spec: LearnerSpec, tag: string, now = new Date()) {
  const id = `web:plan_${tag}`;
  await prisma.messengerUser.create({ data: { platform: "web", platformChatId: id, persona: "nova", displayName: spec.name } });
  const profileId = (await ensureSetupProfile(id))!.profileId;
  await prisma.novaAcademicProfile.update({ where: { id: profileId }, data: { onboardingComplete: true, timezone: spec.timezone ?? "UTC", dailyStudyMinutes: spec.dailyMinutes ?? 120 } });
  if (spec.settings) await savePlanSettings(profileId, { dayStart: 0, dayEnd: 24 * 60, focusPerDay: 240, bufferMinutes: 10, avoidDays: [], ...spec.settings });
  else await savePlanSettings(profileId, { dayStart: 0, dayEnd: 24 * 60, focusPerDay: 240, bufferMinutes: 10, avoidDays: [] });
  if (spec.subjects.length) {
    const s = await loadStudyStructure(profileId);
    const r = await applyStudyEdits(profileId, { version: s.version, edits: spec.subjects.map(x => ({ op: "add_subject", name: x.name, topics: x.topics })) });
    if (!r.ok) throw new Error(`seed ${spec.name}: ${JSON.stringify(r)}`);
  }
  const st = await loadStudyStructure(profileId);
  const subject = (n: string) => st.subjects.find(s => s.name === n)!;
  const topicOf = (path: string) => { const [s, t] = path.split("/"); const sub = subject(s!); return { sub, topic: sub.topics.find(x => x.name === t)! } };
  for (const [path, v] of Object.entries(spec.status ?? {})) {
    const { topic } = topicOf(path);
    await prisma.novaTopicMastery.update({ where: { id: topic.id }, data: { status: v.status, statusChangedAt: new Date(now.getTime() - v.daysAgo * DAY) } });
  }
  for (const s of spec.sessions ?? []) {
    const at = new Date(now.getTime() - s.daysAgo * DAY - s.minutes * 60_000);
    const t = s.topic ? topicOf(s.topic) : null;
    await prisma.novaStudySession.create({ data: {
      profileId, subjectId: t?.sub.id ?? null, topicName: t?.topic.name ?? null, currentFocus: t ? null : "Focus",
      durationMinutes: s.minutes, plannedDurationMinutes: s.planned ?? s.minutes, status: s.abandoned ? "abandoned" : "completed", sessionDate: at,
      executionReport: { outcome: s.outcome ?? "good" },
    } as never });
    if (t && !s.abandoned) await prisma.novaTopicMastery.update({ where: { id: t.topic.id }, data: { lastStudiedAt: at, reviewCount: { increment: 1 } } });
  }
  for (const e of spec.exams ?? []) await prisma.novaExam.create({ data: { profileId, subjectId: subject(e.subject).id, title: e.title, scheduledAt: new Date(now.getTime() + e.inDays * DAY + 3 * 3_600_000) } });
  for (const t of spec.tasks ?? []) await createTask(profileId, { title: t.title, ...(t.dueInDays !== undefined ? { dueDay: dayStr(new Date(now.getTime() + t.dueInDays * DAY)) } : {}), ...(t.estimate ? { estimatedMinutes: t.estimate } : {}), ...(t.priority ? { priority: t.priority } : {}) }, { now });
  for (const u of spec.undone ?? []) {
    const { topic, sub } = topicOf(u.topic);
    for (const d of u.daysAgo) {
      const day = dayStr(new Date(now.getTime() - d * DAY));
      await prisma.novaDayFlow.upsert({
        where: { profileId_day: { profileId, day } },
        create: { profileId, day, saved: true, version: 1, items: [{ id: `u${d}`, kind: "topic", taskId: null, topicId: topic.id, title: topic.name, subjectName: sub.name, topicName: topic.name, minutes: 50, status: "planned", at: null, sessionId: null, addedBy: "learner" }] as never },
        update: {},
      });
    }
  }
  return { id, profileId };
}

export async function dropLearners(ids: string[]) {
  await prisma.messengerUser.deleteMany({ where: { platformChatId: { in: ids } } });
}
