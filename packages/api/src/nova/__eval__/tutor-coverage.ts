// Tutor coverage eval (Dec 2026): does the Tutor answer the WHOLE question?
// Eight multi-part and long-input requests, each with the parts it asks for.
// A part counts as answered when the answer names it (code, not a grader):
// coverage = parts answered / parts asked. Real tutor code, real model, the
// test database (never the app's):
//
//   NOVA_TEST_DATABASE_URL=postgresql://... EVAL_ANTHROPIC_API_KEY=... \
//     npx tsx src/nova/__eval__/tutor-coverage.ts
//
// For each request it logs what was sent (message and passage length, how
// much of the note the model saw, tokens) and the output budget, so a short
// answer can be traced to its cause. Writes tests/fixtures/tutor/COVERAGE.md.

import "../__integration__/test-database.js";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

process.env.TELEGRAM_BOT_TOKEN = "";
process.env.ANTHROPIC_API_KEY = process.env.EVAL_ANTHROPIC_API_KEY ?? "";
process.env.LLM_PROVIDER = "anthropic";
process.env.GEMINI_API_KEY = ""; process.env.OPENAI_API_KEY = "";
if (!process.env.ANTHROPIC_API_KEY) { console.error("Set EVAL_ANTHROPIC_API_KEY: the eval runs the real model (Claude)."); process.exit(2); }

const { prisma } = await import("@repo/db/client");
const { seedLearner, dropLearners } = await import("./seed.js");
const { createNote } = await import("../product/notes.js");
const { loadStudyStructure } = await import("../product/setup-edit.js");
const { tutorOnNote, TUTOR_NOTE_WINDOW } = await import("../product/note-tutor.js");
const { generateOpenAIText } = await import("../../services/openai.service.js");
const { setLlmCallSink } = await import("../../services/llm-usage.js");
const { costOf } = await import("../../billing/pricing.js");
const { readFileSync } = await import("node:fs");

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, "../../../tests/fixtures/tutor");
type NoteFx = { subject: string; topics: string[]; topic: string; title: string; body: string };
const NOTES = JSON.parse(readFileSync(join(dir, "notes.json"), "utf8")) as Record<string, NoteFx>;

// A long note: a DBMS course imported from lecture PDFs, ten units, ~40,000
// characters (the size of a real semester's transcribed slides).
const UNITS: Array<[string, string]> = [
  ["ER model", "Entities, attributes and relationships. Cardinality (1:1, 1:N, M:N) and participation (total, partial). Weak entities depend on an owner through an identifying relationship."],
  ["Relational algebra", "Selection σ filters rows, projection π keeps columns, join ⋈ combines relations on a condition, union, difference and rename. Queries are trees of these operators."],
  ["SQL joins", "INNER JOIN keeps matching rows; LEFT and RIGHT OUTER JOIN keep unmatched rows from one side with NULLs; FULL OUTER keeps both; a self join joins a table to itself."],
  ["Normalization", "1NF atomic values, 2NF no partial dependency on part of a key, 3NF no transitive dependency, BCNF every determinant is a candidate key. Decomposition must be lossless."],
  ["Transactions and ACID", "Atomicity, Consistency, Isolation, Durability. A schedule is serializable when it is equivalent to some serial schedule; conflict serializability is checked with a precedence graph."],
  ["Concurrency control", "Two-phase locking: a growing phase then a shrinking phase. Strict 2PL holds exclusive locks until commit. Deadlocks are handled with wait-die or wound-wait timestamps."],
  ["Indexing and B+ trees", "A B+ tree keeps keys sorted in balanced nodes; all records are at the leaves, which are linked for range scans. Hash indexes are fast for equality but not ranges."],
  ["Query optimization", "The optimizer rewrites the algebra tree (push selections down), estimates cost from statistics and chooses join order and join algorithms: nested loop, sort-merge, hash join."],
  ["Recovery and logging", "Write-ahead logging: the log record reaches disk before the data page. ARIES recovers in three passes: analysis, redo, undo. Checkpoints bound recovery time."],
  ["NoSQL databases", "Key-value, document, column-family and graph stores trade strict consistency for scale. The CAP theorem: under a partition a system chooses consistency or availability."],
];
const unitText = ([name, gist]: [string, string], i: number) => [
  `## Unit ${i + 1}: ${name}`, "",
  ...Array.from({ length: 9 }, (_, k) => `Lecture ${i + 1}.${k + 1}. ${gist} The professor stressed this in slide ${k + 3}; revise the definition, draw the diagram from the slide and practise one previous-year question on it.`),
  "",
].join("\n");
const LONG: NoteFx = { subject: "DBMS", topics: ["Full course"], topic: "Full course", title: "DBMS · full course (imported slides)", body: UNITS.map(unitText).join("\n") };
// A passage longer than the Tutor takes today: units 4 to 5, ~3,500 characters.
const PASSAGE = [unitText(UNITS[3]!, 3), unitText(UNITS[4]!, 4)].join("\n");

