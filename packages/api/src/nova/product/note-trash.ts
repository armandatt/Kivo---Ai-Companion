// ─── A note to Recently deleted, and back (29 Nov) ───────────────────────────
// An assistant's delete_note (Kivo Connect) no longer deletes for good: the
// note, its versions, images and files are copied into Recently deleted
// (knowledge-trash.ts, kept TRASH_KEEP_DAYS) in the same transaction as the
// note is deleted, and put back with the same ids on restore. Each table is
// read and written by its own module.

import { prisma } from "@repo/db/client";
import { trashIn, type TrashSnapshot } from "./knowledge-trash";
import { putNoteBackIn, takeNoteIn, type NoteRowCopy } from "./notes";
import { putVersionsBackIn, versionsOfNoteIn, type VersionCopy } from "./note-versions";
import { imagesOfNoteIn, putImagesBackIn, type ImageCopy } from "./note-images";
import { attachmentsOfNoteIn, putAttachmentsBackIn, type AttachmentCopy } from "./note-attachments";

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
export interface NoteCopy { row: NoteRowCopy; versions: VersionCopy[]; images: ImageCopy[]; files: AttachmentCopy[] }

// The trash id, or null when the note is not the learner's (or already gone).
export async function deleteNoteToTrash(profileId: string, noteId: string, now = new Date()): Promise<{ trashId: string; title: string } | null> {
  return prisma.$transaction(async tx => {
    // Read before the delete: versions, images and files go with the note.
    const [versions, images, files] = await Promise.all([versionsOfNoteIn(tx, profileId, noteId), imagesOfNoteIn(tx, profileId, noteId), attachmentsOfNoteIn(tx, profileId, noteId)]);
    const row = await takeNoteIn(tx, profileId, noteId);
    if (!row) return null;
    const note: NoteCopy = { row, versions, images, files };
    const snapshot: TrashSnapshot = { subjects: [], topics: [], dates: [], unfiledDates: [], notes: [], tasks: [], resources: [], workspaces: [], note: note as unknown as Record<string, unknown> };
    const trashId = await trashIn(tx, profileId, { kind: "note", title: row.title, snapshot }, now);
    return { trashId, title: row.title };
  }, { timeout: 30_000, maxWait: 10_000 });
}

// Several notes, inside the caller's transaction (a whole map deleted with
// its notes, 1 Dec): each copied whole (versions, images, files) and deleted.
export async function takeNotesIn(tx: Tx, profileId: string, noteIds: string[]): Promise<NoteCopy[]> {
  const out: NoteCopy[] = [];
  for (const noteId of [...new Set(noteIds)]) {
    const [versions, images, files] = await Promise.all([versionsOfNoteIn(tx, profileId, noteId), imagesOfNoteIn(tx, profileId, noteId), attachmentsOfNoteIn(tx, profileId, noteId)]);
    const row = await takeNoteIn(tx, profileId, noteId);
    if (row) out.push({ row, versions, images, files });
  }
  return out;
}

// Inside restoreKnowledge's transaction (after claimIn). A note with that id
// back already (restored twice) is left as it is.
export async function putNoteCopyBackIn(tx: Tx, profileId: string, raw: Record<string, unknown>): Promise<{ title: string }> {
  const c = raw as unknown as NoteCopy;
  if (await putNoteBackIn(tx, profileId, c.row)) {
    await putVersionsBackIn(tx, profileId, c.row.id, c.versions ?? []);
    await putImagesBackIn(tx, profileId, c.row.id, c.images ?? []);
    await putAttachmentsBackIn(tx, profileId, c.row.id, c.files ?? []);
  }
  return { title: c.row.title };
}
