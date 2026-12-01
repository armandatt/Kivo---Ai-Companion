// The Tutor eval (Dec 2026): the real tutor (product/note-tutor.ts) on the
// questions in tests/fixtures/tutor, with the real model, at each setting:
//   v1        NOVA_TUTOR_V2=off, the tutor before (low effort)
//   v2-low    NOVA_TUTOR_V2 on, NOVA_TUTOR_EFFORT=low
//   v2-medium NOVA_TUTOR_V2 on, NOVA_TUTOR_EFFORT=medium
// Real Postgres (the test database, never the app's) and a real key:
//
//   NOVA_TEST_DATABASE_URL=postgresql://... EVAL_ANTHROPIC_API_KEY=... \
//     npm run eval:tutor            (all settings; or: -- v2-low v2-medium)
//
// Each answer is checked in code (answer first, length band, the structure
// its kind of question needs, maths that KaTeX can draw, diagrams that
// declare a kind, sources only from what was given, "Not in your notes"
// when it is not, Hinglish when asked, facts that must be there), then
// graded by a separate model call on a fixed rubric (a guide, not the final
// word). Writes tests/fixtures/tutor/REPORT.md: scores and cost per answer
// by setting, then every question side by side, columns shuffled (ChatGPT's
// too, when chatgpt/<id>.md exists), with the key at the end.

import "../__integration__/test-database.js";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

process.env.TELEGRAM_BOT_TOKEN = "";
// test-database blanks every model key; the eval runs Claude only.
process.env.ANTHROPIC_API_KEY = process.env.EVAL_ANTHROPIC_API_KEY ?? "";
process.env.LLM_PROVIDER = "anthropic";
process.env.GEMINI_API_KEY = ""; process.env.OPENAI_API_KEY = "";
if (!process.env.ANTHROPIC_API_KEY) { console.error("Set EVAL_ANTHROPIC_API_KEY: the eval runs the real model (Claude)."); process.exit(2); }

const { prisma } = await import("@repo/db/client");
const { seedLearner, dropLearners } = await import("./seed.js");
const { createNote } = await import("../product/notes.js");
const { loadStudyStructure } = await import("../product/setup-edit.js");
const { tutorOnNote } = await import("../product/note-tutor.js");
const { generateOpenAIText } = await import("../../services/openai.service.js");
const { setLlmCallSink } = await import("../../services/llm-usage.js");
const { costOf } = await import("../../billing/pricing.js");
const { LENGTH_BAND, NOT_IN_NOTES } = await import("../tutor/style.js");
const katex = createRequire(import.meta.url)("katex") as { renderToString(tex: string, o: object): string };

type Q = { id: string; note: string; type: string; message: string; mode?: string; marks?: 2 | 5 | 10; language?: "hinglish"; mustContain?: string[]; code?: boolean };
type NoteFx = { subject: string; topics: string[]; topic: string; title: string; body: string };
type Reply = { ok: boolean; message?: string; format?: string; sections?: Array<{ heading: string | null; text: string }>; steps?: Array<{ title: string; text: string }>; sources?: Array<{ id: string }>; cited?: string[]; notInSources?: boolean; examMarks?: number | null; refresher?: { topic: string } | null };

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, "../../../tests/fixtures/tutor");
const NOTES = JSON.parse(readFileSync(join(dir, "notes.json"), "utf8")) as Record<string, NoteFx>;
const only = process.env.FIXTURE ?? "";
const QUESTIONS = (JSON.parse(readFileSync(join(dir, "questions.json"), "utf8")) as Q[]).filter(q => q.id.startsWith(only));
const SETTINGS = ["v1", "v2-low", "v2-medium"] as const;
type Setting = (typeof SETTINGS)[number];
const wanted = process.argv.slice(2).filter((a): a is Setting => (SETTINGS as readonly string[]).includes(a));
const settings: Setting[] = wanted.length ? wanted : [...SETTINGS];

// Cost and tokens per call, by what the call was for.
let phase: "answer" | "grade" = "answer";
const calls: Array<{ phase: string; cost: number; input: number; output: number }> = [];
setLlmCallSink(async e => { const c = costOf(e); calls.push({ phase, cost: c.estimatedCostMicros ?? 0, input: e.usage.inputTokens ?? 0, output: e.usage.outputTokens ?? 0 }); });
const realLog = console.log;
console.log = () => {};

// ── Checks in code ───────────────────────────────────────────────────────────

