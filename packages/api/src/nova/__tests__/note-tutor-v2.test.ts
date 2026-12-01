// Tutor v2 (NOVA_TUTOR_V2, Dec 2026): one Markdown answer in the style
// guide's shape, checked by code. Citations survive only for given sources,
// spacing (code, nested lists) is kept, sources are numbered by first use,
// an exam answer carries its marks, a refresher topic only from the list
// code made, a chip's follow-up carries the answer it follows, and "off"
// is the v1 tutor.

import { readFileSync } from "node:fs";
import { join } from "node:path";

jest.mock("@repo/db/client", () => ({ prisma: {} }));
jest.mock("../../services/openai.service", () => ({ generateOpenAIText: jest.fn() }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { citedIn, keepCitationsAsWritten, parseTutorRequest, readV2Answer, repairJsonEscapes, tutorOnNote } = require("../product/note-tutor") as typeof import("../product/note-tutor");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { liveStrings, TUTOR_LIVE_KEYS } = require("../product/reply-stream") as typeof import("../product/reply-stream");
import type { NoteSources } from "../product/notes";
import { markedNote } from "../product/note-tutor";

const BODY = "# Deadlocks\n\nA deadlock needs four conditions: mutual exclusion, hold and wait, no preemption, circular wait.\n\n## Avoidance\n\nThe Banker's algorithm checks for a safe state.";
const material = (body = BODY): NoteSources => ({
  note: { id: "n1", title: "OS notes", body, subjectId: "os", subjectName: "Operating Systems", topicName: "Deadlocks", updatedAt: "2026-12-01T10:00:00.000Z", bodyLength: body.length },
  related: [{ id: "n2", title: "Banker's algorithm", body: "Avoids deadlock by checking safe states.", why: "links_to" }],
});
const sources = [
  { id: "S1", kind: "note" as const, recordId: "n1", title: "OS notes", domain: null, url: null },
  { id: "S2", kind: "note" as const, recordId: "n2", title: "Banker's algorithm", domain: null, url: null },
];
const v2 = (over: Record<string, unknown>) => JSON.stringify({ markdown: "", refs: [], notInSources: false, examMarks: null, refresher: null, followUps: [], editRequest: false, place: null, ...over });
const blocks = markedNote(BODY, null).blocks;

beforeEach(() => { delete process.env.NOVA_TUTOR_V2; delete process.env.NOVA_TUTOR_EFFORT; });

describe("the answer is checked", () => {
  it("keeps citations of given sources only, and every space as written", () => {
    const text = "Answer [S1][S9].\n\n```python\ndef f():\n    return 1\n```\n\n1. Step\n   - nested  point [S2]";
    const kept = keepCitationsAsWritten(text, new Set(["S1", "S2"]));
    expect(kept).toContain("[S1].");
    expect(kept).not.toContain("S9");
    expect(kept).toContain("    return 1");
    expect(kept).toContain("   - nested  point [S2]");
  });

  it("a bracket mixing a source and a passage keeps the citation and names the passage", () => {
    const out = readV2Answer(v2({ markdown: "Money grows [S1 b1]. Also [S2, b9]." }), "explain", sources, blocks, [], null)!;
    expect(out.sections[0]!.text).toBe("Money grows [S1]. Also [S2].");
    expect(out.sections[0]!.refs!.map(r => r.block)).toEqual(["b1"]);
  });

  it("numbers sources by first use; the note counts when its passages were named", () => {
    expect(citedIn("a [S2] b [S1] c [S2]", ["S1", "S2", "S3"])).toEqual(["S2", "S1"]);
    const out = readV2Answer(v2({ markdown: "Four conditions [S2].", refs: ["b1", "b99"] }), "explain", sources, blocks, [], null)!;
    expect(out.cited).toEqual(["S2", "S1"]);
    expect(out.sections[0]!.refs!.map(r => r.block)).toEqual(["b1"]);
    expect(out.sections[0]!.basis).toBe("notes");
  });

  it("an answer from outside their notes says so first, and is Nova's own", () => {
    const out = readV2Answer(v2({ markdown: "TCP uses a three-way handshake.", notInSources: true }), "explain", sources, blocks, [], null)!;
    expect(out.sections[0]!.text.startsWith("Not in your notes. From general knowledge:")).toBe(true);
    expect(out.sections[0]!.basis).toBe("nova");
    expect(out.cited).toEqual([]);
  });

  it("an exam answer carries its marks; a typed request for marks is kept only as 2, 5 or 10", () => {
    expect(readV2Answer(v2({ markdown: "x" }), "exam", sources, blocks, [], 10)!.examMarks).toBe(10);
    expect(readV2Answer(v2({ markdown: "x", examMarks: 5 }), "explain", sources, blocks, [], null)!.examMarks).toBe(5);
    expect(readV2Answer(v2({ markdown: "x", examMarks: 7 }), "explain", sources, blocks, [], null)!.examMarks).toBeNull();
  });

  it("a refresher is only a topic from the list code gave", () => {
    const standing = [{ topicId: "t1", topic: "Recursion", subjectId: "os", state: "shaky" as const }];
    expect(readV2Answer(v2({ markdown: "x", refresher: "recursion" }), "explain", sources, blocks, standing, null)!.refresher).toMatchObject({ topicId: "t1" });
    expect(readV2Answer(v2({ markdown: "x", refresher: "Graphs" }), "explain", sources, blocks, standing, null)!.refresher).toBeNull();
  });

  it("an unreadable or empty reply is refused; a request to edit the note is handed on", () => {
    expect(readV2Answer("no json", "explain", sources, blocks, [], null)).toBeNull();
    expect(readV2Answer(v2({ markdown: "" }), "explain", sources, blocks, [], null)).toBeNull();
    expect(readV2Answer(v2({ markdown: "", editRequest: true }), "explain", sources, blocks, [], null)).toMatchObject({ editRequest: true, sections: [] });
  });

  it("LaTeX written with single backslashes in the JSON survives; JSON's own escapes are kept", () => {
    const raw = String.raw`{"markdown": "$\frac{a}{b}$, $a \times b$, $\log n$\nnext, \\theta ok, \"q\""}`;
    const out = readV2Answer(raw, "explain", sources, blocks, [], null)!;
    expect(out.sections[0]!.text).toBe(String.raw`$\frac{a}{b}$, $a \times b$, $\log n$` + "\nnext, " + String.raw`\theta ok, "q"`);
    expect(repairJsonEscapes(String.raw`{"a":"\u00e9\t"}`)).toBe(String.raw`{"a":"\u00e9\t"}`);
  });

  it("the live words are the answer, never an exercise's expected answer", () => {
    expect(liveStrings('{"markdown":"Deadlock is","refs":[]', TUTOR_LIVE_KEYS)).toEqual(["Deadlock is"]);
    expect(liveStrings('{"exercise":{"question":"Why?","answer":"secret"}}', TUTOR_LIVE_KEYS)).toEqual(["Why?"]);
  });
});

describe("what may be asked", () => {
  it("exam marks are 2, 5 or 10 (5 when none is given); a follow-up carries its answer, bounded", () => {
    const e = parseTutorRequest({ mode: "exam", marks: 10 });
    expect(e.ok && e.request.marks).toBe(10);
    const d = parseTutorRequest({ mode: "exam", marks: 3 });
    expect(d.ok && d.request.marks).toBe(5);
    const f = parseTutorRequest({ mode: "simpler", followUpOf: { question: "What is a deadlock?", answer: "x".repeat(9_000) } });
    expect(f.ok && f.request.followUpOf?.answer.length).toBe(6_000);
    const none = parseTutorRequest({ mode: "simpler", followUpOf: { question: "q", answer: "  " } });
    expect(none.ok && none.request.followUpOf).toBeNull();
  });
});

describe("the call", () => {
  it("answers in v2's shape, with the style guide, the follow-up, standing and its effort", async () => {
    process.env.NOVA_TUTOR_EFFORT = "medium";
    const generate = jest.fn().mockResolvedValue(v2({ markdown: "**Deadlock** is four conditions at once [S1].", refs: ["b1"], refresher: "Recursion", followUps: ["Why four?"] }));
    const standing = jest.fn().mockResolvedValue([{ topicId: "t1", topic: "Recursion", subjectId: "os", state: "shaky" }]);
    const out = await tutorOnNote("p1", "n1", { mode: "deeper", followUpOf: { question: "What is a deadlock?", answer: "Four conditions." } }, generate, jest.fn().mockResolvedValue(material()), jest.fn().mockResolvedValue([]), { loadStanding: standing });
    if (!out.ok) throw new Error(out.message);
    expect(out.format).toBe("v2");
    expect(out.cited).toEqual(["S1"]);
    expect(out.refresher).toMatchObject({ topic: "Recursion", state: "shaky" });
    const call = generate.mock.calls[0][0];
    expect(call).toMatchObject({ json: true, effort: "medium" });
    expect(call.systemInstruction).toContain("Answer first.");
    expect(call.prompt).toContain("This follows up your earlier answer.");
    expect(call.prompt).toContain("Your answer:\n\"\"\"\nFour conditions.");
    expect(call.prompt).toContain("STANDING: Recursion (Shaky)");
    expect(standing).toHaveBeenCalledWith("p1", "os", "Deadlocks");
  });

  it("an exam answer is asked for its marks' shape", async () => {
    const generate = jest.fn().mockResolvedValue(v2({ markdown: "x" }));
    const out = await tutorOnNote("p1", "n1", { mode: "exam", marks: 2, message: "deadlocks" }, generate, jest.fn().mockResolvedValue(material()), jest.fn().mockResolvedValue([]), { loadStanding: jest.fn().mockResolvedValue([]) });
    expect(out.ok && out.examMarks).toBe(2);
    expect(generate.mock.calls[0][0].effort).toBe("medium");
    expect(generate.mock.calls[0][0].prompt).toContain("A 2-mark answer");
  });

  it("modes with their own parts keep v1's shape; NOVA_TUTOR_V2=off is v1 for every mode", async () => {
    const v1 = JSON.stringify({ sections: [{ basis: "nova", heading: null, text: "Plain." }], steps: [], exercise: null, quiz: [{ question: "q", choices: ["a", "b"], answer: 0, why: "", basis: "notes" }], ideas: [], cards: [], verdict: null, organize: null, related: [], followUps: [], notInSources: false });
    const quiz = await tutorOnNote("p1", "n1", { mode: "quiz" }, jest.fn().mockResolvedValue(v1), jest.fn().mockResolvedValue(material()), jest.fn().mockResolvedValue([]));
    expect(quiz.ok && quiz.format).toBeUndefined();
    process.env.NOVA_TUTOR_V2 = "off";
    const generate = jest.fn().mockResolvedValue(v1);
    const off = await tutorOnNote("p1", "n1", { mode: "explain", message: "why?" }, generate, jest.fn().mockResolvedValue(material()), jest.fn().mockResolvedValue([]));
    expect(off.ok && off.format).toBeUndefined();
    expect(generate.mock.calls[0][0].effort).toBeUndefined();
    expect(generate.mock.calls[0][0].systemInstruction).not.toContain("Answer first.");
  });

  it("the style guide lives in one file and the tutor reads it from there", () => {
    const style = readFileSync(join(__dirname, "..", "tutor", "style.ts"), "utf8");
    expect(style).toContain("Answer first.");
    expect(style).toContain("Not in your notes. From general knowledge:");
    const tutor = readFileSync(join(__dirname, "..", "product", "note-tutor.ts"), "utf8");
    expect(tutor).toContain('from "../tutor/style"');
  });
});

describe("the extension's Ask Nova answers in the same style (1 Dec)", () => {
  it("uses the shared style guide, without diagrams; NOVA_TUTOR_V2=off is as before", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { answerPageQuestion } = require("../product/page-question") as typeof import("../product/page-question");
    const generate = jest.fn().mockResolvedValue("**Deadlock** is four conditions at once.");
    await answerPageQuestion({ question: "What is a deadlock?", title: "OS", url: "https://example.com/os" }, generate);
    const on = generate.mock.calls[0][0].systemInstruction as string;
    expect(on).toContain("Answer first.");
    expect(on).toContain("This page doesn't cover that.");
    expect(on).not.toContain("mermaid");
    process.env.NOVA_TUTOR_V2 = "off";
    await answerPageQuestion({ question: "What is a deadlock?", title: "OS", url: "https://example.com/os" }, generate);
    expect(generate.mock.calls[1][0].systemInstruction).not.toContain("Answer first.");
  });
});
