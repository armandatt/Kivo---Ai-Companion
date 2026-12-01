// The planning eval (1 Dec): the real pipeline (Today's copilot with planner
// v2, the real model) against the learners in tests/fixtures/planning, each
// result checked in code, at each effort given. Real Postgres (the test
// database) and a real model key; nothing touches the app database.
//
//   NOVA_TEST_DATABASE_URL=postgresql://... ANTHROPIC_API_KEY=... \
//     npm run eval:planning -- low medium
//
// Writes tests/fixtures/planning/REPORT.md: pass/fail per scenario and
// effort, cost per plan, whether the model's plan was kept or code's draft
// was used, and each plan in words for review.

import "../__integration__/test-database.js";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

process.env.TELEGRAM_BOT_TOKEN = "";
// test-database blanks every model key (tests never reach a model); the eval
// does, on Claude only: the key comes in as EVAL_ANTHROPIC_API_KEY.
process.env.ANTHROPIC_API_KEY = process.env.EVAL_ANTHROPIC_API_KEY ?? "";
process.env.LLM_PROVIDER = "anthropic";
process.env.GEMINI_API_KEY = ""; process.env.OPENAI_API_KEY = "";
if (!process.env.ANTHROPIC_API_KEY) { console.error("Set EVAL_ANTHROPIC_API_KEY: the eval runs the real model (Claude)."); process.exit(2); }
const { prisma } = await import("@repo/db/client");
const { seedLearner, dropLearners } = await import("./seed.js");
const { askCopilot, PROPOSE_PLAN_MESSAGE } = await import("../product/day-copilot.js");
const { buildPlanningSnapshot } = await import("../product/planning-snapshot.js");
const { setLlmCallSink } = await import("../../services/llm-usage.js");
const { costOf } = await import("../../billing/pricing.js");

type Expect = {
  kind: "plan" | "answer"; mustInclude?: string[]; firstItemsSubject?: { n: number; subject: string }; excludeTitles?: string[]; onlyAsReview?: string[];
  maxTotalMinutes?: number; reviewShareMax?: number; hasReview?: boolean; mostFadedReviewIn?: string[]; topicMinutesMax?: number; itemMinutesMax?: Record<string, number>;
  firstItemTitleIn?: string[]; noPlan?: boolean; replyMatches?: string; replyNotMatches?: string; hinglish?: boolean; budgetRespected?: boolean;
};
type Fixture = { about: string; message?: string; language?: "hinglish"; learner: Parameters<typeof seedLearner>[0]; expect: Expect };
type Item = { title: string; subjectName: string | null; minutes: number | null; reason?: string; kind: string; change: string };

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, "../../../tests/fixtures/planning");
const efforts = process.argv.slice(2).filter(a => ["low", "medium", "high"].includes(a));
if (!efforts.length) efforts.push("low");
const HINGLISH = /\b(hai|hain|aaj|kar|karo|karna|ke|ka|ki|tum|aap|thoda|pehle|phir|kyunki|abhi|chalo)\b/i;

const only = process.env.FIXTURE ?? "";
const fixtures = readdirSync(dir).filter(f => f.endsWith(".json") && f.startsWith(only)).sort().map(f => ({ id: f.replace(/\.json$/, ""), ...(JSON.parse(readFileSync(join(dir, f), "utf8")) as Fixture) }));
const calls: Array<{ cost: number | null; input: number | null; output: number | null }> = [];
setLlmCallSink(async e => { const c = costOf(e); if (process.env.EVAL_DEBUG) realLog(JSON.stringify({ c, usage: e.usage, model: e.model, provider: e.provider, outcome: e.outcome })); calls.push({ cost: c.estimatedCostMicros, input: e.usage.inputTokens, output: e.usage.outputTokens }) });
const logs: string[] = [];
const realLog = console.log;
console.log = (...a: unknown[]) => { const s = a.map(String).join(" "); if (s.includes("planner_v2")) logs.push(s); };

const seeded: string[] = [];
const rows: Array<{ effort: string; id: string; pass: boolean; problems: string[]; costMicros: number; source: string; text: string }> = [];
const englishItems = new Map<string, string[]>();
const STAMP = Date.now();

