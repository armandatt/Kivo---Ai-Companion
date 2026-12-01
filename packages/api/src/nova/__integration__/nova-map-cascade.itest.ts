/**
 * Deleting whole maps safely, and no duplicate maps (1 Dec) — real Postgres.
 *
 * Cascade: the preview's counts are what is there; one Recently deleted item
 * holds the whole tree (notes too, when chosen); a restore brings it all back
 * with the same ids and links; sessions are never deleted. Kivo Connect: one
 * plan of up to 10 maps, approved once, with the learner's notes choice.
 * Duplicates: an assistant's build adds to the subject it names (an imported
 * copy included); a map imported before is offered Update / Copy, and Update
 * merges without changing the learner's own content.
 *
 *   NOVA_TEST_DATABASE_URL=postgresql://... npx tsx --test src/nova/__integration__/nova-map-cascade.itest.ts
 */

import "./test-database.js";
import { test, after } from "node:test";
import assert from "node:assert/strict";

process.env.TELEGRAM_BOT_TOKEN = "";
process.env.GEMINI_API_KEY = "";
process.env.OPENAI_API_KEY = "";

const { prisma } = await import("@repo/db/client");
const { ensureSetupProfile } = await import("../product/setup.js");
const { applyStudyEdits, loadStudyStructure } = await import("../product/setup-edit.js");
const { createNote, getNote, updateNote } = await import("../product/notes.js");
const { deleteMap, previewMapDeletion, restoreKnowledge, listDeletedKnowledge } = await import("../product/workspaces.js");
const { previewChanges, applyChanges } = await import("../../connect/changes.js");
const { planMapBuild } = await import("../../connect/curation.js");
const { exportMap } = await import("../../portable/export.js");
const { previewImport, startImport } = await import("../../portable/import.js");

const STAMP = Date.now();
const ids: string[] = [];
let n = 0;
async function learner() {
  const id = `web:cascade_${STAMP}_${n++}`;
  ids.push(id);
  await prisma.messengerUser.create({ data: { platform: "web", platformChatId: id, persona: "nova", displayName: "Asha" } });
  const profileId = (await ensureSetupProfile(id))!.profileId;
  await prisma.novaAcademicProfile.update({ where: { id: profileId }, data: { onboardingComplete: true } });
  return { id, profileId };
}
after(async () => {
  await prisma.messengerUser.deleteMany({ where: { platformChatId: { in: ids } } });
  await prisma.$disconnect();
});

async function edit(profileId: string, edits: unknown[]) {
  const s = await loadStudyStructure(profileId);
  const r = await applyStudyEdits(profileId, { version: s.version, edits });
  assert.ok(r.ok, JSON.stringify(r));
  return r.structure;
}

// IMD › Monsoon (2 topics, one studied) and IMD › Cyclones (1 topic); 2 notes.
async function imd(name = "IMD") {
  const who = await learner();
  await edit(who.profileId, [
    { op: "add_subject", name, topics: ["Forecasting"] },
    { op: "add_subject", name: "Monsoon", topics: ["Onset", "Withdrawal"], parentName: name },
    { op: "add_subject", name: "Cyclones", topics: ["Naming"], parentName: name },
  ]);
  const st = await loadStudyStructure(who.profileId);
  const root = st.subjects.find(s => s.name === name)!, monsoon = st.subjects.find(s => s.name === "Monsoon")!;
  const onset = monsoon.topics.find(t => t.name === "Onset")!;
  await prisma.novaTopicMastery.update({ where: { id: onset.id }, data: { reviewCount: 1, lastStudiedAt: new Date() } });
  const session = await prisma.novaStudySession.create({ data: { profileId: who.profileId, subjectId: monsoon.id, topicId: onset.id, topicName: "Onset", status: "completed", durationMinutes: 25 } });
  const n1 = await createNote(who.profileId, { title: "Onset dates", body: "Kerala, 1 June.", subjectId: monsoon.id, topicName: "Onset" });
  const n2 = await createNote(who.profileId, { title: "Cyclone names", body: "A list.", subjectId: st.subjects.find(s => s.name === "Cyclones")!.id });
  assert.ok(n1.ok && n2.ok);
  return { ...who, root, monsoon, onset, session, noteIds: [n1.note.id, n2.note.id] };
}

