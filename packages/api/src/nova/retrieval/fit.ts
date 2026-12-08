// ─── Long material, read through retrieval (Dec 2026) ─────────────────────────
// Learners never hit a size limit when they paste or select: text that is too
// long to go into one prompt whole is cut into its sections, the sections that
// best match what was asked are kept (in their original order) up to a budget,
// and the model is told plainly which sections it was not given. Nothing is
// silently dropped: what was left out is named.
//
// Pure and deterministic: no model call, no regex (SKILL.md). Ranking is a
// small BM25 over words, which is enough to find the sections a question is
// about; it decides only what is shown, never what the learner meant.

export type Chunk = { index: number; heading: string | null; text: string };
export type Fitted = { text: string; partial: boolean; omitted: string[]; chunks: number; kept: number };

const CHUNK_TARGET = 2_400;   // characters per piece of a long section
const STOP = new Set(("a an the and or but if of to in on at by for with from as is are was were be been being this that these those it its " +
  "what which who whom how why when where do does did can could should would will shall may might must not no yes i me my we our you your " +
  "he she they them their there here than then so such into about over under also just only very more most each every all any some " +
  "explain tell give show make write please note notes whole this").split(" "));

function isWordChar(c: string): boolean {
  const code = c.charCodeAt(0);
  return (c >= "a" && c <= "z") || (c >= "0" && c <= "9") || code > 127;
}

/** The words of a text, lower-cased, without stop words, cut to a stem of 6 letters. */
export function termsOf(text: string): string[] {
  const out: string[] = [];
  let w = "";
  for (const ch of text.toLowerCase() + " ") {
    if (isWordChar(ch)) { w += ch; continue; }
    if (w.length >= 2 && !STOP.has(w)) out.push(w.length > 6 ? w.slice(0, 6) : w);
    w = "";
  }
  return out;
}

function headingOf(line: string): string | null {
  const t = line.trimStart();
  let n = 0;
  while (n < t.length && t[n] === "#") n++;
  if (n === 0 || n > 6 || t[n] !== " ") return null;
  const title = t.slice(n + 1).trim();
  return title || null;
}

/** The text in pieces: one per heading's section, long sections cut at paragraph breaks. */
export function chunksOf(text: string): Chunk[] {
  const sections: Array<{ heading: string | null; lines: string[] }> = [{ heading: null, lines: [] }];
  let inCode = false;
  for (const line of text.split("\n")) {
    if (line.trimStart().startsWith("```")) inCode = !inCode;
    const h = inCode ? null : headingOf(line);
    if (h) sections.push({ heading: h, lines: [line] });
    else sections[sections.length - 1]!.lines.push(line);
  }
  const out: Chunk[] = [];
  for (const s of sections) {
    const body = s.lines.join("\n");
    if (!body.trim()) continue;
    if (body.length <= CHUNK_TARGET * 1.5) { out.push({ index: out.length, heading: s.heading, text: body }); continue; }
    let piece = "";
    for (const para of body.split("\n\n")) {
      if (piece && piece.length + para.length + 2 > CHUNK_TARGET) { out.push({ index: out.length, heading: s.heading, text: piece }); piece = ""; }
      // A single paragraph longer than a piece is cut at a line, else at a space.
      let rest = para;
      while (rest.length > CHUNK_TARGET * 1.5) {
        let cut = rest.lastIndexOf("\n", CHUNK_TARGET);
        if (cut < CHUNK_TARGET / 2) cut = rest.lastIndexOf(" ", CHUNK_TARGET);
        if (cut < CHUNK_TARGET / 2) cut = CHUNK_TARGET;
        out.push({ index: out.length, heading: s.heading, text: (piece ? `${piece}\n\n` : "") + rest.slice(0, cut) });
        piece = "";
        rest = rest.slice(cut).trimStart();
      }
      piece = piece ? `${piece}\n\n${rest}` : rest;
    }
    if (piece.trim()) out.push({ index: out.length, heading: s.heading, text: piece });
  }
  return out;
}

/** BM25 scores of each chunk for the query. */
export function scoreChunks(chunks: Chunk[], query: string): number[] {
  const q = [...new Set(termsOf(query))];
  if (!q.length) return chunks.map(() => 0);
  const docs = chunks.map(c => termsOf(`${c.heading ?? ""} ${c.heading ?? ""} ${c.text}`));
  const avg = docs.reduce((s, d) => s + d.length, 0) / Math.max(1, docs.length);
  const df = new Map(q.map(t => [t, docs.filter(d => d.includes(t)).length]));
  return docs.map(d => {
    const tf = new Map<string, number>();
    for (const t of d) tf.set(t, (tf.get(t) ?? 0) + 1);
    return q.reduce((s, t) => {
      const f = tf.get(t) ?? 0;
      if (!f) return s;
      const idf = Math.log(1 + (docs.length - df.get(t)! + 0.5) / (df.get(t)! + 0.5));
      return s + idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.length / Math.max(1, avg)));
    }, 0);
  });
}

/**
 * The text whole when it fits the budget; otherwise its best-matching pieces
 * for the query, in their original order, the first piece always kept (it
 * says what the material is), with a marker where pieces were left out and
 * the left-out sections named.
 */
export function fitText(text: string, opts: { query: string; budget: number }): Fitted {
  if (text.length <= opts.budget) return { text, partial: false, omitted: [], chunks: 1, kept: 1 };
  const chunks = chunksOf(text);
  const scores = scoreChunks(chunks, opts.query);
  const order = chunks.map((c, i) => i).sort((a, b) => (scores[b]! - scores[a]!) || a - b);
  const keep = new Set<number>();
  let used = 0;
  const take = (i: number) => { const len = chunks[i]!.text.length + 60; if (used + len > opts.budget) return false; keep.add(i); used += len; return true; };
  if (chunks.length) take(0);
  for (const i of order) if (!keep.has(i)) take(i);
  const out: string[] = [];
  const omitted: string[] = [];
  let gap: string[] = [];
  const flushGap = () => {
    if (!gap.length) return;
    const names = [...new Set(gap)];
    out.push(`(… left out here: ${names.join("; ")} …)`);
    omitted.push(...names);
    gap = [];
  };
  for (const c of chunks) {
    if (keep.has(c.index)) { flushGap(); out.push(c.text); }
    else gap.push(c.heading ?? `part ${c.index + 1}`);
  }
  flushGap();
  return { text: out.join("\n\n"), partial: true, omitted: [...new Set(omitted)], chunks: chunks.length, kept: keep.size };
}

/** One line for a prompt that says what was left out, or null when nothing was. */
export function omittedLine(what: string, f: Fitted): string | null {
  if (!f.partial) return null;
  return `${what} was too long to give whole: you have the parts most related to the request${f.omitted.length ? `; left out: ${f.omitted.slice(0, 30).join("; ")}${f.omitted.length > 30 ? `; and ${f.omitted.length - 30} more` : ""}` : ""}. If the request needs a part you were not given, say which, plainly.`;
}
