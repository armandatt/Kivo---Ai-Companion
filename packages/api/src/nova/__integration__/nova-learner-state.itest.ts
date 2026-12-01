/**
 * Planner v2's reads (1 Dec): every read is the learner's own and nobody
 * else's, and the snapshot is built from them. Real Postgres.
 *
 *   NOVA_TEST_DATABASE_URL=postgresql://... npx tsx --test src/nova/__integration__/nova-learner-state.itest.ts
 */
import "./test-database.js";
import { test, after } from "node:test";
import assert from "node:assert/strict";

process.env.TELEGRAM_BOT_TOKEN = ""; process.env.GEMINI_API_KEY = ""; process.env.OPENAI_API_KEY = ""; process.env.ANTHROPIC_API_KEY = "";

const { prisma } = await import("@repo/db/client");
const { seedLearner, dropLearners } = await import("../__eval__/seed.js");
const S = await import("../product/learner-state.js");
const { buildPlanningSnapshot, progressFacts } = await import("../product/planning-snapshot.js");

const STAMP = Date.now();
const ids: string[] = [];
after(async () => { await dropLearners(ids); await prisma.$disconnect() });

test("each read is the learner's own; another learner sees none of it", async () => {
  const A = await seedLearner({
    name: "Asha", subjects: [{ name: `OS ${STAMP}`, topics: ["Processes", "Deadlocks", "Paging"] }],
    status: { [`OS ${STAMP}/Processes`]: { status: "completed", daysAgo: 1 }, [`OS ${STAMP}/Deadlocks`]: { status: "in_progress", daysAgo: 2 } },
    sessions: [{ topic: `OS ${STAMP}/Processes`, daysAgo: 12, minutes: 30, outcome: "okay" }, { topic: `OS ${STAMP}/Deadlocks`, daysAgo: 1, minutes: 25 }],
    exams: [{ subject: `OS ${STAMP}`, title: "OS exam", inDays: 3 }], tasks: [{ title: "Lab report", dueInDays: 1, estimate: 40 }],
    undone: [{ topic: `OS ${STAMP}/Paging`, daysAgo: [1, 2, 3] }],
  }, `a_${STAMP}`); ids.push(A.id);
  const B = await seedLearner({ name: "Bilal", subjects: [] }, `b_${STAMP}`); ids.push(B.id);

  const changes = await S.getRecentStatusChanges(A.profileId);
  assert.equal(changes[0]!.topic, "Processes"); assert.equal(changes[0]!.status, "completed");
  const due = await S.getDueReviews(A.profileId);
  assert.deepEqual(due.map(t => t.name), ["Processes"], "a completed topic still comes back as a due review");
  assert.equal((await S.getUpcomingDeadlines(A.profileId)).length, 2);
  assert.equal((await S.getOpenTasks(A.profileId))[0]!.title, "Lab report");
  assert.equal((await S.getRecentSessions(A.profileId, 30)).length, 2);
  const history = await S.getPlanHistory(A.profileId);
  assert.equal(history.skipped[0]?.skippedDays, 3);

  // B: nothing of A's, by every read.
  assert.deepEqual(await S.getTopicProgress(B.profileId), []);
  assert.deepEqual(await S.getRecentStatusChanges(B.profileId), []);
  assert.deepEqual(await S.getDueReviews(B.profileId), []);
  assert.deepEqual(await S.getUpcomingDeadlines(B.profileId), []);
  assert.deepEqual(await S.getOpenTasks(B.profileId), []);
  assert.deepEqual(await S.getRecentSessions(B.profileId, 30), []);
  assert.deepEqual((await S.getPlanHistory(B.profileId)).days, []);
  const bFacts = (await progressFacts(B.profileId)).join("\n");
  assert.match(bFacts, /no topic is marked completed yet/);
  assert.doesNotMatch(bFacts, /Processes|Deadlocks|OS exam|Lab report/);

  // A's snapshot: the exam pushes Paging (not started) and Deadlocks; the
  // completed topic is only a review; Paging, skipped 3 days, is shorter.
  const snap = await buildPlanningSnapshot(A.profileId, A.id);
  const byTitle = new Map(snap.candidates.map(c => [c.title, c]));
  assert.equal(byTitle.get("Processes")?.role, "review");
  assert.ok(byTitle.get("Paging")!.critical);
  assert.match(byTitle.get("Paging")!.reason, /skipped 3 days running/);
  assert.ok(snap.draft.minutes <= snap.inputs.budget);
  assert.match((await progressFacts(A.profileId)).join("\n"), /COMPLETED \(newest first\): "Processes"/);
});