test("the preview's counts are the tree as it is; notes deleted too go into the one trash item, and a restore brings everything back", async () => {
  const m = await imd();
  const keep = await previewMapDeletion(m.id, m.profileId, { subjectId: m.root.id });
  assert.deepEqual(keep!.counts, { subjects: 3, topics: 4, studiedTopics: 1, notes: 2, savedPages: 0, sessions: 1, tasks: 0 });
  assert.deepEqual(keep!.tree!.map(t => [t.name, t.depth, t.topics, t.notes]), [["IMD", 0, 1, 0], ["Cyclones", 1, 1, 1], ["Monsoon", 1, 2, 1]]);
  assert.equal(keep!.notesChoice, "keep");

  const scope = await previewMapDeletion(m.id, m.profileId, { subjectId: m.root.id }, "delete", "delete");
  const out = await deleteMap(m.id, m.profileId, { subjectId: m.root.id }, scope!.fingerprint, new Date(), "delete", "delete");
  assert.ok(out.ok && out.trashId, JSON.stringify(out));
  assert.equal(await prisma.novaSubject.count({ where: { profileId: m.profileId } }), 0);
  assert.equal(await prisma.novaNote.count({ where: { id: { in: m.noteIds } } }), 0, "the notes went too");
  assert.ok(await prisma.novaStudySession.findUnique({ where: { id: m.session.id } }), "sessions are never deleted");
  const trash = await listDeletedKnowledge(m.profileId);
  assert.equal(trash.length, 1, "one restorable unit");
  assert.deepEqual(trash[0]!.holds, { subjects: 3, topics: 4, dates: 0, notes: 2 });

  const back = await restoreKnowledge(m.profileId, out.trashId!);
  assert.ok(back.ok, JSON.stringify(back));
  const st = await loadStudyStructure(m.profileId);
  assert.deepEqual(st.subjects.map(s => s.name).sort(), ["Cyclones", "IMD", "Monsoon"]);
  assert.equal(st.subjects.find(s => s.name === "Monsoon")!.parentId, m.root.id, "the tree as it was");
  const note = await getNote(m.profileId, m.noteIds[0]!);
  assert.equal(note!.body, "Kerala, 1 June.");
  assert.equal(note!.subjectId, m.monsoon.id); assert.equal(note!.topicName, "Onset");
  assert.equal((await prisma.novaStudySession.findUnique({ where: { id: m.session.id } }))!.topicId, m.onset.id);
  assert.ok(await prisma.novaTopicMastery.findUnique({ where: { id: m.onset.id } }), "the studied topic, same id");
});

test("kept notes go to Unfiled and come back filed on restore", async () => {
  const m = await imd();
  const scope = await previewMapDeletion(m.id, m.profileId, { subjectId: m.root.id });
  const out = await deleteMap(m.id, m.profileId, { subjectId: m.root.id }, scope!.fingerprint);
  assert.ok(out.ok);
  const unfiled = await getNote(m.profileId, m.noteIds[0]!);
  assert.equal(unfiled!.subjectId, null); assert.equal(unfiled!.topicName, null);
  assert.ok((await restoreKnowledge(m.profileId, out.ok ? out.trashId! : "")).ok);
  const refiled = await getNote(m.profileId, m.noteIds[0]!);
  assert.equal(refiled!.subjectId, m.monsoon.id); assert.equal(refiled!.topicName, "Onset");
});

