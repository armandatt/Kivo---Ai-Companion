// ─── Likely duplicate maps in one account (1 Dec) ─────────────────────────────
// Pure, no imports: the rules scripts/findDuplicateMaps.ts applies (a dry run
// that only reports). A map is a top-level subject with every subject inside
// it. Two maps of one learner are likely duplicates when their names are the
// same once "(imported)", "(restored)", "(copy)" or "(2)" are set aside, or
// when more than DUPLICATE_TOPIC_SHARE of the smaller map's topic titles are
// also in the other (at least DUPLICATE_MIN_TOPICS topics). Nothing is decided
// or deleted from this: the learner deletes the older copy, if they want to.

export const DUPLICATE_TOPIC_SHARE = 0.8;
export const DUPLICATE_MIN_TOPICS = 3;

export interface MapForCompare { id: string; name: string; createdAt: string; topics: string[] }
export interface DuplicatePair { a: string; b: string; reason: "same_name" | "same_topics"; share: number; older: string }

const norm = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
export const baseMapName = (name: string) => norm(name).replace(/\s+\((?:imported|restored|copy)(?:\s+\d+)?\)$/, "").replace(/\s+\(\d+\)$/, "");

/** The share of the smaller map's topic titles also found in the other (0 when either has too few). */
export function topicShare(a: string[], b: string[]): number {
  const A = new Set(a.map(norm)), B = new Set(b.map(norm));
  const small = A.size <= B.size ? A : B, big = small === A ? B : A;
  if (small.size < DUPLICATE_MIN_TOPICS) return 0;
  let same = 0;
  for (const t of small) if (big.has(t)) same++;
  return same / small.size;
}

export function duplicatePairs(maps: MapForCompare[]): DuplicatePair[] {
  const out: DuplicatePair[] = [];
  for (let i = 0; i < maps.length; i++) for (let j = i + 1; j < maps.length; j++) {
    const a = maps[i]!, b = maps[j]!;
    const share = topicShare(a.topics, b.topics);
    const sameName = baseMapName(a.name) === baseMapName(b.name);
    if (!sameName && share <= DUPLICATE_TOPIC_SHARE) continue;
    out.push({ a: a.id, b: b.id, reason: sameName ? "same_name" : "same_topics", share: Math.round(share * 100) / 100, older: a.createdAt <= b.createdAt ? a.id : b.id });
  }
  return out;
}
