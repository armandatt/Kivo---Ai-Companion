// ─── Interactive blocks in notes (Dec 2026) ──────────────────────────────────
// Nova (or the learner) can put blocks in a note that do more than text:
// a diagram, a chart, a timeline, flashcards, a quiz, a step-through, and
// (behind NOTE_WIDGETS) a small sandboxed simulation. Each is a fenced block
// in the note's Markdown, so it is saved with the note, edited as text,
// regenerated, exported to Markdown and carried in a .kio file unchanged:
//
//   ```mermaid          a diagram (flowchart, sequence, state, class)
//   ```kio-chart        {"type":"bar"|"line"|"scatter","title","x":[…],"series":[{"name","values":[…]}]}
//   ```kio-timeline     {"title","events":[{"when","what","detail"}]}
//   ```kio-flashcards   {"cards":[{"front","back"}]}
//   ```kio-quiz         {"questions":[{"q","choices":[…],"answer":0,"why"}]}
//   ```kio-steps        {"title","steps":[{"title","text","state"}]}
//   ```kio-widget       an HTML document (scripts allowed, nothing else)
//
// Pure: parsing and checking only, shared by the server (what the model may
// write) and the web app (what it draws). Anything that does not parse is
// shown as its text, never dropped.

export const ARTIFACT_LANGS = ["kio-chart", "kio-timeline", "kio-flashcards", "kio-quiz", "kio-steps", "kio-widget"] as const;
export type ArtifactLang = (typeof ARTIFACT_LANGS)[number];
export const isArtifactLang = (lang: string | undefined | null): lang is ArtifactLang => !!lang && (ARTIFACT_LANGS as readonly string[]).includes(lang);

export type ChartSpec = { type: "bar" | "line" | "scatter"; title: string | null; x: Array<string | number>; series: Array<{ name: string; values: number[] }> };
export type TimelineSpec = { title: string | null; events: Array<{ when: string; what: string; detail: string | null }> };
export type FlashcardsSpec = { cards: Array<{ front: string; back: string }> };
export type QuizSpec = { questions: Array<{ q: string; choices: string[]; answer: number; why: string | null }> };
export type StepsSpec = { title: string | null; steps: Array<{ title: string; text: string; state: string | null }> };

export type Artifact =
  | { kind: "kio-chart"; spec: ChartSpec }
  | { kind: "kio-timeline"; spec: TimelineSpec }
  | { kind: "kio-flashcards"; spec: FlashcardsSpec }
  | { kind: "kio-quiz"; spec: QuizSpec }
  | { kind: "kio-steps"; spec: StepsSpec }
  | { kind: "kio-widget"; html: string };

const MAX = { items: 60, series: 6, text: 600, title: 160, widget: 40_000 };
const str = (v: unknown, max = MAX.text): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, MAX.items) : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

/** A block's JSON, read and checked; null when it is not one this kind takes. */
export function readArtifact(lang: string, text: string): Artifact | null {
  if (lang === "kio-widget") {
    const html = text.trim();
    return html && html.length <= MAX.widget ? { kind: "kio-widget", html } : null;
  }
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return null; }
  const o = obj(raw);
  switch (lang) {
    case "kio-chart": {
      const type = o.type === "line" || o.type === "scatter" ? o.type : o.type === "bar" ? "bar" : null;
      const x = list(o.x).map(v => (typeof v === "number" ? v : str(v, 40) ?? "")).filter(v => v !== "");
      const series = list(o.series).slice(0, MAX.series).flatMap(s => {
        const so = obj(s);
        const values = list(so.values).map(num);
        if (!values.length || values.some(v => v === null)) return [];
        return [{ name: str(so.name, 60) ?? "Series", values: values as number[] }];
      });
      if (!type || !x.length || !series.length || series.some(s => s.values.length !== x.length)) return null;
      if (type === "scatter" && x.some(v => typeof v !== "number")) return null;
      return { kind: "kio-chart", spec: { type, title: str(o.title, MAX.title), x, series } };
    }
    case "kio-timeline": {
      const events = list(o.events).flatMap(e => { const eo = obj(e); const when = str(eo.when, 60), what = str(eo.what, MAX.title); return when && what ? [{ when, what, detail: str(eo.detail) }] : []; });
      return events.length ? { kind: "kio-timeline", spec: { title: str(o.title, MAX.title), events } } : null;
    }
    case "kio-flashcards": {
      const cards = list(o.cards).flatMap(c => { const co = obj(c); const front = str(co.front), back = str(co.back); return front && back ? [{ front, back }] : []; });
      return cards.length ? { kind: "kio-flashcards", spec: { cards } } : null;
    }
    case "kio-quiz": {
      const questions = list(o.questions).flatMap(q => {
        const qo = obj(q);
        const text = str(qo.q), choices = list(qo.choices).map(c => str(c, 300)).filter((c): c is string => !!c).slice(0, 6);
        const answer = num(qo.answer);
        if (!text || choices.length < 2 || answer === null || !Number.isInteger(answer) || answer < 0 || answer >= choices.length) return [];
        return [{ q: text, choices, answer, why: str(qo.why) }];
      });
      return questions.length ? { kind: "kio-quiz", spec: { questions } } : null;
    }
    case "kio-steps": {
      const steps = list(o.steps).flatMap(s => { const so = obj(s); const title = str(so.title, MAX.title), text = str(so.text); return title && text ? [{ title, text, state: str(so.state, 400) }] : []; });
      return steps.length ? { kind: "kio-steps", spec: { title: str(o.title, MAX.title), steps } } : null;
    }
  }
  return null;
}

