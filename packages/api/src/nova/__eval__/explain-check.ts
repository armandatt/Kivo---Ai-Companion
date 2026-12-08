// A real-model check of Explain into my notes (Dec 2026): one note written
// from a Tutor fixture (NOTE=os by default), its blocks checked (diagram
// kinds, interactive blocks that read), its length, time and cost.
// Test database only:
//   NOVA_TEST_DATABASE_URL=... EVAL_ANTHROPIC_API_KEY=... npx tsx src/nova/__eval__/explain-check.ts
import "../__integration__/test-database.js";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

process.env.TELEGRAM_BOT_TOKEN = "";
process.env.ANTHROPIC_API_KEY = process.env.EVAL_ANTHROPIC_API_KEY ?? "";
process.env.LLM_PROVIDER = "anthropic"; process.env.GEMINI_API_KEY = ""; process.env.OPENAI_API_KEY = "";
if (!process.env.ANTHROPIC_API_KEY) { console.error("Set EVAL_ANTHROPIC_API_KEY"); process.exit(2); }

const { prisma } = await import("@repo/db/client");
const { seedLearner, dropLearners } = await import("./seed.js");
const { createNote } = await import("../product/notes.js");
const { loadStudyStructure } = await import("../product/setup-edit.js");
const { explainIntoNote } = await import("../product/note-explain.js");
const { artifactsIn } = await import("../product/note-artifacts.js");
const { setLlmCallSink } = await import("../../services/llm-usage.js");
const { costOf } = await import("../../billing/pricing.js");

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, "../../../tests/fixtures/tutor");
const NOTES = JSON.parse(readFileSync(join(dir, "notes.json"), "utf8")) as Record<string, { subject: string; topics: string[]; topic: string; title: string; body: string }>;
let cost = 0, tin = 0, tout = 0;
setLlmCallSink(async e => { cost += costOf(e).estimatedCostMicros ?? 0; tin += e.usage.inputTokens ?? 0; tout += e.usage.outputTokens ?? 0; });
const log = console.log;
console.log = () => {};

const key = process.env.NOTE ?? "os";
const n = NOTES[key]!;
const L = await seedLearner({ name: "Explain check", subjects: [{ name: n.subject, topics: n.topics }] }, `explain_${Date.now()}`);
const s = await loadStudyStructure(L.profileId);
const made = await createNote(L.profileId, { title: n.title, body: n.body, subjectId: s.subjects[0]!.id, topicName: n.topic });
if (!made.ok) throw new Error(made.message);
const t0 = Date.now();
const r = await explainIntoNote(L.profileId, made.note.id, { action: "write" });
const ms = Date.now() - t0;
if (!r.ok) log("FAILED", r.message);
else {
  const md = r.markdown;
  const lines = md.split("\n");
  const diagrams = lines.flatMap((l, i) => (l.trim() === "```mermaid" ? [lines[i + 1]?.trim().split(" ")[0] ?? ""] : []));
  log(JSON.stringify({
    title: r.title, words: md.split(" ").filter(w => w.trim()).length,
    headings: lines.filter(l => l.startsWith("## ") || l.startsWith("### ")).length,
    tables: lines.filter(l => l.startsWith("|---") || l.startsWith("| ---")).length,
    diagrams, blocks: artifactsIn(md), stopped: r.stopped, seconds: Math.round(ms / 1000), tokensIn: tin, tokensOut: tout, cost: `$${(cost / 1e6).toFixed(4)}`,
  }));
  writeFileSync(join(dir, `EXPLAIN-${key}.md`), `> [!nova] ${r.title}\n\n${md}\n`);
}
await dropLearners([L.id]);
await prisma.$disconnect();
process.exit(0);