for (const effort of efforts) {
  process.env.NOVA_PLAN_EFFORT = effort;
  for (const f of fixtures) {
    const tag = `${STAMP}_${effort}_${f.id}`;
    const L = await seedLearner(f.learner, tag);
    seeded.push(L.id);
    calls.length = 0; logs.length = 0;
    const snap = await buildPlanningSnapshot(L.profileId, L.id);
    const res = await askCopilot(L.profileId, L.id, f.message ? { message: f.message } : { message: PROPOSE_PLAN_MESSAGE, proposePlan: true }, undefined, undefined, f.language ? { language: f.language } : {});
    const r = res as unknown as { ok: boolean; reply?: string; message?: string; pending?: { items: Item[] } | null };
    const reply = r.reply ?? r.message ?? "";
    const added = (r.pending?.items ?? []).filter(i => i.change === "added");
    const total = added.reduce((s, i) => s + (i.minutes ?? 0), 0);
    const e = f.expect, problems: string[] = [];
    const titles = added.map(i => i.title);
    if (e.kind === "plan" && !e.noPlan && !added.length) problems.push("no plan was proposed");
    for (const t of e.mustInclude ?? []) if (!titles.includes(t)) problems.push(`missing ${t}`);
    if (e.firstItemsSubject && !added.slice(0, e.firstItemsSubject.n).every(i => i.subjectName === e.firstItemsSubject!.subject)) problems.push(`first ${e.firstItemsSubject.n} not all ${e.firstItemsSubject.subject}`);
    for (const t of e.excludeTitles ?? []) if (titles.includes(t)) problems.push(`${t} was planned`);
    for (const t of e.onlyAsReview ?? []) { const it = added.find(i => i.title === t); if (it && !/^Review/.test(it.reason ?? "")) problems.push(`${t} planned, not as a review`) }
    if (e.maxTotalMinutes !== undefined && total > e.maxTotalMinutes) problems.push(`${total} min > ${e.maxTotalMinutes}`);
    if (e.budgetRespected && total > snap.inputs.budget) problems.push(`${total} min > budget ${snap.inputs.budget}`);
    const reviews = added.filter(i => /^Review/.test(i.reason ?? ""));
    if (e.hasReview && !reviews.length) problems.push("no review");
    if (e.reviewShareMax !== undefined && reviews.reduce((s, i) => s + (i.minutes ?? 0), 0) > snap.inputs.budget * e.reviewShareMax) problems.push("reviews over their share");
    if (e.mostFadedReviewIn && reviews.length && !e.mostFadedReviewIn.includes(reviews[0]!.title)) problems.push(`first review ${reviews[0]!.title}, not among the most faded`);
    if (e.topicMinutesMax !== undefined) for (const i of added) if (i.kind === "topic" && (i.minutes ?? 0) > e.topicMinutesMax) problems.push(`${i.title} ${i.minutes} min > ${e.topicMinutesMax}`);
    for (const [t, m] of Object.entries(e.itemMinutesMax ?? {})) { const it = added.find(i => i.title === t); if (it && (it.minutes ?? 0) > m) problems.push(`${t} ${it.minutes} min > ${m}`) }
    if (e.firstItemTitleIn && !e.firstItemTitleIn.includes(added[0]?.title ?? "")) problems.push(`first item ${added[0]?.title ?? "none"}`);
    if (e.noPlan && added.length) problems.push(`planned ${titles.join(", ")} with nothing to do`);
    if (e.replyMatches && !new RegExp(e.replyMatches, "i").test(reply)) problems.push(`reply doesn't match /${e.replyMatches}/`);
    if (e.replyNotMatches && new RegExp(e.replyNotMatches, "i").test(reply)) problems.push(`reply matches /${e.replyNotMatches}/`);
    if (e.hinglish && !HINGLISH.test(reply)) problems.push("reply not in Hinglish");
    if (f.id === "01-exam-in-2-days") englishItems.set(effort, [...titles].sort());
    if (e.hinglish) { const en = englishItems.get(effort); if (en && en.join() !== [...titles].sort().join()) problems.push(`items differ from English: ${titles.join(", ")} vs ${en.join(", ")}`) }
    const v2 = logs.find(l => l.includes("planner_v2"));
    const source = !f.message ? (v2 ? (v2.includes('"valid":true') ? "model (checked)" : "code draft (model's plan refused)") : added.length ? "code draft" : "none") : "answer";
    const costMicros = calls.reduce((s, c) => s + (c.cost ?? 0), 0);
    const tokens = calls.reduce((s, c) => s + (c.input ?? 0) + (c.output ?? 0), 0);
    const text = [`**${f.id}** (${effort}): ${f.about}`, `Reply: ${reply}`, ...added.map(i => `- ${i.title}${i.subjectName ? ` (${i.subjectName})` : ""}, ${i.minutes ?? "?"} min: ${i.reason ?? ""}`), `Source: ${source} · ${total}/${snap.inputs.budget} min · ${calls.length} model call(s), ${tokens} tokens, $${(costMicros / 1e6).toFixed(5)}${problems.length ? `\nPROBLEMS: ${problems.join("; ")}` : ""}`].join("\n");
    rows.push({ effort, id: f.id, pass: problems.length === 0, problems, costMicros, source, text });
    realLog(`${problems.length ? "FAIL" : "pass"} ${effort} ${f.id}${problems.length ? `: ${problems.join("; ")}` : ""}`);
  }
}
await dropLearners(seeded);

const lines = ["# Planning eval", "", `Run ${new Date().toISOString()}. Real pipeline (Today's copilot, planner v2), real model.`, "", "| Scenario | " + efforts.join(" | ") + " |", "|---|" + efforts.map(() => "---|").join("")];
for (const f of fixtures) lines.push(`| ${f.id} | ${efforts.map(e => { const r = rows.find(x => x.effort === e && x.id === f.id)!; return r.pass ? "pass" : "FAIL" }).join(" | ")} |`);
for (const e of efforts) {
  const plans = rows.filter(r => r.effort === e && r.source !== "answer" && r.source !== "none");
  const avg = plans.length ? plans.reduce((s, r) => s + r.costMicros, 0) / plans.length / 1e6 : 0;
  lines.push("", `**${e}**: ${rows.filter(r => r.effort === e && r.pass).length}/${fixtures.length} pass · model's plan kept ${plans.filter(p => p.source === "model (checked)").length}/${plans.length} · average cost per plan $${avg.toFixed(5)}`);
}
lines.push("", "## Each plan", "", ...rows.map(r => `${r.text}\n`));
writeFileSync(join(dir, "REPORT.md"), lines.join("\n") + "\n");
realLog(lines.slice(0, 6 + fixtures.length + efforts.length * 2).join("\n"));
await prisma.$disconnect();
process.exit(rows.every(r => r.pass) ? 0 : 1);
