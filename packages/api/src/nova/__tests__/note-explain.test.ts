import { asNovaSection, capHeadings, citationsToLinks, explainIntoNote, explainPrompt, parseExplainRequest, splitTitle } from "../product/note-explain";

jest.mock("../../services/openai.service", () => ({ generateOpenAIText: jest.fn() }));

const SRC = {
  note: { id: "n1", title: "Deadlocks", body: "# Deadlocks\nFour conditions: mutual exclusion, hold and wait, no preemption, circular wait.", subjectId: "s1", subjectName: "OS", topicName: "Deadlocks", updatedAt: "2026-12-08T00:00:00Z", bodyLength: 80 },
  related: [{ id: "n2", title: "Banker's algorithm", body: "Safe state.", why: "same_topic" as const }],
};

describe("Explain into my notes", () => {
  it("asks for a section to rewrite, and refuses beyond ~80 pages", () => {
    expect(parseExplainRequest({})).toMatchObject({ ok: true, request: { action: "write" } });
    expect(parseExplainRequest({ action: "simpler" })).toMatchObject({ ok: false });
    expect(parseExplainRequest({ action: "deeper", section: "## X\ntext" })).toMatchObject({ ok: true });
    expect(parseExplainRequest({ passage: "x".repeat(300_001) })).toMatchObject({ ok: false });
    expect(parseExplainRequest({ action: "delete" })).toMatchObject({ ok: false });
  });

  it("turns citations into links to their notes, and drops the note's own", () => {
    const labels = new Map([["S2", { title: "Banker's algorithm", url: null }]]);
    expect(citationsToLinks("Four conditions [S1]. Safe states [S2]. Unknown [S9].", labels)).toBe("Four conditions. Safe states ([[Banker's algorithm]]). Unknown.");
  });

  it("keeps headings to the three levels a note draws", () => {
    expect(capHeadings("#### Deep\n```\n#### code\n```\n## Two")).toBe("### Deep\n```\n#### code\n```\n## Two");
  });

  it("puts Nova's words in a Nova section, title from the first heading", () => {
    expect(splitTitle("## Deadlocks, explained\n\nA deadlock is…")).toEqual({ title: "Deadlocks, explained", body: "A deadlock is…" });
    expect(asNovaSection("Deadlocks", "A deadlock is…\n\n- one")).toBe("> [!nova] Deadlocks\n> A deadlock is…\n>\n> - one");
  });

  it("gives the whole note when it fits, and the passage, and asks for everything in it", () => {
    const p = explainPrompt({ action: "write", passage: "Hold and wait means…", section: null, focus: null }, SRC, null);
    expect(p).toContain("explains the PASSAGE");
    expect(p).toContain("Four conditions");
    expect(p).toContain("--- S2 (another note of theirs): Banker's algorithm");
  });

  it("returns editable note text as a Nova section, from one model call", async () => {
    const generate = jest.fn(async () => "## Deadlocks\n\nA **deadlock** is when processes wait on each other forever [S1].\n\n```mermaid\nflowchart LR\nA-->B\n```\n\n### Summary\n- Four conditions [S2]");
    const r = await explainIntoNote("p1", "n1", { action: "write" }, generate as never, { load: async () => SRC });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ ok: true, title: "Deadlocks", stopped: false });
    if (!r.ok) throw new Error();
    expect(r.callout.startsWith("> [!nova] Deadlocks\n")).toBe(true);
    expect(r.callout).toContain("> ```mermaid");
    expect(r.markdown).toContain("([[Banker's algorithm]])");
    expect(r.markdown).not.toContain("[S1]");
  });

  it("says plainly when the model fails, and never adds anything", async () => {
    const r = await explainIntoNote("p1", "n1", {}, (async () => { throw new Error("Claude request failed (model x: out of time)"); }) as never, { load: async () => SRC });
    expect(r).toMatchObject({ ok: false, error: "unavailable" });
  });
});