const LONG_QUESTION = [
  "I have my DL viva tomorrow and need all of these answered properly:",
  "1. What is a perceptron and what can't a single perceptron learn?",
  "2. Why do we need non-linear activation functions? Compare sigmoid, tanh and ReLU.",
  "3. Explain backpropagation step by step, with the chain rule.",
  "4. What is the vanishing gradient problem and how does ReLU help?",
  "5. What is overfitting, and how do dropout and L2 regularisation reduce it?",
  "6. What is the difference between batch, mini-batch and stochastic gradient descent?",
  "Please keep each answer exam-ready, with the key formula where there is one, because my professor asks for derivations and I also want one line on when each idea matters in practice so I can say it confidently in the viva.",
].join("\n");

type Case = { id: string; note: string; message: string; selection?: string; parts: Array<[label: string, pattern: RegExp]> };
const CASES: Case[] = [
  { id: "c1-os-three-and-compare", note: "os", message: "Explain deadlock, starvation and livelock, and compare them.",
    parts: [["deadlock", /deadlock/i], ["starvation", /starvation/i], ["livelock", /livelock/i], ["comparison table", /\n\|.*\|\s*\n\|[\s:|-]+\|/]] },
  { id: "c2-cn-four-parts", note: "cn", message: "Explain TCP's three-way handshake, flow control and congestion control, and compare TCP with UDP.",
    parts: [["handshake", /SYN/], ["flow control", /flow control|receive window|rwnd/i], ["congestion control", /congestion/i], ["UDP compared", /UDP/]] },
  { id: "c3-long-passage", note: "long", message: "Explain this passage.", selection: PASSAGE,
    parts: [["2NF", /2NF|second normal/i], ["3NF", /3NF|third normal/i], ["BCNF", /BCNF|Boyce/i], ["ACID", /atomicity|ACID/i], ["serializability", /serializab/i]] },
  { id: "c4-whole-note", note: "long", message: "Make notes on this whole note: every unit, in order, so I can study from them instead of the slides.",
    parts: UNITS.map(([name]): [string, RegExp] => [name, new RegExp(name.split(" ")[0]!.replace("+", "\\+"), "i")]) },
  { id: "c5-long-question", note: "dl", message: LONG_QUESTION,
    parts: [["perceptron", /perceptron/i], ["activations compared", /tanh/i], ["backpropagation", /chain rule/i], ["vanishing gradient", /vanishing/i], ["dropout + L2", /dropout/i], ["batch vs SGD", /mini-?batch/i]] },
  { id: "c6-dsa-three-with-complexity", note: "dsa", message: "Explain BFS, DFS and Dijkstra's algorithm, give the time complexity of each, and say when to use which.",
    parts: [["BFS", /BFS|breadth/i], ["DFS", /DFS|depth/i], ["Dijkstra", /Dijkstra/i], ["complexities", /O\(/], ["when to use", /use (BFS|DFS|Dijkstra)|when to use|choose/i]] },
  { id: "c7-fin-three-with-examples", note: "fin", message: "Explain present value, future value and annuities, with a worked numerical example of each.",
    parts: [["present value", /present value/i], ["future value", /future value/i], ["annuity", /annuit/i], ["three worked examples", /(=[^\n]*\d[\s\S]*){3}/]] },
  { id: "c8-ent-connect", note: "ent", message: "What are an MVP, a pivot and validated learning? Give an example of each and explain how they connect.",
    parts: [["MVP", /MVP|minimum viable/i], ["pivot", /pivot/i], ["validated learning", /validated learning/i], ["how they connect", /loop|cycle|connect|together/i]] },
];

let calls: Array<{ input: number; output: number; cost: number }> = [];
setLlmCallSink(async e => { calls.push({ input: e.usage.inputTokens ?? 0, output: e.usage.outputTokens ?? 0, cost: costOf(e).estimatedCostMicros ?? 0 }); });
const realLog = console.log;
console.log = () => {};

const all: Record<string, NoteFx> = { ...NOTES, long: LONG };
const L = await seedLearner({ name: "Coverage eval", subjects: Object.values(all).map(n => ({ name: n.subject, topics: n.topics })) }, `coverage_${Date.now()}`);
const structure = await loadStudyStructure(L.profileId);
const ids: Record<string, string> = {};
for (const [key, n] of Object.entries(all)) {
  const subjectId = structure.subjects.find(s => s.name === n.subject)!.id;
  const made = await createNote(L.profileId, { title: n.title, body: n.body, subjectId, topicName: n.topic });
  if (!made.ok) throw new Error(`note ${key}: ${made.message}`);
  ids[key] = made.note.id;
}

const label = process.env.COVERAGE_LABEL ?? "current";
const out: string[] = [`# Tutor coverage · ${label}`, "", `Run ${new Date().toISOString()} · Claude (provider default model) · real tutor code, test database.`, "",
  "| Case | Sent (message / passage / note chars, model saw) | Result | Parts answered | Words | Tokens in → out | Cost |", "|---|---|---|---|---|---|---|"];
let asked = 0, answered = 0;
const detail: string[] = [];
for (const c of CASES) {
  calls = [];
  const body = all[c.note]!.body;
  const r = await tutorOnNote(L.profileId, ids[c.note]!, { mode: "explain", message: c.message, ...(c.selection ? { selection: c.selection } : {}) }, generateOpenAIText) as unknown as { ok: boolean; message?: string; sections?: Array<{ text: string }> };
  const md = r.ok ? (r.sections ?? []).map(s => s.text).join("\n\n") : "";
  const hit = c.parts.filter(([, p]) => p.test(md));
  const missed = c.parts.filter(([, p]) => !p.test(md)).map(([l]) => l);
  asked += c.parts.length; answered += hit.length;
  const words = md.split(/\s+/).filter(Boolean).length;
  const tin = calls.reduce((s, x) => s + x.input, 0), tout = calls.reduce((s, x) => s + x.output, 0);
  const seen = Math.min(body.length, TUTOR_NOTE_WINDOW);
  out.push(`| ${c.id} | ${c.message.length} / ${c.selection?.length ?? 0} / ${body.length} (saw ${seen}) | ${r.ok ? "answered" : `refused: ${r.message}`} | ${hit.length}/${c.parts.length}${missed.length ? ` (missed: ${missed.join(", ")})` : ""} | ${words} | ${tin} → ${tout} | $${(calls.reduce((s, x) => s + x.cost, 0) / 1e6).toFixed(4)} |`);
  detail.push(`## ${c.id}`, "", `> ${c.message.split("\n")[0]}${c.message.includes("\n") ? " …" : ""}`, "", md || `_(${r.message ?? "no answer"})_`, "");
  realLog(`${c.id}: ${hit.length}/${c.parts.length} · ${r.ok ? `${words} words` : `refused: ${r.message}`}`);
}
out.push("", `**Coverage: ${answered}/${asked} parts (${Math.round((answered / asked) * 100)}%).**`, "", ...detail);
writeFileSync(join(dir, `COVERAGE-${label}.md`), out.join("\n"));
realLog(`coverage ${answered}/${asked}`);
await dropLearners([L.id]);
await prisma.$disconnect();
process.exit(0);