/** What the model is told about the blocks it may write (widgets only when on). */
export function artifactGuide(o: { widgets: boolean }): string {
  return [
    "INTERACTIVE BLOCKS: where one teaches better than text, add it as a fenced block; the text must still make sense without it. Use them sparingly (at most one of each kind per note, never for decoration):",
    "- A diagram for a process, a structure or a state change: ```mermaid (flowchart, sequenceDiagram, stateDiagram-v2 or classDiagram), small and valid; no HTML in labels.",
    "- A chart when the note has numbers to compare or a trend: ```kio-chart with JSON {\"type\":\"bar\"|\"line\"|\"scatter\",\"title\":string,\"x\":[labels or numbers],\"series\":[{\"name\":string,\"values\":[numbers, one per x]}]}.",
    "- A timeline for history or an ordered sequence of dated events: ```kio-timeline with JSON {\"title\":string,\"events\":[{\"when\":string,\"what\":string,\"detail\":string}]}.",
    "- A step-through for an algorithm or a protocol run on a small example: ```kio-steps with JSON {\"title\":string,\"steps\":[{\"title\":string,\"text\":string,\"state\":string (the data after this step, e.g. the array) }]}.",
    "- Flashcards at the end of a study note: ```kio-flashcards with JSON {\"cards\":[{\"front\":string,\"back\":string}]} (4 to 10 cards).",
    "- A short self-check quiz at the end of a study note: ```kio-quiz with JSON {\"questions\":[{\"q\":string,\"choices\":[3 or 4 strings],\"answer\":index of the right choice from 0,\"why\":string}]} (2 to 5 questions).",
    o.widgets
      ? "- Only when a small simulation teaches what nothing else can (a sorting animation, a physics toy): ```kio-widget with one self-contained HTML document, inline <style> and <script> only, no external links, images, fonts or network requests, under 300 lines."
      : null,
    "The JSON inside these blocks must be valid JSON on its own (double quotes, no comments, no trailing commas).",
  ].filter(Boolean).join("\n");
}

/** Every interactive block in a note's text, with whether it reads. For checks and tests. */
export function artifactsIn(markdown: string): Array<{ lang: string; ok: boolean }> {
  const out: Array<{ lang: string; ok: boolean }> = [];
  const lines = markdown.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i]!.trim();
    if (!t.startsWith("```")) continue;
    const lang = t.slice(3).trim();
    const body: string[] = [];
    let j = i + 1;
    while (j < lines.length && lines[j]!.trim() !== "```") body.push(lines[j++]!);
    if (isArtifactLang(lang)) out.push({ lang, ok: readArtifact(lang, body.join("\n")) !== null });
    i = j;
  }
  return out;
}

// ── A static version, for PDF and plain Markdown readers ─────────────────────
// Each interactive block becomes the plain Markdown it stands for (a table, a
// list, the answers under the questions); a diagram keeps its source under a
// line saying it is drawn in Kio; a widget is named, not run. Anything that
// does not read stays as it is.
export function staticArtifact(lang: string, text: string): string | null {
  if (lang === "mermaid") return `*Diagram (drawn in Kio):*\n\n\`\`\`\n${text}\n\`\`\``;
  const a = readArtifact(lang, text);
  if (!a) return null;
  const cell = (s: string | number) => String(s).split("|").join("/").split("\n").join(" ");
  switch (a.kind) {
    case "kio-chart": {
      const { spec } = a;
      return [spec.title ? `**${spec.title}** (chart)` : "**Chart**", "", `| | ${spec.series.map(s => cell(s.name)).join(" | ")} |`, `|---|${spec.series.map(() => "---|").join("")}`,
        ...spec.x.map((x, i) => `| ${cell(x)} | ${spec.series.map(s => s.values[i]).join(" | ")} |`)].join("\n");
    }
    case "kio-timeline":
      return [a.spec.title ? `**${a.spec.title}**` : "**Timeline**", "", ...a.spec.events.map(e => `- **${e.when}**: ${e.what}${e.detail ? `. ${e.detail}` : ""}`)].join("\n");
    case "kio-flashcards":
      return ["**Flashcards**", "", "| Question | Answer |", "|---|---|", ...a.spec.cards.map(c => `| ${cell(c.front)} | ${cell(c.back)} |`)].join("\n");
    case "kio-quiz":
      return ["**Quick check**", "", ...a.spec.questions.flatMap((q, i) => [`${i + 1}. ${q.q}`, ...q.choices.map((c, ci) => `   - ${c}${ci === q.answer ? " ✓" : ""}`), ...(q.why ? [`   *${q.why}*`] : [])])].join("\n");
    case "kio-steps":
      return [a.spec.title ? `**${a.spec.title}**` : "**Step by step**", "", ...a.spec.steps.map((s, i) => `${i + 1}. **${s.title}**: ${s.text}${s.state ? ` (\`${s.state.split("\n").join(" ")}\`)` : ""}`)].join("\n");
    case "kio-widget":
      return "*An interactive widget made by Nova: open this note in Kio to run it.*";
  }
}

/** The note's text with every interactive block (and diagram) in its static form. */
export function withStaticArtifacts(markdown: string): string {
  const lines = markdown.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i]!.trim();
    const lang = t.startsWith("```") ? t.slice(3).trim() : "";
    if (!(lang === "mermaid" || isArtifactLang(lang))) { out.push(lines[i]!); continue; }
    const body: string[] = [];
    let j = i + 1;
    while (j < lines.length && lines[j]!.trim() !== "```") body.push(lines[j++]!);
    const plain = staticArtifact(lang, body.join("\n"));
    if (plain === null) out.push(...lines.slice(i, Math.min(j + 1, lines.length)));
    else out.push(plain);
    i = j;
  }
  return out.join("\n");
}