test("Kivo Connect: one plan deletes several maps with the learner's notes choice; each is its own restorable item", async () => {
  const m = await imd();
  await edit(m.profileId, [{ op: "add_subject", name: "IMD (imported)", topics: ["Forecasting", "Radar"] }]);
  const copy = (await loadStudyStructure(m.profileId)).subjects.find(s => s.name === "IMD (imported)")!;
  const changes = [{ op: "delete_map" as const, subjectId: copy.id, notes: "ask" as const }, { op: "delete_map" as const, subjectId: m.root.id, notes: "ask" as const }];
  const p = await previewChanges(m.profileId, changes);
  assert.equal(p.report.status, "preview");
  assert.deepEqual(p.items.map(i => [i.name, i.counts?.topics, i.choice]), [["IMD (imported)", 2, "notes"], ["IMD", 4, "notes"]]);
  assert.match(p.summary[1]!, /IMD.*3 subjects, 4 topics \(1 studied\), 2 notes; you choose what happens to the notes/);
  assert.equal(await prisma.novaSubject.count({ where: { profileId: m.profileId } }), 4, "a preview writes nothing");

  const r = await applyChanges(m.profileId, changes, { expectVersion: p.state.structure.version, notes: "delete" });
  assert.equal(r.status, "completed", JSON.stringify(r));
  assert.equal(await prisma.novaSubject.count({ where: { profileId: m.profileId } }), 0);
  assert.equal(await prisma.novaNote.count({ where: { id: { in: m.noteIds } } }), 0);
  assert.ok(r.items.every(i => i.undo?.kind === "trash"));
  assert.equal((await listDeletedKnowledge(m.profileId)).length, 2);
});

test("an assistant's build adds to the subject it names, an imported copy included, unless it asks for a new one", async () => {
  const who = await learner();
  await edit(who.profileId, [{ op: "add_subject", name: "IMD (imported)", topics: ["Forecasting"] }]);
  const st = await loadStudyStructure(who.profileId);
  const plan = planMapBuild(st, { subjectName: "IMD", outline: [{ name: "Forecasting" }, { name: "Radar" }] });
  assert.equal(plan.subject.exists, true); assert.equal(plan.subject.name, "IMD (imported)");
  const r = await applyChanges(who.profileId, plan.changes);
  assert.equal(r.counts.failed, 0, JSON.stringify(r));
  const after = await loadStudyStructure(who.profileId);
  assert.equal(after.subjects.length, 1, "no second map");
  assert.deepEqual(after.subjects[0]!.topics.map(t => t.name).sort(), ["Forecasting", "Radar"]);
  const separate = planMapBuild(after, { subjectName: "IMD (imported)", outline: [{ name: "X" }], newSubject: true });
  assert.equal(separate.subject.exists, false); assert.equal(separate.subject.name, "IMD (imported) (2)");
});

