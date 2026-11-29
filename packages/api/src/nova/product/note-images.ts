// ─── Images in a note ─────────────────────────────────────────────────────────
// A page or a region the learner captured from a PDF in the reader and put in
// one of their notes. The only reader and writer of NovaNoteImage. The note's
// text holds ![caption](kivo-image:<id>); the bytes are here, given only to
// their owner. An image belongs to the note it was made for and goes with it.
// Checked by its bytes (PNG, JPEG or WebP, and its size read from them); the
// type the browser declares is not trusted. Nothing here is evidence of study.

import { prisma } from "@repo/db/client";
import { ownsNote } from "./notes";
import { isClientKey } from "./pdf-highlights";
import { imageInfo, type ImageType } from "./image-info";
export { imageInfo };

export const NOTE_IMAGE_BYTES_MAX = 2_500_000;
export const NOTE_IMAGE_SIDE_MAX = 8_000;
export const NOTE_IMAGE_REQUESTS_PER_MINUTE = 20;
// Base64 is a third larger, plus the few fields beside it.
export const NOTE_IMAGE_BODY_MAX = Math.ceil(NOTE_IMAGE_BYTES_MAX * 4 / 3) + 8_000;
export const NOTE_IMAGE_SCHEME = "kivo-image:";

export interface NoteImageInput { noteId: string; data: string; clientKey: string; sourceUrl?: string | null; sourceTitle?: string | null; page?: number | null }
export type NoteImageResult =
  | { ok: true; image: { id: string; ref: string; width: number; height: number } }
  | { ok: false; error: "invalid" | "unsupported" | "too_large" | "not_found"; message: string };

const short = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function saveNoteImage(profileId: string, raw: unknown): Promise<NoteImageResult> {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
  if (!r || typeof r.noteId !== "string" || r.noteId.length > 40 || typeof r.data !== "string") return { ok: false, error: "invalid", message: "That image couldn't be read." };
  const clientKey = isClientKey(r.clientKey) ? r.clientKey : null;
  if (!clientKey) return { ok: false, error: "invalid", message: "That image can't be saved." };
  const page = typeof r.page === "number" && Number.isInteger(r.page) && r.page > 0 && r.page <= 10_000 ? r.page : null;
  const saved = await saveNoteImageBytes(profileId, { noteId: r.noteId, bytes: Buffer.from(r.data, "base64"), clientKey, sourceUrl: short(r.sourceUrl, 2_000), sourceTitle: short(r.sourceTitle, 300), page });
  return saved.ok ? { ok: true, image: { id: saved.image.id, ref: saved.image.ref, width: saved.image.width, height: saved.image.height } } : saved;
}

// The bytes checked (an image, of a type and size a note takes), or why not.
// Pure: nothing is read or written.
export function checkImageBytes(bytes: Buffer): { ok: true; type: ImageType; width: number; height: number } | { ok: false; error: "invalid" | "unsupported" | "too_large"; message: string } {
  if (bytes.length === 0) return { ok: false, error: "invalid", message: "That image is empty." };
  if (bytes.length > NOTE_IMAGE_BYTES_MAX) return { ok: false, error: "too_large", message: "That image is too large. Capture a smaller region." };
  const info = imageInfo(bytes);
  if (!info) return { ok: false, error: "unsupported", message: "Only PNG, JPEG or WebP images can go in a note." };
  if (info.width < 1 || info.height < 1 || info.width > NOTE_IMAGE_SIDE_MAX || info.height > NOTE_IMAGE_SIDE_MAX) return { ok: false, error: "unsupported", message: "That image's size can't be read." };
  return { ok: true, ...info };
}

export type SavedImage = { id: string; ref: string; width: number; height: number; mimeType: string };

