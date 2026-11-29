/**
 * Kivo Connect trust settings (29 Nov): what an assistant may change without
 * asking, the Activity list and its Undo. Real OAuth flow, real Postgres.
 *
 *   NOVA_TEST_DATABASE_URL=postgresql://... npx tsx --test src/connect/__integration__/kivo-connect-trust.itest.ts
 */
import "../../nova/__integration__/test-database.js";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";

process.env.TELEGRAM_BOT_TOKEN = ""; process.env.GEMINI_API_KEY = ""; process.env.OPENAI_API_KEY = ""; process.env.ANTHROPIC_API_KEY = "";

const { prisma } = await import("@repo/db/client");
const { registerClient, exchangeCode, authenticateAccessToken, findClient } = await import("../oauth.js");
const { checkAuthorize, decide } = await import("../authorize.js");
const { learnerFor, forgetLearner, profileForAccount } = await import("../learner.js");
const { TOOLS, runTool } = await import("../tools.js");
const { loadStudyStructure } = await import("../../nova/product/setup-edit.js");
const { resolveNoteLearner } = await import("../../nova/product/notes.js");
const { setTrust } = await import("../trust.js");
const { listActivity, undoActivity } = await import("../activity.js");
const { listTrash } = await import("../../nova/product/knowledge-trash.js");