test("a map imported before is recognised in a new export: asked first, Update merges without changing the learner's content, Copy makes a separate map", async () => {
  const A = await imd("Meteorology");
  const first = await exportMap(A.profileId, { rootSubjectId: A.root.id, license: "cc-by-4.0" });
  assert.ok(first.ok);
  const B = await learner();
  const made = await startImport(B.profileId, first.bytes);
  assert.ok(made.ok && made.status === "complete", JSON.stringify(made));
  const bNotes = await prisma.novaNote.findMany({ where: { profileId: B.profileId, title: "Onset dates" } });
  assert.equal(bNotes.length, 1);
  assert.ok((await updateNote(B.profileId, bNotes[0]!.id, { body: "My own words." })).ok);

  // The creator adds a topic and a note, and exports again: a new package id.
  const monsoon = (await loadStudyStructure(A.profileId)).subjects.find(s => s.name === "Monsoon")!;
  await edit(A.profileId, [{ op: "add_topics", subjectId: monsoon.id, names: ["Break spells"] }]);
  assert.ok((await createNote(A.profileId, { title: "Break spells", body: "Pauses.", subjectId: monsoon.id })).ok);
  const second = await exportMap(A.profileId, { rootSubjectId: A.root.id, license: "cc-by-4.0" });
  assert.ok(second.ok);

  const pre = await previewImport(B.profileId, second.bytes);
  assert.ok(pre.ok && pre.existing, JSON.stringify(pre));
  assert.equal(pre.existing!.same, false);
  assert.equal(pre.update!.topics, 1); assert.equal(pre.update!.notes, 1); assert.equal(pre.update!.kept.notes, 2);
  const asked = await startImport(B.profileId, second.bytes);
  assert.ok(!asked.ok && asked.reason === "already_imported", JSON.stringify(asked));
  const before = await loadStudyStructure(B.profileId);
  assert.equal(before.subjects.length, 3, "nothing made while asking");

  const merged = await startImport(B.profileId, second.bytes, { mode: "update" });
  assert.ok(merged.ok && merged.status === "complete" && merged.merged, JSON.stringify(merged));
  const st = await loadStudyStructure(B.profileId);
  assert.equal(st.subjects.length, 3, "the same map, no copy");
  assert.ok(st.subjects.find(s => s.name === "Monsoon")!.topics.some(t => t.name === "Break spells"));
  assert.equal((await getNote(B.profileId, bNotes[0]!.id))!.body, "My own words.", "the learner's note is not overwritten");
  assert.equal(await prisma.novaNote.count({ where: { profileId: B.profileId, title: "Onset dates" } }), 1);
  assert.equal(await prisma.novaNote.count({ where: { profileId: B.profileId, title: "Break spells" } }), 1);

  const copy = await startImport(B.profileId, second.bytes, { mode: "copy" });
  assert.ok(copy.ok && copy.status === "complete", JSON.stringify(copy));
  assert.ok((await loadStudyStructure(B.profileId)).subjects.some(s => s.name === "Meteorology (imported)"));
});

// ── 2 Dec: cascade ops, plans in order, telling maps apart, batches, duplicates ──
const { duplicateGroups } = await import("../product/map-identity.js");
const { timeIn } = await import("../../connect/map-deletion.js");

test("a plan is checked in order: every topic, then its subject, previews and runs in any order; removing twice is refused", async () => {
  const who = await learner();
  await edit(who.profileId, [{ op: "add_subject", name: "Old copy", topics: ["A"] }]);
  let st = await loadStudyStructure(who.profileId);
  const s = st.subjects[0]!;
  await edit(who.profileId, [{ op: "add_topics", subjectId: s.id, names: ["A1"], parentName: "A" }]);
  st = await loadStudyStructure(who.profileId);
  const a = st.subjects[0]!.topics.find(t => t.name === "A")!, a1 = st.subjects[0]!.topics.find(t => t.name === "A1")!;
  const plan = [{ op: "remove_topic" as const, topicId: a.id }, { op: "remove_topic" as const, topicId: a1.id }, { op: "remove_subject" as const, subjectId: s.id }];
  const p = await previewChanges(who.profileId, plan);
  assert.equal(p.report.status, "preview", JSON.stringify(p.report.items));
  const r = await applyChanges(who.profileId, plan, { expectVersion: p.state.structure.version });
  assert.equal(r.status, "completed", JSON.stringify(r.items));
  assert.equal((await loadStudyStructure(who.profileId)).subjects.length, 0);

  await edit(who.profileId, [{ op: "add_subject", name: "Twice", topics: ["X"] }]);
  const t = (await loadStudyStructure(who.profileId)).subjects[0]!.topics[0]!;
  const twice = await previewChanges(who.profileId, [{ op: "remove_topic", topicId: t.id }, { op: "remove_topic", topicId: t.id }]);
  assert.equal(twice.report.status, "failed");
  const full = await previewChanges(who.profileId, [{ op: "remove_subject", subjectId: (await loadStudyStructure(who.profileId)).subjects[0]!.id }]);
  assert.match(full.report.items[0]!.message, /cascade: true/);
});

