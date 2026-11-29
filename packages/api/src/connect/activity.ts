// ─── Kivo Connect: what an assistant changed without asking (29 Nov) ─────────
// One row per note edit, note delete or restructure an assistant applied with
// no approval (trust.ts), with how to undo it. No note text. Only this file
// reads or writes NovaConnectActivity.

import { prisma } from "@repo/db/client";
import { trustKindOf } from "./trust";
import type { ChangeReport, Undo } from "./changes";

export interface ActivityView { id: string; client: string; action: string; op: string; title: string; noteId: string | null; createdAt: string; undoable: boolean; undoneAt: string | null }

export async function recordActivity(ctx: { userId: string; grantId: string | null; clientName: string }, report: ChangeReport): Promise<void> {
  const rows = report.items.filter(i => (i.status === "updated" || i.status === "deleted") && trustKindOf(i.op) && i.resource);
  if (!rows.length) return;
  await prisma.novaConnectActivity.createMany({ data: rows.map(i => ({
    userId: ctx.userId, grantId: ctx.grantId, client: ctx.clientName.slice(0, 80), action: trustKindOf(i.op)!, op: i.op,
    title: i.resource!.title.slice(0, 200), noteId: i.resource!.type === "note" ? i.resource!.id : null,
    undo: (i.undo ?? undefined) as object | undefined,
  })) });
}

export async function listActivity(userId: string, take = 30): Promise<ActivityView[]> {
  const rows = await prisma.novaConnectActivity.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take });
  return rows.map(r => ({ id: r.id, client: r.client, action: r.action, op: r.op, title: r.title, noteId: r.noteId, createdAt: r.createdAt.toISOString(), undoable: !!r.undo && !r.undoneAt, undoneAt: r.undoneAt?.toISOString() ?? null }));
}

// Claimed once (a double click undoes once); the caller applies the undo and
// gives the claim back if it failed.
export async function claimUndo(userId: string, id: string, now = new Date()): Promise<{ undo: Undo; title: string } | null> {
  const row = await prisma.novaConnectActivity.findFirst({ where: { id, userId, undoneAt: null }, select: { undo: true, title: true } });
  if (!row?.undo) return null;
  const c = await prisma.novaConnectActivity.updateMany({ where: { id, userId, undoneAt: null }, data: { undoneAt: now } });
  return c.count === 1 ? { undo: row.undo as unknown as Undo, title: row.title } : null;
}
export async function releaseUndo(userId: string, id: string): Promise<void> {
  await prisma.novaConnectActivity.updateMany({ where: { id, userId }, data: { undoneAt: null } });
}

// Undo one change, through the same guarded writes an assistant's change used:
// a note's text back from its version, a deleted note back from Recently
// deleted, a title or filing back. The note must not have changed since in a
// way that makes this unsafe: each write is guarded on the note as read now.
export async function undoActivity(userId: string, profileId: string, id: string): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const claimed = await claimUndo(userId, id);
  if (!claimed) return { ok: false, message: "That was undone already, or can't be undone." };
  const { applyChanges } = await import("./changes");
  const { restoreKnowledge } = await import("../nova/product/workspaces");
  const u = claimed.undo;
  try {
    if (u.kind === "trash") {
      const r = await restoreKnowledge(profileId, u.trashId);
      if (!r.ok) { await releaseUndo(userId, id); return { ok: false, message: r.message }; }
      return { ok: true, message: `Restored “${r.title}”.` };
    }
    const change = u.kind === "version" ? { op: "restore_note_version" as const, noteId: u.noteId, versionId: u.versionId }
      : u.kind === "rename_note" ? { op: "rename_note" as const, noteId: u.noteId, title: u.title }
      : { op: "file_note" as const, noteId: u.noteId, subjectId: u.subjectId, topicName: u.topicName };
    const report = await applyChanges(profileId, [change]);
    const item = report.items[0];
    if (!item || item.status === "failed") { await releaseUndo(userId, id); return { ok: false, message: item?.message ?? "That couldn't be undone." }; }
    return { ok: true, message: u.kind === "version" ? `Put back the earlier text of “${claimed.title}”.` : u.kind === "rename_note" ? `Renamed back to “${u.title}”.` : `Filed “${claimed.title}” back where it was.` };
  } catch {
    await releaseUndo(userId, id);
    return { ok: false, message: "That couldn't be undone. Nothing changed; try again." };
  }
}