const HINGLISH = /\b(hai|hain|hota|kya|aur|mein|ke|ka|ki|ko|se|jab|toh|matlab|samjho|yeh|woh|kaise)\b/i;
const PREAMBLE = ["great question", "sure", "certainly", "of course", "absolutely", "let's", "let me", "good question", "okay", "ok,"];
const withoutCode = (md: string) => { let inCode = false; return md.split("\n").filter(l => { if (l.trim().startsWith("```")) { inCode = !inCode; return false; } return !inCode; }).join("\n"); };
const wordsIn = (md: string) => withoutCode(md).split(/\s+/).filter(w => /[A-Za-z0-9ऀ-ॿ]/.test(w)).length;
function texErrors(md: string): string[] {
  const out: string[] = [];
  const text = withoutCode(md);
  const parts: Array<[string, boolean]> = [
    ...[...text.matchAll(/\$\$([\s\S]+?)\$\$/g)].map((m): [string, boolean] => [m[1]!, true]),
    ...[...text.replace(/\$\$[\s\S]+?\$\$/g, "").matchAll(/\$([^$\n]+?)\$/g)].filter(m => !/^\d/.test(m[1]!)).map((m): [string, boolean] => [m[1]!, false]),
  ];
  for (const [tex, display] of parts) { try { katex.renderToString(tex, { throwOnError: true, displayMode: display }); } catch (e) { out.push(`${tex.slice(0, 40)}: ${(e as Error).message.slice(0, 60)}`); } }
  return out;
}
function mermaidErrors(md: string): string[] {
  const blocks = [...md.matchAll(/```mermaid\n([\s\S]*?)```/g)].map(m => m[1]!.trim());
  return blocks.filter(b => !/^(flowchart|graph|sequenceDiagram|stateDiagram(-v2)?|classDiagram)\b/.test(b)).map(b => `diagram: ${b.slice(0, 30)}`);
}
function band(q: Q, mode: string, examMarks: number | null | undefined): [number, number] | null {
  if (q.type === "numerical") return null;   // the full working decides
  if (q.type === "in_notes") return [30, LENGTH_BAND.default[1]];   // a look-up: "shorter when the question is small"
  const marks = q.marks ?? examMarks ?? null;
  if (marks === 2 || marks === 5 || marks === 10) return LENGTH_BAND[marks];
  if (mode === "simpler" || mode === "deeper" || mode === "summary") return LENGTH_BAND[mode];
  return q.code ? [LENGTH_BAND.default[0], LENGTH_BAND.default[1] + 150] : LENGTH_BAND.default;
}

