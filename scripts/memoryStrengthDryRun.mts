// MASTERY_V2 dry run (29 Nov): read-only. For every studied topic on the
// database in DATABASE_URL, the memory-strength label and percent today next
// to the old bar (masteryProbability), the label distribution, and every
// topic whose bar would move more than 30 points. Writes nothing.
//
//   npx tsx --tsconfig tsconfig.json scripts/memoryStrengthDryRun.mts
import { prisma } from "@repo/db/client";
import { memoryStrength, type MemoryLabel } from "../packages/api/src/nova/engines/memory-strength";
import { normalizeTopicName } from "../packages/api/src/nova/engines/topic-mastery-engine";

const key = (s: string, n: string) => `${s}\n${normalizeTopicName(n).toLowerCase()}`;
const now = new Date();
const sessions = await prisma.novaStudySession.findMany({
  where: { status: "completed", activityType: { not: "self_reported" }, subjectId: { not: null }, topicName: { not: null }, durationMinutes: { gte: 10 } },
  select: { profileId: true, subjectId: true, topicName: true, sessionDate: true, durationMinutes: true, executionReport: true },
});
const by = new Map<string, Array<{ at: Date; minutes: number; outcome: string | null; timed: boolean }>>();
for (const s of sessions) {
  const k = key(s.subjectId!, s.topicName!);
  const o = (s.executionReport as { outcome?: unknown } | null)?.outcome;
  (by.get(k) ?? by.set(k, []).get(k)!).push({ at: new Date(s.sessionDate.getTime() + s.durationMinutes * 60_000), minutes: s.durationMinutes, outcome: typeof o === "string" ? o : null, timed: true });
}
const topics = await prisma.novaTopicMastery.findMany({ where: { archivedAt: null }, select: { id: true, name: true, subjectId: true, masteryProbability: true, reviewCount: true } });
const labels: Record<MemoryLabel, number> = { new: 0, strong: 0, solid: 0, getting_there: 0, shaky: 0 };
const moved: Array<{ topic: string; old: number; now: number; label: string; sessions: number }> = [];
let withOld = 0, unrated = 0;
for (const t of topics) {
  const list = by.get(key(t.subjectId, t.name)) ?? [];
  const m = memoryStrength(list, now);
  labels[m.label]++;
  unrated += list.filter(x => !x.outcome).length;
  if (t.reviewCount > 0) {
    withOld++;
    const old = Math.round(t.masteryProbability * 100);
    if (m.percent !== null && Math.abs(m.percent - old) > 30) moved.push({ topic: t.id, old, now: m.percent, label: m.label, sessions: m.sessions });
  }
}
console.log(JSON.stringify({ topics: topics.length, countedSessions: sessions.length, unratedSessions: unrated, labels, topicsWithOldBar: withOld, movedOver30: moved.length, moved: moved.slice(0, 40) }, null, 2));
await prisma.$disconnect();
