import { artifactGuide, artifactsIn, isArtifactLang, readArtifact, staticArtifact, withStaticArtifacts } from "../product/note-artifacts";

describe("interactive blocks in notes", () => {
  it("reads each kind from its fenced JSON", () => {
    expect(readArtifact("kio-chart", JSON.stringify({ type: "bar", title: "Marks", x: ["U1", "U2"], series: [{ name: "Me", values: [12, "15"] }] })))
      .toEqual({ kind: "kio-chart", spec: { type: "bar", title: "Marks", x: ["U1", "U2"], series: [{ name: "Me", values: [12, 15] }] } });
    expect(readArtifact("kio-quiz", JSON.stringify({ questions: [{ q: "2+2?", choices: ["3", "4"], answer: 1, why: "Arithmetic." }] }))?.kind).toBe("kio-quiz");
    expect(readArtifact("kio-flashcards", JSON.stringify({ cards: [{ front: "TLB", back: "Translation lookaside buffer" }] }))?.kind).toBe("kio-flashcards");
    expect(readArtifact("kio-steps", JSON.stringify({ steps: [{ title: "Pass 1", text: "Swap 5 and 3", state: "[3,5,8]" }] }))?.kind).toBe("kio-steps");
    expect(readArtifact("kio-timeline", JSON.stringify({ events: [{ when: "1969", what: "ARPANET" }] }))?.kind).toBe("kio-timeline");
    expect(readArtifact("kio-widget", "<canvas id=c></canvas><script>1</script>")?.kind).toBe("kio-widget");
  });

  it("refuses what does not read, so the note shows its text instead", () => {
    expect(readArtifact("kio-chart", "{not json")).toBeNull();
    expect(readArtifact("kio-chart", JSON.stringify({ type: "bar", x: ["a", "b"], series: [{ values: [1] }] }))).toBeNull();   // lengths differ
    expect(readArtifact("kio-chart", JSON.stringify({ type: "scatter", x: ["a"], series: [{ values: [1] }] }))).toBeNull();     // scatter needs numbers
    expect(readArtifact("kio-quiz", JSON.stringify({ questions: [{ q: "x", choices: ["a", "b"], answer: 5 }] }))).toBeNull();
    expect(readArtifact("kio-widget", "x".repeat(40_001))).toBeNull();
    expect(isArtifactLang("python")).toBe(false);
  });

  it("finds the blocks in a note, and says which read", () => {
    const md = "# OS\n\n```kio-quiz\n{\"questions\":[{\"q\":\"x?\",\"choices\":[\"a\",\"b\"],\"answer\":0}]}\n```\n\n```python\nprint(1)\n```\n\n```kio-chart\nbroken\n```\n";
    expect(artifactsIn(md)).toEqual([{ lang: "kio-quiz", ok: true }, { lang: "kio-chart", ok: false }]);
  });

  it("tells the model about widgets only when they are on", () => {
    expect(artifactGuide({ widgets: false })).not.toContain("kio-widget");
    expect(artifactGuide({ widgets: true })).toContain("kio-widget");
  });
});

describe("static versions for PDF and Markdown", () => {
  it("turns each block into plain Markdown, and leaves the rest alone", () => {
    const md = "Intro\n\n```kio-flashcards\n{\"cards\":[{\"front\":\"TLB\",\"back\":\"A cache of page-table entries\"}]}\n```\n\n```python\nx = 1\n```\n\n```kio-chart\nbroken\n```";
    const out = withStaticArtifacts(md);
    expect(out).toContain("| TLB | A cache of page-table entries |");
    expect(out).toContain("```python\nx = 1\n```");
    expect(out).toContain("```kio-chart\nbroken\n```");
    expect(staticArtifact("kio-quiz", JSON.stringify({ questions: [{ q: "2+2?", choices: ["3", "4"], answer: 1 }] }))).toContain("- 4 ✓");
    expect(staticArtifact("kio-widget", "<p>x</p>")).toContain("open this note in Kio");
  });
});
