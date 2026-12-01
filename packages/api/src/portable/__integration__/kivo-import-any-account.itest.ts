/**
 * Importing a .kivo map never waits for Nova's setup (1 Dec). The same
 * steps as the import route's gate (apps/api/lib/nova/import-access.ts):
 * the account's learner (an undecided account is Nova), its space made if
 * missing, the browser's timezone kept when none is. Three account states,
 * the sender's progress never copied, and clear refusals for bad files.
 *
 *   NOVA_TEST_DATABASE_URL=postgresql://... npx tsx --test src/portable/__integration__/kivo-import-any-account.itest.ts
 */
import "../../nova/__integration__/test-database.js";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";

process.env.TELEGRAM_BOT_TOKEN = ""; process.env.GEMINI_API_KEY = ""; process.env.OPENAI_API_KEY = ""; process.env.ANTHROPIC_API_KEY = "";

const { prisma } = await import("@repo/db/client");
const { ensureSetupProfile, ensureConnectSpace } = await import("../../nova/product/setup.js");
const { resolveLearnerForAccount } = await import("../../nova/product/learner-identity.js");
const { recordLearnerTimezone } = await import("../../nova/product/learning-dna.js");
const { applyStudyEdits, loadStudyStructure } = await import("../../nova/product/setup-edit.js");
const { setTopicStatus } = await import("../../nova/product/topic-status.js");
const { exportMap } = await import("../export.js");
const { startImport } = await import("../import.js");

const STAMP = Date.now();
const users: string[] = [], chats: string[] = [];
let n = 0;
after(async () => {
  await prisma.messengerUser.deleteMany({ where: { platformChatId: { in: [...chats, ...users.map(u => `web:${u}`)] } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
});

// The route's gate, step for step.
async function importAccess(userId: string, tz: string | null) {
  const learner = await resolveLearnerForAccount(userId, "Student", { undecided: "nova" });
  assert.equal(learner.kind, "learner", JSON.stringify(learner));
  if (learner.kind !== "learner") throw new Error();
  const space = await ensureConnectSpace(learner.platformChatId);
  assert.ok(space);
  if (tz) await recordLearnerTimezone(learner.platformChatId, tz);
  return { profileId: space!.profileId, platformChatId: learner.platformChatId };
}
async function account(state: "brand_new" | "mid_onboarding" | "set_up") {
  const key = `${STAMP}${n++}`;
  const u = await prisma.user.create({ data: { email: `i${key}@import-any.local`, name: `Student ${key}` } });
  users.push(u.id);
  if (state === "mid_onboarding") await prisma.userProfile.create({ data: { userId: u.id, onboardingComplete: false } as never });
  if (state === "set_up") {
    await prisma.userProfile.create({ data: { userId: u.id, onboardingComplete: true, primaryPersona: "nova" } as never });
    const a = await importAccess(u.id, "Europe/London");
    await prisma.novaAcademicProfile.update({ where: { id: a.profileId }, data: { onboardingComplete: true } });
  }
  return u.id;
}

// A senior's roadmap, with progress of their own that must not travel.
async function seniorsFile() {
  const id = `web:senior_${STAMP}_${n++}`; chats.push(id);
  await prisma.messengerUser.create({ data: { platform: "web", platformChatId: id, persona: "nova", displayName: "Senior" } });
  const profileId = (await ensureSetupProfile(id))!.profileId;
  const s = await loadStudyStructure(profileId);
  const r = await applyStudyEdits(profileId, { version: s.version, edits: [{ op: "add_subject", name: `OS Roadmap ${STAMP}`, topics: ["Processes", "Deadlocks", "Paging"] }] });
  assert.ok(r.ok);
  const subject = (await loadStudyStructure(profileId)).subjects.find(x => x.name === `OS Roadmap ${STAMP}`)!;
  await setTopicStatus(profileId, { subjectId: subject.id, topicName: "Processes" }, "completed");
  await prisma.novaTopicMastery.updateMany({ where: { subjectId: subject.id, name: "Processes" }, data: { masteryProbability: 0.9, reviewCount: 4 } });
  const out = await exportMap(profileId, { rootSubjectId: subject.id, noteIds: [] });
  assert.ok(out.ok);
  return out.bytes;
}

for (const state of ["brand_new", "mid_onboarding", "set_up"] as const) {
  test(`${state}: the import works, the map is theirs, and nothing of the sender's progress comes with it`, async () => {
    const bytes = await seniorsFile();
    const userId = await account(state);
    const a = await importAccess(userId, "Asia/Kolkata");
    const r = await startImport(a.profileId, bytes);
    assert.equal(r.ok, true, JSON.stringify(r));
    const st = await loadStudyStructure(a.profileId);
    const os = st.subjects.find(x => x.name === `OS Roadmap ${STAMP}`)!;
    assert.deepEqual(os.topics.map(t => t.name).sort(), ["Deadlocks", "Paging", "Processes"]);
    const rows = await prisma.novaTopicMastery.findMany({ where: { subjectId: os.id }, select: { status: true, reviewCount: true, masteryProbability: true } });
    for (const t of rows) { assert.equal(t.status ?? null, null, "Not started"); assert.equal(t.reviewCount, 0) }
    assert.equal(await prisma.novaStudySession.count({ where: { profileId: a.profileId } }), 0);
    const tz = (await prisma.novaAcademicProfile.findUnique({ where: { id: a.profileId }, select: { timezone: true } }))!.timezone;
    assert.equal(tz, state === "set_up" ? "Europe/London" : "Asia/Kolkata", "a stored timezone is never replaced");
  });
}

test("bad files are refused with what is wrong, never 'set up Nova'", async () => {
  const userId = await account("brand_new");
  const a = await importAccess(userId, null);
  const junk = await startImport(a.profileId, new TextEncoder().encode("this is not a kivo file at all"));
  assert.equal(junk.ok, false);
  const zipNoManifest = await startImport(a.profileId, zipSync({ "hello.txt": strToU8("hi") }));
  assert.equal(zipNoManifest.ok, false);
  for (const r of [junk, zipNoManifest]) {
    if (r.ok) continue;
    assert.ok(r.reason && r.reason !== "onboarding_incomplete", JSON.stringify(r));
    assert.doesNotMatch(r.message, /set ?up/i);
    assert.ok(r.message.length > 10, r.message);
  }
  assert.equal((await loadStudyStructure(a.profileId)).subjects.length, 0, "nothing written");
});