// An image from bytes onto one of the learner's notes. Once per clientKey: the
// same key again (a retry) gives the image already stored, and `created` says
// whether this call made it. Used by the web route above and Kivo Connect.
export async function saveNoteImageBytes(
  profileId: string,
  input: { noteId: string; bytes: Buffer; clientKey: string; sourceUrl?: string | null; sourceTitle?: string | null; page?: number | null },
): Promise<({ ok: true; image: SavedImage; created: boolean }) | { ok: false; error: "invalid" | "unsupported" | "too_large" | "not_found"; message: string }> {
  const { noteId, bytes, clientKey } = input;
  if (!isClientKey(clientKey)) return { ok: false, error: "invalid", message: "That image can't be saved." };
  const info = checkImageBytes(bytes);
  if (!info.ok) return info;
  if (!(await ownsNote(profileId, noteId))) return { ok: false, error: "not_found", message: "That note doesn't exist any more." };

  const select = { id: true, width: true, height: true, mimeType: true } as const;
  const shown = (x: { id: string; width: number; height: number; mimeType: string }, created: boolean) => ({ ok: true as const, created, image: { ...x, ref: `${NOTE_IMAGE_SCHEME}${x.id}` } });
  const existing = await prisma.novaNoteImage.findUnique({ where: { profileId_clientKey: { profileId, clientKey } }, select });
  if (existing) return shown(existing, false);
  try {
    const made = await prisma.novaNoteImage.create({
      data: { profileId, noteId, mimeType: info.type, bytes: new Uint8Array(bytes), width: info.width, height: info.height, clientKey,
        sourceUrl: input.sourceUrl ?? null, sourceTitle: input.sourceTitle ?? null, page: input.page ?? null },
      select,
    });
    return shown(made, true);
  } catch (err) {
    const again = await prisma.novaNoteImage.findUnique({ where: { profileId_clientKey: { profileId, clientKey } }, select });
    if (again) return shown(again, false);
    throw err;
  }
}

// Images this learner's call just made, taken back when the note they were
// for could not be changed (so nothing unreferenced is left behind).
export async function discardNoteImages(profileId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await prisma.novaNoteImage.deleteMany({ where: { profileId, id: { in: ids } } });
}

export interface NoteImageMeta { id: string; noteId: string; mimeType: string; width: number; height: number; sourceUrl: string | null; sourceTitle: string | null; page: number | null }

// What is known about the learner's images, without their bytes. Another
// learner's id is simply absent.
export async function noteImageMeta(profileId: string, ids: string[]): Promise<Map<string, NoteImageMeta>> {
  const wanted = readImageIds(ids, 500);
  if (!wanted.length) return new Map();
  const rows = await prisma.novaNoteImage.findMany({ where: { id: { in: wanted }, profileId }, select: { id: true, noteId: true, mimeType: true, width: true, height: true, sourceUrl: true, sourceTitle: true, page: true } });
  return new Map(rows.map(r => [r.id, r]));
}

// The bytes of several of the learner's images in one read, in the order
// asked, up to `maxTotal` bytes together. An id that is not the learner's or
// is gone is `missing`; one over the budget is `deferred` (ask again for it).
export async function noteImagesByIds(profileId: string, ids: string[], maxTotal: number): Promise<{ images: Array<{ id: string; mimeType: string; data: string; bytes: number }>; missing: string[]; deferred: string[] }> {
  const wanted = readImageIds(ids, 50);
  if (!wanted.length) return { images: [], missing: [], deferred: [] };
  const rows = await prisma.novaNoteImage.findMany({ where: { id: { in: wanted }, profileId }, select: { id: true, mimeType: true, bytes: true } });
  const byId = new Map(rows.map(r => [r.id, r]));
  const images: Array<{ id: string; mimeType: string; data: string; bytes: number }> = [], missing: string[] = [], deferred: string[] = [];
  let total = 0;
  for (const id of wanted) {
    const r = byId.get(id);
    if (!r) { missing.push(id); continue; }
    const b = Buffer.from(r.bytes);
    if (deferred.length || (images.length && total + b.length > maxTotal)) { deferred.push(id); continue; }
    total += b.length;
    images.push({ id, mimeType: r.mimeType, data: b.toString("base64"), bytes: b.length });
  }
  return { images, missing, deferred };
}