test("remove_subject cascade takes a 3-level subject; tasks are unfiled, today's block is removed and a past day's kept as a focus item; restore puts both back", async () => {
  const m = await imd();
  await edit(m.profileId, [{ op: "add_subject", name: "Deep", topics: ["Bottom"], parentName: "Monsoon" }]);
  const task = await prisma.novaTask.create({ data: { profileId: m.profileId, title: "Revise onset", subjectId: m.monsoon.id, topicName: "Onset" } });
  const day = new Date().toISOString().slice(0, 10);
  const item = { id: "i1", kind: "topic", taskId: null, topicId: m.onset.id, title: "Onset", subjectName: "Monsoon", topicName: "Onset", minutes: 25, status: "planned", at: null, sessionId: null };
  const other = { ...item, id: "i0", kind: "focus", topicId: null, title: "Stretch" };
  const flow = await prisma.novaDayFlow.create({ data: { profileId: m.profileId, day, items: [other, item], saved: true } });
  const past = await prisma.novaDayFlow.create({ data: { profileId: m.profileId, day: "2026-11-01", items: [{ ...item, id: "p1" }], saved: true } });
  const change = [{ op: "remove_subject" as const, subjectId: m.root.id, cascade: true }];
  const p = await previewChanges(m.profileId, change);
  assert.equal(p.report.status, "preview", JSON.stringify(p.report.items));
  assert.equal(p.items[0]!.counts!.subjects, 4);
  const r = await applyChanges(m.profileId, change, { expectVersion: p.state.structure.version });
  assert.equal(r.status, "completed", JSON.stringify(r.items));
  assert.match(r.items[0]!.message, /1 task unfiled; 1 plan block removed from today or later \(Onset, .*\); 1 past or started block kept as plain focus items/);
  assert.equal(await prisma.novaSubject.count({ where: { profileId: m.profileId } }), 0);
  const t = await prisma.novaTask.findUnique({ where: { id: task.id } });
  assert.ok(t && t.subjectId === null, "the task stays, unfiled");
  const today = (await prisma.novaDayFlow.findUnique({ where: { id: flow.id } }))!.items as Array<{ id: string }>;
  assert.deepEqual(today.map(i => i.id), ["i0"], "today's block on the deleted topic is gone; the rest of the day stays");
  const kept = (await prisma.novaDayFlow.findUnique({ where: { id: past.id } }))!.items as Array<{ kind: string; topicId: string | null; title: string }>;
  assert.deepEqual([kept[0]!.kind, kept[0]!.topicId, kept[0]!.title], ["focus", null, "Onset"]);
  assert.ok(await prisma.novaStudySession.findUnique({ where: { id: m.session.id } }));
  assert.ok((await restoreKnowledge(m.profileId, r.items[0]!.undo!.kind === "trash" ? r.items[0]!.undo!.trashId : "")).ok);
  const back = (await prisma.novaDayFlow.findUnique({ where: { id: flow.id } }))!.items as Array<{ id: string; kind: string; topicId: string | null }>;
  assert.deepEqual(back.map(i => [i.id, i.kind, i.topicId]), [["i0", "focus", null], ["i1", "topic", m.onset.id]], "today's block is back where it was");
  const pastBack = (await prisma.novaDayFlow.findUnique({ where: { id: past.id } }))!.items as Array<{ kind: string; topicId: string | null }>;
  assert.deepEqual([pastBack[0]!.kind, pastBack[0]!.topicId], ["topic", m.onset.id], "the past block is linked again");
  assert.equal((await prisma.novaTask.findUnique({ where: { id: task.id } }))!.subjectId, m.monsoon.id, "the task is filed back");
});

