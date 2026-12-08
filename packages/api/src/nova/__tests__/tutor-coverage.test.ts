import { chunksOf, fitText, omittedLine, termsOf } from "../retrieval/fit";
import { mergeParts, missingParts, requestParts } from "../tutor/coverage";

const UNITS = ["Normalization", "Transactions", "Indexing", "Recovery", "NoSQL"];
const course = UNITS.map(u => `## ${u}\n\n${`${u} is explained in this lecture with examples. `.repeat(80)}`).join("\n\n");

describe("long text through retrieval", () => {
  it("keeps text that fits whole, untouched", () => {
    const f = fitText("short", { query: "x", budget: 100 });
    expect(f).toMatchObject({ text: "short", partial: false, omitted: [] });
    expect(omittedLine("The passage", f)).toBeNull();
  });

  it("cuts by section and keeps the sections that match, in order, naming the rest", () => {
    expect(chunksOf(course).map(c => c.heading)).toEqual(UNITS.flatMap(u => Array(chunksOf(course).filter(c => c.heading === u).length).fill(u)));
    const f = fitText(course, { query: "how does indexing work", budget: 9_000 });
    expect(f.partial).toBe(true);
    expect(f.text).toContain("## Indexing");
    expect(f.text).toContain("## Normalization");   // the start is always kept
    expect(f.text.length).toBeLessThanOrEqual(9_000);
    expect(f.omitted.length).toBeGreaterThan(0);
    expect(f.text).toContain("left out here");
    expect(omittedLine("The passage", f)).toContain(f.omitted[0]!);
    expect(f.text.indexOf("## Normalization")).toBeLessThan(f.text.indexOf("## Indexing"));
  });

  it("handles a 50-page paste with no headings", () => {
    const paste = Array.from({ length: 50 }, (_, i) => `Page ${i + 1}. ${"The mitochondria makes energy for the cell. ".repeat(70)}`).join("\n\n");
    expect(paste.length).toBeGreaterThan(150_000);
    const f = fitText(paste, { query: "page 37 mitochondria", budget: 24_000 });
    expect(f.partial).toBe(true);
    expect(f.text.length).toBeLessThanOrEqual(24_000);
  });

  it("words without stop words, stemmed", () => {
    expect(termsOf("Explain the Deadlocks and STARVATION")).toEqual(["deadlo", "starva"]);
  });
});

describe("every part answered", () => {
  it("reads the parts from a numbered list and from several questions", () => {
    expect(requestParts("Answer these:\n1. What is a perceptron?\n2) Why ReLU?\n- Compare SGD and Adam")).toEqual(["What is a perceptron?", "Why ReLU?", "Compare SGD and Adam"]);
    expect(requestParts("What is paging? How is it different from segmentation?")).toEqual(["What is paging?", "How is it different from segmentation?"]);
    expect(requestParts("Explain deadlock.")).toEqual([]);
  });

  it("merges the model's parts without repeating the request's", () => {
    expect(mergeParts(["What is paging?"], ["paging", "segmentation"])).toEqual(["What is paging?", "segmentation"]);
  });

  it("finds the parts an answer left out", () => {
    const answer = "### Deadlock\nA deadlock is ...\n### Starvation\nStarvation happens when ...";
    expect(missingParts(["deadlock", "starvation", "livelock", "compare them"], answer)).toEqual(["livelock", "compare them"]);
    expect(missingParts(["the"], answer)).toEqual([]);
  });
});
