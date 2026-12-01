// ─── Telling a learner's maps apart, and finding likely copies (2 Dec) ────────
// Read-only. What a learner needs to see which "Natural Language Processing"
// they are approving or deleting: a short id, when it was made or imported,
// where it came from (an imported file, Build with Nova, a template, or by
// hand: Kivo Connect adds "an assistant" from its own audit), its size, and
// the other subjects of theirs with the same name. And the groups of maps
// that look like copies (duplicate-maps.ts rules), with the one that looks
// like the original: the one with study, then more notes, then the oldest.
// Never writes; deletes nothing.

import { prisma } from "@repo/db/client";
import { workspaceScopes } from "./workspaces";
import { noteCountsBySubject } from "./notes";
import { duplicatePairs } from "./duplicate-maps";

export interface MapIdentity {
  subjectId: string; shortId: string; created: string; createdAt: string;
  source: { kind: "imported" | "nova" | "template" | "assistant" | "manual"; label: string };
  sameName: Array<{ subjectId: string; shortId: string; created: string; topics: number }>;
}

const baseName = (n: string) => n.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase().replace(/(?:\s+\((?:imported|restored|copy)(?:\s+\d+)?\)|\s+\(\d+\))+$/, "");
export const shortIdOf = (id: string) => id.slice(-6);
export const dayLabel = (d: Date, timeZone: string) => {
  try { return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", ...(d.getUTCFullYear() !== new Date().getUTCFullYear() ? { year: "numeric" as const } : {}), timeZone }).format(d); }
  catch { return d.toISOString().slice(0, 10); }
};

async function readAll(profileId: string) {
  const [subjects, topics, imports, workspaces, notes, sessions] = await Promise.all([
    prisma.novaSubject.findMany({ where: { profileId }, select: { id: true, name: true, parentId: true, createdAt: true } }),
    prisma.novaTopicMastery.findMany({ where: { subject: { profileId } }, select: { subjectId: true, name: true, reviewCount: true } }),
    prisma.novaImportJob.findMany({ where: { profileId, packageType: "map", status: "complete" }, select: { rootSubjectId: true, progress: true, title: true, fileName: true, completedAt: true, mode: true } }),
    workspaceScopes(profileId),
    noteCountsBySubject(profileId),
    prisma.novaStudySession.groupBy({ by: ["subjectId"], where: { profileId }, _count: { _all: true } }),
  ]);
  const sessionCount = new Map(sessions.map(s => [s.subjectId, s._count._all]));
  const tree = (root: string) => { const ids = [root]; for (let i = 0; i < ids.length; i++) for (const s of subjects) if (s.parentId === ids[i] && !ids.includes(s.id)) ids.push(s.id); return ids; };
  return { subjects, topics, imports, workspaces, notes, sessionCount, tree };
}

export async function identifyMaps(profileId: string, subjectIds: string[], timeZone = "UTC", read?: Awaited<ReturnType<typeof readAll>>): Promise<Map<string, MapIdentity>> {
  const out = new Map<string, MapIdentity>();
  if (subjectIds.length === 0) return out;
  const { subjects, topics, imports, workspaces, tree } = read ?? await readAll(profileId);
  const treeTopics = (root: string) => { const ids = new Set(tree(root)); return topics.filter(t => ids.has(t.subjectId)).length; };
  for (const id of subjectIds) {
    const s = subjects.find(x => x.id === id);
    if (!s) continue;
    const job = imports.find(j => j.rootSubjectId === id || ((j.progress as { rootSubjectIds?: string[] } | null)?.rootSubjectIds ?? []).includes(id));
    const ws = workspaces.find(w => w.subjectIds.includes(id));
    let source: MapIdentity["source"] = { kind: "manual", label: `made ${dayLabel(s.createdAt, timeZone)}` };
    if (job) source = { kind: "imported", label: `imported ${dayLabel(job.completedAt ?? s.createdAt, timeZone)} from ${job.fileName ? `“${job.fileName}”` : `the map “${job.title}”`}${job.mode === "copy" ? " (a separate copy)" : ""}` };
    else if (ws) source = ws.templateId ? { kind: "template", label: `from a template, ${dayLabel(s.createdAt, timeZone)}` } : { kind: "nova", label: `built with Nova ${dayLabel(s.createdAt, timeZone)}` };
    const sameName = subjects.filter(x => x.id !== id && baseName(x.name) === baseName(s.name))
      .map(x => ({ subjectId: x.id, shortId: shortIdOf(x.id), created: dayLabel(x.createdAt, timeZone), topics: treeTopics(x.id) }));
    out.set(id, { subjectId: id, shortId: shortIdOf(id), created: dayLabel(s.createdAt, timeZone), createdAt: s.createdAt.toISOString(), source, sameName });
  }
  return out;
}

export interface DuplicateMap { subjectId: string; name: string; topics: number; studiedTopics: number; notes: number; sessions: number; identity: MapIdentity | null }
export interface DuplicateGroup { reason: "same_name" | "same_topics"; overlap: number; original: DuplicateMap; copies: DuplicateMap[] }

export async function duplicateGroups(profileId: string, timeZone = "UTC"): Promise<DuplicateGroup[]> {
  const read = await readAll(profileId);
  const { subjects, topics, notes, sessionCount, tree } = read;
  const maps = subjects.filter(s => !s.parentId).map(root => {
    const ids = tree(root.id);
    const ts = topics.filter(t => ids.includes(t.subjectId));
    return {
      id: root.id, name: root.name, createdAt: root.createdAt.toISOString(), topics: ts.map(t => t.name),
      studied: ts.filter(t => t.reviewCount > 0).length, notes: ids.reduce((n, id) => n + (notes.get(id) ?? 0), 0), sessions: ids.reduce((n, id) => n + (sessionCount.get(id) ?? 0), 0),
    };
  });
  const pairs = duplicatePairs(maps);
  if (pairs.length === 0) return [];
  const parent = new Map<string, string>();
  const find = (x: string): string => { const p = parent.get(x) ?? x; if (p === x) return x; const r = find(p); parent.set(x, r); return r; };
  for (const p of pairs) { const a = find(p.a), b = find(p.b); if (a !== b) parent.set(a, b); }
  const members = new Map<string, string[]>();
  for (const id of new Set(pairs.flatMap(p => [p.a, p.b]))) { const r = find(id); members.set(r, [...(members.get(r) ?? []), id]); }
  const ids = await identifyMaps(profileId, [...new Set(pairs.flatMap(p => [p.a, p.b]))], timeZone, read);
  const out: DuplicateGroup[] = [];
  for (const list of members.values()) {
    const ms = list.map(id => maps.find(m => m.id === id)!);
    const studied = (m: typeof ms[number]) => (m.sessions + m.studied > 0 ? 1 : 0);
    const ranked = [...ms].sort((a, b) => studied(b) - studied(a) || b.notes - a.notes || a.createdAt.localeCompare(b.createdAt));
    const view = (m: typeof ms[number]): DuplicateMap => ({ subjectId: m.id, name: m.name, topics: m.topics.length, studiedTopics: m.studied, notes: m.notes, sessions: m.sessions, identity: ids.get(m.id) ?? null });
    const inGroup = pairs.filter(p => list.includes(p.a) && list.includes(p.b));
    out.push({ reason: inGroup.some(p => p.reason === "same_name") ? "same_name" : "same_topics", overlap: Math.max(...inGroup.map(p => p.share)), original: view(ranked[0]!), copies: ranked.slice(1).map(view) });
  }
  return out;
}