const MCP = "https://kivo.test/api/mcp", ISSUER = "https://kivo.test", REDIRECT = "https://chatgpt.com/connector_platform_oauth_redirect";
const STAMP = Date.now();
const users: string[] = [];
let n = 0;
after(async () => {
  const chats = users.map(u => `web:${u}`);
  await prisma.messengerUser.deleteMany({ where: { platformChatId: { in: chats } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.novaConnectClient.deleteMany({ where: { name: { startsWith: `itest-trust ${STAMP}` } } });
  await prisma.$disconnect();
});

// A user row and nothing else: the account as signup leaves it before the quiz.
async function brandNew(profile?: { primaryPersona: string | null }) {
  const key = `${STAMP}${++n}`;
  const user = await prisma.user.create({ data: { email: `e${key}@connect-trust.local`, name: `Empty ${key}` } });
  users.push(user.id);
  if (profile) await prisma.userProfile.create({ data: { userId: user.id, onboardingComplete: profile.primaryPersona !== null, primaryPersona: profile.primaryPersona ?? undefined } as never });
  return user.id;
}
const verifier = () => randomBytes(32).toString("base64url");
const challengeOf = (v: string) => createHash("sha256").update(v).digest("base64url");
async function connect(userId: string, scope = "profile:read workspace:read notes:read notes:write knowledge:read knowledge:write pages:write") {
  const reg = await registerClient({ name: `itest-trust ${STAMP} ChatGPT`, redirectUris: [REDIRECT], tokenAuthMethod: "none" });
  const v = verifier();
  const check = await checkAuthorize({ response_type: "code", client_id: reg.client_id, redirect_uri: REDIRECT, scope, state: "s", code_challenge: challengeOf(v), code_challenge_method: "S256", resource: MCP }, MCP, ISSUER);
  assert.equal(check.ok, true, JSON.stringify(check));
  if (!check.ok) throw new Error();
  const back = new URL(await decide(userId, check, true, ISSUER));
  const client = (await findClient(reg.client_id))!;
  const tokens = await exchangeCode({ clientRowId: client.id, code: back.searchParams.get("code"), redirectUri: REDIRECT, verifier: v });
  assert.ok("access_token" in tokens, JSON.stringify(tokens));
  if (!("access_token" in tokens)) throw new Error();
  const caller = (await authenticateAccessToken(tokens.access_token, MCP))!;
  return { caller, tokens };
}
const tool = (name: string) => TOOLS.find(t => t.name === name)!;
type R = { ok: boolean; error?: string; message?: string; data?: Record<string, any> };
const call = async (name: string, args: Record<string, unknown>, ctx: unknown): Promise<R> => (await runTool(tool(name), args, ctx as never)) as R;


async function setup() {
  const userId = await brandNew();
  const { caller } = await connect(userId);
  const l = await learnerFor(caller);
  assert.equal(l.ok, true, JSON.stringify(l));
  if (!l.ok) throw new Error();
  const ctx = { learner: l.learner, origin: ISSUER, confirm: null };
  const made = await call("create_note", { title: "WACC", text: "Weighted average cost of capital. ".repeat(80) }, ctx);
  assert.equal(made.ok, true, JSON.stringify(made));
  const noteId = made.data!.items[0].resource.id as string;
  assert.ok((await prisma.novaNote.findUnique({ where: { id: noteId } }))!.body.length > 2_000, "a long note: a whole-text replace would have asked before");
  return { userId, ctx, noteId, profileId: l.learner.profileId };
}
const stamp = async (id: string) => (await prisma.novaNote.findUnique({ where: { id }, select: { updatedAt: true } }))!.updatedAt.toISOString();

test("edit allowed by default: a long whole-text replace applies with no approval, is in Activity, and Undo puts the text back", async () => {
  const { userId, ctx, noteId, profileId } = await setup();
  const before = (await prisma.novaNote.findUnique({ where: { id: noteId } }))!.body;
  const r = await call("update_note", { noteId, replaceBody: "Short.", baseUpdatedAt: await stamp(noteId) }, ctx);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal((await prisma.novaNote.findUnique({ where: { id: noteId } }))!.body, "Short.");
  assert.match(JSON.stringify(r), /version saved, undo on Kivo/);
  assert.doesNotMatch(JSON.stringify(r), /"undo"/, "undo details stay on Kivo");
  const act = await listActivity(userId);
  assert.equal(act.length, 1); assert.equal(act[0]!.op, "replace_note_body"); assert.equal(act[0]!.undoable, true);
  const u = await undoActivity(userId, profileId, act[0]!.id);
  assert.equal(u.ok, true, JSON.stringify(u));
  assert.equal((await prisma.novaNote.findUnique({ where: { id: noteId } }))!.body, before);
  assert.equal((await undoActivity(userId, profileId, act[0]!.id)).ok, false, "undone once");
});

test("edit set to Ask: the same replace waits for approval", async () => {
  const { userId, ctx, noteId } = await setup();
  await setTrust(userId, "all", "note_edit", false);
  const r = await call("update_note", { noteId, replaceBody: "Short.", baseUpdatedAt: await stamp(noteId) }, ctx);
  assert.equal(r.ok, false); assert.equal(r.error, "approval_required");
});

test("delete asks by default; allowed for this assistant it goes to Recently deleted, and Undo restores the note", async () => {
  const { userId, ctx, noteId, profileId } = await setup();
  const asked = await call("delete_note", { noteId }, ctx);
  assert.equal(asked.error, "approval_required", JSON.stringify(asked));
  assert.ok(await prisma.novaNote.findUnique({ where: { id: noteId } }), "nothing deleted while it waits");
  await setTrust(userId, "chatgpt", "note_delete", true);
  const gone = await call("delete_note", { noteId }, ctx);
  assert.equal(gone.ok, true, JSON.stringify(gone));
  assert.equal(await prisma.novaNote.findUnique({ where: { id: noteId } }), null);
  assert.equal((await listTrash(profileId)).filter(t => t.kind === "note").length, 1);
  const act = (await listActivity(userId)).find(a => a.op === "delete_note")!;
  assert.equal((await undoActivity(userId, profileId, act.id)).ok, true);
  const back = await prisma.novaNote.findUnique({ where: { id: noteId } });
  assert.equal(back?.title, "WACC");
});

test("a Claude-only allow does not reach ChatGPT; more than 10 items always asks", async () => {
  const { userId, ctx } = await setup();
  await setTrust(userId, "claude", "note_delete", true);
  const notes = await prisma.novaNote.findMany({ where: { profileId: ctx.learner.profileId }, select: { id: true } });
  const asked = await call("delete_note", { noteId: notes[0]!.id }, ctx);
  assert.equal(asked.error, "approval_required");
  await setTrust(userId, "all", "restructure", true);
  const r = await call("preview_knowledge_changes", { changes: Array.from({ length: 11 }, (_, i) => ({ op: "add_subject", name: `S${i}` })) }, ctx);
  assert.equal(r.data?.approvalRequired, true, JSON.stringify(r).slice(0, 400));
});
