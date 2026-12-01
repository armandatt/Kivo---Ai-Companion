// ─── Possible duplicate maps, for one learner (2 Dec) ────────────────────────
// Read-only: nova/product/map-identity.ts duplicateGroups (the same rules as
// the production dry run), with "built via <assistant>" filled in from Kivo
// Connect's audit. Used by find_duplicate_maps; it never deletes anything.

import { duplicateGroups, type DuplicateGroup } from "../nova/product/map-identity";
import { identifyMaps, learnerZone } from "./map-deletion";

export async function findDuplicateMaps(profileId: string, opts: { userId?: string | null } = {}): Promise<DuplicateGroup[]> {
  const zone = await learnerZone(profileId);
  const groups = await duplicateGroups(profileId, zone);
  if (!opts.userId || groups.length === 0) return groups;
  const all = groups.flatMap(g => [g.original, ...g.copies]);
  const ids = await identifyMaps(profileId, all.map(m => m.subjectId), { userId: opts.userId, timeZone: zone });
  for (const m of all) m.identity = ids.get(m.subjectId) ?? m.identity;
  return groups;
}
