// Memory strength for a learner's topics (MASTERY_V2, 29 Nov): the engine
// (engines/memory-strength.ts) over each topic's counted sessions. Read-only.
// MASTERY_V2=off turns it off everywhere at once (read at call time).

import { memoryStrength, type MemoryStrength } from "../engines/memory-strength";
import { normalizeTopicName } from "../engines/topic-mastery-engine";
import { memoryHistory } from "./focus-history";

export const memoryEnabled = () => (process.env.MASTERY_V2 ?? "on").toLowerCase() !== "off";
export const memoryKey = (subjectId: string, name: string) => `${subjectId}\n${normalizeTopicName(name).toLowerCase()}`;

export async function loadMemory(profileId: string, now = new Date()): Promise<{ of: (subjectId: string, name: string) => MemoryStrength } | null> {
  if (!memoryEnabled()) return null;
  const by = new Map<string, Array<{ at: Date; minutes: number; outcome: string | null; timed: boolean }>>();
  for (const r of await memoryHistory(profileId)) {
    const k = memoryKey(r.subjectId, r.topicName);
    const list = by.get(k) ?? [];
    list.push({ at: r.at, minutes: r.minutes, outcome: r.outcome, timed: true });
    by.set(k, list);
  }
  const cache = new Map<string, MemoryStrength>();
  return { of: (subjectId, name) => {
    const k = memoryKey(subjectId, name);
    if (!cache.has(k)) cache.set(k, memoryStrength(by.get(k) ?? [], now));
    return cache.get(k)!;
  } };
}