// The images a note's text shows, in order, each with its caption: the text
// holds ![caption](kivo-image:<id>). An id shown twice counts once. Pure.
export function imagesInText(text: string): Array<{ id: string; caption: string }> {
  const out: Array<{ id: string; caption: string }> = [];
  const marker = `](${NOTE_IMAGE_SCHEME}`;
  for (let at = text.indexOf(marker); at !== -1; at = text.indexOf(marker, at + 1)) {
    let end = at + marker.length;
    while (end < text.length && isIdChar(text[end]!)) end++;
    const id = text.slice(at + marker.length, end);
    if (!isRowId(id) || out.some(o => o.id === id)) continue;
    const open = text.lastIndexOf("![", at);
    const caption = open !== -1 && !text.slice(open + 2, at).includes("\n") ? text.slice(open + 2, at) : "";
    out.push({ id, caption: caption.trim() });
  }
  return out;
}

// The bytes, only for their owner. Anyone else gets nothing (the route says 404).
export async function readNoteImage(profileId: string, id: string): Promise<{ mimeType: string; bytes: Buffer } | null> {
  // A row id: letters and digits only (cuid).
  if (typeof id !== "string" || id.length < 8 || id.length > 40 || [...id].some(c => !((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9")))) return null;
  const row = await prisma.novaNoteImage.findFirst({ where: { id, profileId }, select: { mimeType: true, bytes: true } });
  return row ? { mimeType: row.mimeType, bytes: Buffer.from(row.bytes) } : null;
}

// ── Images given to Nova ──────────────────────────────────────────────────────
// A screenshot the learner attaches in the tutor or the editor is stored here
// first, on the note being worked on, like any image in a note; the request
// then names it by id. So the bytes are never kept in a conversation or a
// note's text, a follow-up message can name the same image again, a reload
// keeps it, and a retry sends the same thing. Only an image of this learner
// and of this note is ever read for the model.

export const MODEL_IMAGES_MAX = 4;
// Together, as sent to the model (the provider's own limits are larger).
export const MODEL_IMAGE_BYTES_MAX = 8_000_000;

const isIdChar = (c: string) => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9");
const isRowId = (id: unknown): id is string =>
  typeof id === "string" && id.length >= 8 && id.length <= 40 && [...id].every(isIdChar);

// Image ids from a request: valid ids only, each once, at most `max`.
export function readImageIds(v: unknown, max = MODEL_IMAGES_MAX): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter(isRowId))].slice(0, max);
}

// The ids of the images a text holds (![caption](kivo-image:<id>)), in order. Pure.
export function imageRefsIn(text: string): string[] {
  const out: string[] = [];
  for (let at = text.indexOf(NOTE_IMAGE_SCHEME); at !== -1; at = text.indexOf(NOTE_IMAGE_SCHEME, at + 1)) {
    let end = at + NOTE_IMAGE_SCHEME.length;
    while (end < text.length && isIdChar(text[end]!)) end++;
    const id = text.slice(at + NOTE_IMAGE_SCHEME.length, end);
    if (isRowId(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

export interface ModelImage { id: string; name: string; mimeType: string; data: string }

// The images, as attachments for the model, in the order asked. One that is
// not this learner's, not on this note, or gone is `missing`, never an error:
// the request goes on without it and says so.
export async function noteImagesForModel(profileId: string, noteId: string, ids: string[]): Promise<{ images: ModelImage[]; missing: string[] }> {
  const wanted = readImageIds(ids);
  if (!wanted.length) return { images: [], missing: [] };
  const rows = await prisma.novaNoteImage.findMany({ where: { id: { in: wanted }, profileId, noteId }, select: { id: true, mimeType: true, bytes: true } });
  const byId = new Map(rows.map(r => [r.id, r]));
  const images: ModelImage[] = [], missing: string[] = [];
  let total = 0;
  for (const id of wanted) {
    const r = byId.get(id);
    if (!r) { missing.push(id); continue; }
    const bytes = Buffer.from(r.bytes);
    if (total + bytes.length > MODEL_IMAGE_BYTES_MAX) { missing.push(id); continue; }
    total += bytes.length;
    images.push({ id, name: `image I${images.length + 1}`, mimeType: r.mimeType, data: bytes.toString("base64") });
  }
  return { images, missing };
}

// Bytes of a learner's note images, for usage accounting (storage allowance).
// Measured from the stored bytes, not from upload sizes.
export async function noteImageBytes(profileId: string): Promise<number> {
  const rows = await prisma.$queryRaw<{ bytes: bigint | null }[]>`
    SELECT COALESCE(SUM(octet_length(bytes)), 0)::bigint AS bytes FROM "NovaNoteImage" WHERE "profileId" = ${profileId}`;
  return Number(rows[0]?.bytes ?? 0);
}

// The same, for a web account: its own learner (web:<id>) and the Telegram
// chat its profile links, read only (the billing page's usage view).
export async function noteImageBytesForAccount(userId: string): Promise<number> {
  const rows = await prisma.$queryRaw<{ bytes: bigint | null }[]>`
    SELECT COALESCE(SUM(octet_length(i.bytes)), 0)::bigint AS bytes
    FROM "NovaNoteImage" i JOIN "NovaAcademicProfile" p ON p.id = i."profileId" JOIN "MessengerUser" m ON m.id = p."userId"
    WHERE m."platformChatId" = ${`web:${userId}`}
       OR m."platformChatId" = (SELECT "telegramChatId" FROM "UserProfile" WHERE "userId" = ${userId})`;
  return Number(rows[0]?.bytes ?? 0);
}

// The images on these notes of the learner's, with their bytes (an export of
// the notes), oldest first.
export async function imagesOfNotes(profileId: string, noteIds: string[]): Promise<Array<{ id: string; noteId: string; mimeType: string; width: number; height: number; bytes: Uint8Array; sourceUrl: string | null; sourceTitle: string | null; page: number | null }>> {
  if (noteIds.length === 0) return [];
  const rows = await prisma.novaNoteImage.findMany({
    where: { profileId, noteId: { in: noteIds } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, noteId: true, mimeType: true, width: true, height: true, bytes: true, sourceUrl: true, sourceTitle: true, page: true },
  });
  return rows.map(r => ({ ...r, bytes: new Uint8Array(r.bytes) }));
}

/** The sizes of the images on these notes (an export preview), without the bytes. */
export async function imageSizesOfNotes(profileId: string, noteIds: string[]): Promise<Array<{ id: string; noteId: string; bytes: number }>> {
  if (noteIds.length === 0) return [];
  const rows = await prisma.$queryRaw<Array<{ id: string; noteId: string; bytes: number }>>`
    SELECT id, "noteId", octet_length(bytes)::int AS bytes FROM "NovaNoteImage" WHERE "profileId" = ${profileId} AND "noteId" = ANY(${noteIds})`;
  return rows;
}

/** Images made by these keys (reading an import back), with their bytes' fingerprint. */
export async function imagesByKeys(profileId: string, clientKeys: string[]): Promise<Array<{ id: string; noteId: string; clientKey: string; bytes: Uint8Array }>> {
  if (clientKeys.length === 0) return [];
  const rows = await prisma.novaNoteImage.findMany({ where: { profileId, clientKey: { in: clientKeys } }, select: { id: true, noteId: true, clientKey: true, bytes: true } });
  return rows.map(r => ({ ...r, bytes: new Uint8Array(r.bytes) }));
}

// ── Recently deleted (29 Nov): a deleted note keeps its images ───────────────
type ImageTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
export interface ImageCopy { id: string; mimeType: string; data: string; width: number; height: number; sourceUrl: string | null; sourceTitle: string | null; page: number | null; clientKey: string; createdAt: string }
export async function imagesOfNoteIn(tx: ImageTx, profileId: string, noteId: string): Promise<ImageCopy[]> {
  const rows = await tx.novaNoteImage.findMany({ where: { noteId, profileId } });
  return rows.map(r => ({ id: r.id, mimeType: r.mimeType, data: Buffer.from(r.bytes).toString("base64"), width: r.width, height: r.height, sourceUrl: r.sourceUrl, sourceTitle: r.sourceTitle, page: r.page, clientKey: r.clientKey, createdAt: r.createdAt.toISOString() }));
}
export async function putImagesBackIn(tx: ImageTx, profileId: string, noteId: string, rows: ImageCopy[]): Promise<void> {
  for (const r of rows) {
    await tx.novaNoteImage.create({ data: { id: r.id, profileId, noteId, mimeType: r.mimeType, bytes: Buffer.from(r.data, "base64"), width: r.width, height: r.height, sourceUrl: r.sourceUrl, sourceTitle: r.sourceTitle, page: r.page, clientKey: r.clientKey, createdAt: new Date(r.createdAt) } });
  }
}
