// Lists likely duplicate maps per account (1 Dec). A DRY RUN: it reads and
// prints, and writes nothing, ever. The rules are packages/api/src/nova/product/
// duplicate-maps.ts (same name once "(imported)" etc. are set aside, or more
// than 80% of the smaller map's topic titles in the other). Runs against
// DATABASE_URL. Accounts are shown by a short hash of the profile id only.
//
//   npx tsx --tsconfig tsconfig.json scripts/findDuplicateMaps.ts            totals and pairs
//   npx tsx --tsconfig tsconfig.json scripts/findDuplicateMaps.ts --totals   totals only

import { createHash } from "node:crypto";
import { prisma } from "@repo/db/client";
import { duplicatePairs, type MapForCompare } from "../packages/api/src/nova/product/duplicate-maps";

const short = (id: string) => createHash("sha256").update(id).digest("hex").slice(0, 10);

async function main() {
  const totalsOnly = process.argv.includes("--totals");
  const subjects = await prisma.novaSubject.findMany({ select: { id: true, profileId: true, name: true, parentId: true, createdAt: true } });
  const topics = await prisma.novaTopicMastery.findMany({ select: { subjectId: true, name: true, reviewCount: true } });
  const sessions = await prisma.novaStudySession.groupBy({ by: ["subjectId"], _count: { _all: true } });
  const sessionsOf = new Map(sessions.map(s => [s.subjectId, s._count._all]));
  const topicsOf = new Map<string, Array<{ name: string; studied: boolean }>>();
  for (const t of topics) { const l = topicsOf.get(t.subjectId) ?? []; l.push({ name: t.name, studied: t.reviewCount > 0 }); topicsOf.set(t.subjectId, l); }
  const byProfile = new Map<string, typeof subjects>();
  for (const s of subjects) { const l = byProfile.get(s.profileId) ?? []; l.push(s); byProfile.set(s.profileId, l); }

  let accounts = 0, accountsWith = 0, pairs = 0, sameName = 0, sameTopics = 0, olderUnstudied = 0;
  const lines: string[] = [];
  for (const [profileId, list] of byProfile) {
    accounts++;
    const tree = (root: string) => { const ids = [root]; for (let i = 0; i < ids.length; i++) for (const s of list) if (s.parentId === ids[i] && !ids.includes(s.id)) ids.push(s.id); return ids; };
    const maps: Array<MapForCompare & { studied: number; sessions: number; subjects: number }> = list.filter(s => !s.parentId).map(root => {
      const ids = tree(root.id);
      const ts = ids.flatMap(id => topicsOf.get(id) ?? []);
      return { id: root.id, name: root.name, createdAt: root.createdAt.toISOString(), topics: ts.map(t => t.name), studied: ts.filter(t => t.studied).length, sessions: ids.reduce((n, id) => n + (sessionsOf.get(id) ?? 0), 0), subjects: ids.length };
    });
    const found = duplicatePairs(maps);
    if (!found.length) continue;
    accountsWith++;
    for (const p of found) {
      pairs++; if (p.reason === "same_name") sameName++; else sameTopics++;
      const a = maps.find(m => m.id === p.a)!, b = maps.find(m => m.id === p.b)!;
      const older = p.older === a.id ? a : b;
      if (older.studied === 0 && older.sessions === 0) olderUnstudied++;
      const say = (m: typeof a) => `"${m.name}" (${m.subjects} subj, ${m.topics.length} topics, ${m.studied} studied, ${m.sessions} sessions, ${m.createdAt.slice(0, 10)})`;
      lines.push(`account ${short(profileId)}  ${p.reason}  overlap ${Math.round(p.share * 100)}%  ${say(a)}  ~  ${say(b)}  older: "${older.name}"`);
    }
  }
  if (!totalsOnly) for (const l of lines) console.log(l);
  console.log(JSON.stringify({ mode: "dry_run", accounts, accountsWithDuplicates: accountsWith, pairs, sameName, sameTopics, olderCopyHasNoStudy: olderUnstudied }));
}

main().catch(err => { console.error(err); process.exitCode = 1; }).finally(() => prisma.$disconnect());