test("clear_map keeps the map, empty; same-named maps are told apart in the preview", async () => {
  const m = await imd();
  await edit(m.profileId, [{ op: "add_subject", name: "IMD (imported)", topics: ["Radar", "Forecasting", "Nowcasting"] }]);
  const copy = (await loadStudyStructure(m.profileId)).subjects.find(s => s.name === "IMD (imported)")!;
  const p = await previewChanges(m.profileId, [{ op: "delete_map", subjectId: copy.id }]);
  const id = p.items[0]!.identity!;
  assert.equal(id.shortId, copy.id.slice(-6));
  assert.equal(id.sameName.length, 1); assert.equal(id.sameName[0]!.subjectId, m.root.id); assert.equal(id.sameName[0]!.topics, 4);
  assert.match(p.summary[0]!, /You have another named like this \(created .*, 4 topics, id .{6}\); it stays\./);

  const c = await previewChanges(m.profileId, [{ op: "clear_map", subjectId: m.root.id, notes: "keep" }]);
  const r = await applyChanges(m.profileId, [{ op: "clear_map", subjectId: m.root.id, notes: "keep" }], { expectVersion: c.state.structure.version });
  assert.equal(r.status, "completed", JSON.stringify(r.items));
  const st = await loadStudyStructure(m.profileId);
  assert.ok(st.subjects.some(s => s.id === m.root.id && s.topics.length === 0), "the map stays, empty");
  assert.ok(!st.subjects.some(s => s.name === "Monsoon"));
});

test("a batch of 7 maps is one plan and one apply, each listed; 11 is refused; another learner can't reach them", async () => {
  const who = await learner();
  await edit(who.profileId, Array.from({ length: 11 }, (_, i) => ({ op: "add_subject", name: `Copy ${i}`, topics: ["T"] })));
  const subs = (await loadStudyStructure(who.profileId)).subjects;
  const seven = subs.slice(0, 7).map(s => ({ op: "delete_map" as const, subjectId: s.id, notes: "keep" as const }));
  const p = await previewChanges(who.profileId, seven);
  assert.equal(p.report.status, "preview");
  const r = await applyChanges(who.profileId, seven, { expectVersion: p.state.structure.version });
  assert.equal(r.items.filter(i => i.status === "deleted").length, 7);
  assert.equal((await loadStudyStructure(who.profileId)).subjects.length, 4);
  const eleven = Array.from({ length: 11 }, () => ({ op: "delete_map" as const, subjectId: subs[8]!.id }));
  const refused = await previewChanges(who.profileId, eleven);
  assert.equal(refused.report.status, "failed");
  assert.match(refused.report.items[0]!.message, /At most 10/);

  const other = await learner();
  const theirs = await previewChanges(other.profileId, [{ op: "delete_map", subjectId: subs[8]!.id }]);
  assert.equal(theirs.report.status, "failed");
  const tried = await applyChanges(other.profileId, [{ op: "delete_map", subjectId: subs[8]!.id }]);
  assert.notEqual(tried.items[0]!.status, "deleted");
  assert.equal(await prisma.novaSubject.count({ where: { id: subs[8]!.id } }), 1);
});

test("the duplicate finder flags an imported copy, names the studied one as original, and writes nothing", async () => {
  const m = await imd();
  await edit(m.profileId, [{ op: "add_subject", name: "IMD (imported)", topics: ["Forecasting"] }, { op: "add_subject", name: "Physics", topics: ["Optics"] }]);
  const before = (await loadStudyStructure(m.profileId)).version;
  const groups = await duplicateGroups(m.profileId);
  assert.equal(groups.length, 1);
  assert.equal(groups[0]!.original.subjectId, m.root.id, "the one with sessions");
  assert.deepEqual(groups[0]!.copies.map(c => c.name), ["IMD (imported)"]);
  assert.equal((await loadStudyStructure(m.profileId)).version, before);
});

test("expiry is said in the learner's own zone", () => {
  const at = "2026-12-02T15:00:00.000Z";
  assert.match(timeIn(at, "Asia/Kolkata"), /20:30.*GMT\+5:30|20:30.*IST/);
  assert.match(timeIn(at, "America/New_York"), /10:00.*(EST|GMT-5)/);
});
