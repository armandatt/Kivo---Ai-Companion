/**
 * Nova Tutor's kept conversation and its quick checks (1 Dec) — real Postgres.
 *
 * A conversation is read back as written (a reload, another tab, another
 * device), only on the learner's own note; a write against an older version
 * is refused with what is stored; it is bounded; it goes with the note. A
 * checked answer is logged with the note's topic, and moves no mastery.
 *
 *   NOVA_TEST_DATABASE_URL=postgresql://... npx tsx --test src/nova/__integration__/nova-tutor-persist.itest.ts
 */

import "./test-database.js";
import { test, after } from "node:test";
import assert from "node:assert/strict";

process.env.TELEGRAM_BOT_TOKEN = "";

const { prisma } = await import("@repo/db/client");
const { seedLearner, dropLearners } = await import("../__eval__/seed.js");
const { createNote, deleteNote } = await import("../product/notes.js");
const { loadStudyStructure } = await import("../product/setup-edit.js");
const { loadTutorConversation, saveTutorConversation, TUTOR_KEEP } = await import("../product/tutor-conversations.js");
const { recordTutorCheck } = await import("../product/tutor-checks.js");
const { tutorOnNote } = await import("../product/note-tutor.js");

const ids: string[] = [];
const STAMP = Date.now();
after(async () => { await dropLearners(ids); await prisma.$disconnect(); });

const turn = (id: string, at: number) => ({ id, role: "learner", ask: { mode: "explain", message: id }, at });

test("a conversation is kept per note, guarded by its version, the learner's own only, and goes with the note", async () => {
  const a = await seedLearner({ name: "Asha", subjects: [] }, `persist_${STAMP}_a`);
  const r = await seedLearner({ name: "Ravi", subjects: [] }, `persist_${STAMP}_r`);
  ids.push(a.id, r.id);
  const note = await createNote(a.profileId, { title: "OS", body: "Deadlocks." });
  assert.ok(note.ok);
  const noteId = note.note.id;

  assert.deepEqual(await loadTutorConversation(a.profileId, noteId), { entries: [], version: 0, updatedAt: null });
  const first = await saveTutorConversation(a.profileId, noteId, { entries: [turn("t1", 1)], version: 0 });
  assert.deepEqual(first, { ok: true, version: 1 });
  // Another device reads it back.
  const read = await loadTutorConversation(a.profileId, noteId);
  assert.equal(read!.version, 1);
  assert.deepEqual((read!.entries as Array<{ id: string }>).map(e => e.id), ["t1"]);

  // A write from a tab that read version 0 is refused with what is stored.
  const stale = await saveTutorConversation(a.profileId, noteId, { entries: [turn("t9", 9)], version: 0 });
  assert.equal(stale.ok, false);
  assert.ok(!stale.ok && stale.error === "conflict" && stale.current.version === 1);
  assert.deepEqual(await saveTutorConversation(a.profileId, noteId, { entries: [turn("t1", 1), turn("t2", 2)], version: 1 }), { ok: true, version: 2 });

  // Bounded, and only turns the panel knows.
  const many = Array.from({ length: TUTOR_KEEP + 10 }, (_, i) => turn(`m${i}`, i));
  await saveTutorConversation(a.profileId, noteId, { entries: [...many, { role: "system", id: "x" }], version: 2 });
  const kept = (await loadTutorConversation(a.profileId, noteId))!.entries as Array<{ id: string }>;
  assert.equal(kept.length, TUTOR_KEEP);
  assert.equal(kept.at(-1)!.id, `m${TUTOR_KEEP + 9}`);

  // Ravi can neither read nor write Asha's.
  assert.equal(await loadTutorConversation(r.profileId, noteId), null);
  assert.deepEqual(await saveTutorConversation(r.profileId, noteId, { entries: [], version: 3 }), { ok: false, error: "not_found" });
  assert.deepEqual(await saveTutorConversation(a.profileId, noteId, { entries: "nope", version: 3 }), { ok: false, error: "invalid" });

  // Deleting the note deletes its conversation.
  await deleteNote(a.profileId, noteId);
  assert.equal(await prisma.novaTutorConversation.count({ where: { noteId } }), 0);
});

test("a checked answer is logged with the note's topic and moves no mastery", async () => {
  const a = await seedLearner({ name: "Meera", subjects: [{ name: "Operating Systems", topics: ["Deadlocks"] }] }, `persist_${STAMP}_c`);
  ids.push(a.id);
  const subject = (await loadStudyStructure(a.profileId)).subjects[0]!;
  const note = await createNote(a.profileId, { title: "OS", body: "# Deadlocks\n\nFour conditions.", subjectId: subject.id, topicName: "Deadlocks" });
  assert.ok(note.ok);
  const before = await prisma.novaTopicMastery.findMany({ where: { subjectId: subject.id }, select: { id: true, masteryProbability: true, reviewCount: true, nextReviewAt: true } });

  const exercise = { question: "Name the four conditions.", kind: "open", choices: [], answer: "ME, H&W, NP, CW", hint: null, basis: "notes" };
  const generate = async () => JSON.stringify({ sections: [], steps: [], exercise: null, quiz: [], ideas: [], cards: [], verdict: { result: "partly", feedback: "Three of four.", next: "Add circular wait." }, organize: null, related: [], followUps: [], notInSources: false });
  const out = await tutorOnNote(a.profileId, note.note.id, { mode: "evaluate", exercise, answer: "mutual exclusion, hold and wait, no preemption", origin: "quiz_me" }, generate as never, undefined, undefined, {
    recordCheck: c => recordTutorCheck(a.profileId, c),
  });
  assert.ok(out.ok && out.verdict?.result === "partly");
  const rows = await prisma.novaTutorCheck.findMany({ where: { profileId: a.profileId } });
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.origin, "quiz_me");
  assert.equal(rows[0]!.result, "partly");
  assert.equal(rows[0]!.correct, false);
  assert.equal(rows[0]!.topicId, before[0]!.id);
  assert.equal(rows[0]!.question, "Name the four conditions.");
  const after = await prisma.novaTopicMastery.findMany({ where: { subjectId: subject.id }, select: { id: true, masteryProbability: true, reviewCount: true, nextReviewAt: true } });
  assert.deepEqual(after, before, "no mastery, review or count moved");

  // Without the route's recorder (tests, the eval), nothing is stored.
  await tutorOnNote(a.profileId, note.note.id, { mode: "evaluate", exercise, answer: "x" }, generate as never);
  assert.equal(await prisma.novaTutorCheck.count({ where: { profileId: a.profileId } }), 1);
});
