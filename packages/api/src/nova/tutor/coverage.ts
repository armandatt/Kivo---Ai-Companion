// ─── Tutor answers the whole question (Dec 2026) ─────────────────────────────
// A request with several parts (three concepts and a comparison, a numbered
// list of viva questions, "make notes on all of this") is planned as parts,
// and code checks afterwards that every part is in the answer. A part left
// out is asked for once more, alone, and added to the answer.
//
// The parts come from two places: the request's own shape (numbered or
// bulleted lines, several questions) read here, and the parts the model says
// it read in the request (the "parts" key of its reply). Code decides what is
// missing; the model only writes. No regex (SKILL.md).

import { termsOf } from "../retrieval/fit";

const isDigit = (c: string | undefined) => !!c && c >= "0" && c <= "9";

// "1. …", "2) …", "- …", "* …", "• …", "(a) …": the item's text, or null.
function listItem(line: string): string | null {
  const t = line.trim();
  if (!t) return null;
  if (t[0] === "-" || t[0] === "*" || t[0] === "•") return t.slice(1).trim() || null;
  let i = 0;
  while (isDigit(t[i])) i++;
  if (i > 0 && i <= 3 && (t[i] === "." || t[i] === ")") && t[i + 1] === " ") return t.slice(i + 2).trim() || null;
  if (t[0] === "(" && t[2] === ")" && t[3] === " ") return t.slice(4).trim() || null;
  return null;
}

/** The parts a request's own shape shows: its list items, else its questions. [] for one plain request. */
export function requestParts(message: string): string[] {
  const items = message.split("\n").map(listItem).filter((x): x is string => !!x);
  if (items.length >= 2) return items.slice(0, 20);
  const questions = message.split("?").map(s => s.trim()).filter((s, i, all) => s.length > 3 && i < all.length - 1);
  if (questions.length >= 2) {
    // The text of each question from its last sentence break.
    return questions.map(q => { const cut = Math.max(q.lastIndexOf(". "), q.lastIndexOf("\n")); return `${(cut >= 0 ? q.slice(cut + 1) : q).trim()}?`; }).slice(0, 20);
  }
  return [];
}

/** The model's parts read from its reply: short strings, at most 20. */
export function modelParts(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === "string" && x.trim().length > 1).map(x => x.trim().slice(0, 160)).slice(0, 20);
}

const overlap = (a: string[], b: Set<string>) => a.filter(t => b.has(t)).length;

/** Both lists, without a model part that repeats one from the request's shape. */
export function mergeParts(fromRequest: string[], fromModel: string[]): string[] {
  const out = [...fromRequest];
  for (const p of fromModel) {
    const t = termsOf(p);
    if (!out.some(o => { const ot = new Set(termsOf(o)); return t.length > 0 && overlap(t, ot) >= Math.ceil(t.length / 2); })) out.push(p);
  }
  return out.slice(0, 20);
}

/**
 * The parts the answer does not cover. A part is covered when at least half
 * of its words (at least one) appear in the answer; a part with no words that
 * count (only stop words) is taken as covered.
 */
export function missingParts(parts: string[], answer: string): string[] {
  const have = new Set(termsOf(answer));
  return parts.filter(p => {
    const t = [...new Set(termsOf(p))];
    if (!t.length) return false;
    return overlap(t, have) < Math.max(1, Math.ceil(t.length / 2));
  });
}

/** The follow-up task for parts the answer left out. */
export function missingTask(parts: string[]): string {
  return `Your earlier answer to this request left out these parts. Answer ONLY these, each fully, in the same style, under a '### ' heading of its own, in this order, without repeating what was already said: ${parts.map((p, i) => `(${i + 1}) ${p}`).join(" ")}`;
}