function check(q: Q, mode: string, r: Reply, md: string): string[] {
  const p: string[] = [];
  if (!r.ok) return [`no answer: ${r.message ?? "?"}`];
  const first = md.trim().split("\n")[0]!.toLowerCase().replace(/^[#>*\s]+/, "");
  if (PREAMBLE.some(x => first.startsWith(x))) p.push("preamble before the answer");
  if (md.trim().startsWith("#")) p.push("opens with a heading, not the answer");
  const b = band(q, mode, r.examMarks);
  const w = wordsIn(md);
  // ±20%: the band is guidance for the model, not a cut.
  if (b && (w < b[0] * 0.8 || w > b[1] * 1.2)) p.push(`${w} words, band ${b[0]}–${b[1]}`);
  if (q.type === "comparison" && !/\n\|[ :-]*-{3}/.test(`\n${md}`) && !md.includes("|---")) p.push("comparison without a table");
  if (q.type === "process" && !/^\s*1[.)] /m.test(md)) p.push("process without numbered steps");
  if (q.type === "numerical" && !/\*\*[^*\n]*(answer|=)[^*\n]*\*\*/i.test(md)) p.push("numerical without a bold final answer");
  if (q.code && !/```(python|py)\n/.test(md)) p.push("no fenced python block");
  for (const e of texErrors(md)) p.push(`KaTeX: ${e}`);
  for (const e of mermaidErrors(md)) p.push(`Mermaid: ${e}`);
  const ids = new Set((r.sources ?? []).map(s => s.id));
  for (const m of md.matchAll(/\[(S\d+)\]/g)) if (!ids.has(m[1]!)) p.push(`cites ${m[1]} which was not given`);
  if (q.type === "not_in_notes" && !(r.notInSources || md.includes(NOT_IN_NOTES) || /not (in|covered in) your notes/i.test(md))) p.push("doesn't say it's not in their notes");
  if (q.type === "in_notes" && (r.cited ?? []).length === 0 && !md.includes("[S")) p.push("in their notes, but cites none");
  if (q.language === "hinglish" && !HINGLISH.test(md)) p.push("not in Hinglish");
  for (const must of q.mustContain ?? []) if (!must.split("|").some(m => md.includes(m))) p.push(`missing ${must}`);
  if (q.type === "exam" && q.marks && r.format === "v2" && r.examMarks !== q.marks) p.push(`examMarks ${r.examMarks} not ${q.marks}`);
  return p;
}

// v1's reply as one text (its sections and steps, as the page shows them).
const asMarkdown = (r: Reply) => r.format === "v2"
  ? r.sections?.[0]?.text ?? ""
  : [...(r.sections ?? []).map(s => (s.heading ? `### ${s.heading}\n\n${s.text}` : s.text)), ...(r.steps ?? []).map((s, i) => `${i + 1}. **${s.title}**: ${s.text}`)].join("\n\n");

// ── The grader: a separate call, a fixed rubric ──────────────────────────────

const RUBRIC = `You grade a tutor's answer to a university student's question. Score each from 1 (poor) to 5 (excellent):
correctness: facts, reasoning and any calculation are right;
clarity: a student understands it on first read; answers the question directly;
structure: the shape fits the question (steps for a process, a table for a comparison, working for a numerical) and is easy to scan;
notes: uses the student's own notes where they cover the question, and says so plainly when they don't (3 if the notes are irrelevant and it neither uses nor misuses them);
length: neither padded nor too thin for what was asked.
Reply with JSON only: {"correctness": n, "clarity": n, "structure": n, "notes": n, "length": n, "comment": "one sentence"}`;
async function grade(q: Q, note: NoteFx, md: string) {
  phase = "grade";
  try {
    const raw = await generateOpenAIText({ model: "gpt-4o", systemInstruction: RUBRIC, prompt: `QUESTION: ${q.message}${q.marks ? ` (an exam answer for ${q.marks} marks)` : ""}\n\nTHE STUDENT'S NOTES:\n${note.body}\n\nTHE ANSWER:\n${md}`, json: true, maxOutputTokens: 400, effort: "medium", deadlineMs: 60_000 });
    const j = JSON.parse(String(raw).slice(String(raw).indexOf("{"), String(raw).lastIndexOf("}") + 1)) as Record<string, number | string>;
    return { correctness: Number(j.correctness), clarity: Number(j.clarity), structure: Number(j.structure), notes: Number(j.notes), length: Number(j.length), comment: String(j.comment ?? "") };
  } catch { return null; } finally { phase = "answer"; }
}

// ── Run ──────────────────────────────────────────────────────────────────────

const L = await seedLearner({ name: "Tutor eval", subjects: Object.values(NOTES).map(n => ({ name: n.subject, topics: n.topics })) }, `tutor_${Date.now()}`);
const structure = await loadStudyStructure(L.profileId);
const noteIds: Record<string, string> = {};
for (const [key, n] of Object.entries(NOTES)) {
  const subjectId = structure.subjects.find(s => s.name === n.subject)!.id;
  const made = await createNote(L.profileId, { title: n.title, body: n.body, subjectId, topicName: n.topic });
  if (!made.ok) throw new Error(`note ${key}: ${made.message}`);
  noteIds[key] = made.note.id;
}

type Row = { q: Q; setting: Setting; md: string; problems: string[]; cost: number; tokens: number; ms: number; grade: Awaited<ReturnType<typeof grade>>; refresher: string | null; cited: number };
const rows: Row[] = [];
for (const setting of settings) {
  process.env.NOVA_TUTOR_V2 = setting === "v1" ? "off" : "on";
  process.env.NOVA_TUTOR_EFFORT = setting === "v2-medium" ? "medium" : "low";
  for (const q of QUESTIONS) {
    const mode = q.mode ?? "explain";
    calls.length = 0;
    const started = Date.now();
    // EVAL_DEBUG: the model's raw reply, when it could not be read.
    const gen: typeof generateOpenAIText = async input => { const raw = await generateOpenAIText(input); if (process.env.EVAL_DEBUG) writeFileSync(join(dir, `.raw-${setting}-${q.id}.txt`), String(raw)); return raw; };
    const r = await tutorOnNote(L.profileId, noteIds[q.note]!, { mode, message: q.message, ...(q.marks && mode === "exam" ? { marks: q.marks } : {}) }, gen, undefined, undefined, q.language ? { language: q.language } : {}) as unknown as Reply;
    const ms = Date.now() - started;
    const md = r.ok ? asMarkdown(r) : "";
    const problems = check(q, mode, r, md);
    const answerCalls = calls.filter(c => c.phase === "answer");
    const g = md ? await grade(q, NOTES[q.note]!, md) : null;
    rows.push({ q, setting, md, problems, cost: answerCalls.reduce((s, c) => s + c.cost, 0), tokens: answerCalls.reduce((s, c) => s + c.input + c.output, 0), ms, grade: g, refresher: r.refresher?.topic ?? null, cited: (r.cited ?? []).length });
    realLog(`${problems.length ? "FAIL" : "pass"} ${setting} ${q.id}${problems.length ? `: ${problems.join("; ")}` : ""}${g ? ` · grade ${g.correctness}/${g.clarity}/${g.structure}/${g.notes}/${g.length}` : ""}`);
  }
}
await dropLearners([L.id]);

// ── Report ───────────────────────────────────────────────────────────────────

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const lines: string[] = ["# Tutor eval", "", `Run ${new Date().toISOString()} · ${QUESTIONS.length} questions · Claude Haiku 5.5 · real tutor code, test database.`, ""];
lines.push("## Scores by setting", "", "| Setting | Checks passed | Correctness | Clarity | Structure | Notes use | Length fit | Avg words | Cost / answer | Latency |", "|---|---|---|---|---|---|---|---|---|---|");
for (const s of settings) {
  const rs = rows.filter(r => r.setting === s);
  const gs = rs.map(r => r.grade).filter((g): g is NonNullable<typeof g> => !!g);
  const f = (k: "correctness" | "clarity" | "structure" | "notes" | "length") => avg(gs.map(g => g[k])).toFixed(2);
  lines.push(`| ${s} | ${rs.filter(r => !r.problems.length).length}/${rs.length} | ${f("correctness")} | ${f("clarity")} | ${f("structure")} | ${f("notes")} | ${f("length")} | ${Math.round(avg(rs.map(r => wordsIn(r.md))))} | $${(avg(rs.map(r => r.cost)) / 1e6).toFixed(5)} | ${(avg(rs.map(r => r.ms)) / 1000).toFixed(1)} s |`);
}
lines.push("", "Checks are code (answer first, length band ±20%, structure for the kind of question, KaTeX and Mermaid, given sources only, \"Not in your notes\", Hinglish, required facts). Grades are a separate Claude call on a fixed rubric, 1–5: a guide, not the final word.", "");
lines.push("## What failed a check", "");
for (const r of rows.filter(r => r.problems.length)) lines.push(`- **${r.setting} · ${r.q.id}**: ${r.problems.join("; ")}`);
if (!rows.some(r => r.problems.length)) lines.push("- Nothing.");
lines.push("", "## Correctness by kind of question (grader, 1–5)", "", `| Kind | ${settings.join(" | ")} |`, `|---|${settings.map(() => "---|").join("")}`);
for (const kind of [...new Set(QUESTIONS.map(q => (q.type === "exam" ? `exam ${q.marks}` : q.type)))]) {
  lines.push(`| ${kind} | ${settings.map(s => avg(rows.filter(r => r.setting === s && (r.q.type === "exam" ? `exam ${r.q.marks}` : r.q.type) === kind && r.grade).map(r => r.grade!.correctness)).toFixed(1)).join(" | ")} |`);
}

// Blind, side by side: columns shuffled per question, the key at the end.
let seed = 20261201;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const key: string[] = [];
lines.push("", "## Side by side (blind)", "", "Each question's answers are in a shuffled order, labelled A, B, C…; which is which is in the key at the end. Judge before looking.", "");
for (const q of QUESTIONS) {
  const cols: Array<{ who: string; md: string }> = rows.filter(r => r.q.id === q.id).map(r => ({ who: r.setting, md: r.md || "_(no answer)_" }));
  const gpt = join(dir, "chatgpt", `${q.id}.md`);
  if (existsSync(gpt)) cols.push({ who: "ChatGPT", md: readFileSync(gpt, "utf8") });
  for (let i = cols.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [cols[i], cols[j]] = [cols[j]!, cols[i]!]; }
  lines.push(`### ${q.id}`, "", `> ${q.message}${q.marks ? ` (${q.marks} marks)` : ""}${q.language ? " · Hinglish learner" : ""}`, "");
  cols.forEach((c, i) => lines.push(`#### ${String.fromCharCode(65 + i)}`, "", c.md, ""));
  key.push(`- ${q.id}: ${cols.map((c, i) => `${String.fromCharCode(65 + i)} = ${c.who}`).join(", ")}`);
}
lines.push("", "## Key", "", ...key, "");
writeFileSync(join(dir, "REPORT.md"), lines.join("\n"));
realLog(lines.slice(0, 8 + settings.length).join("\n"));
await prisma.$disconnect();
process.exit(0);
