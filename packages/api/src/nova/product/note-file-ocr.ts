// ─── Nova reads a scan or a photo (Dec 2026) ─────────────────────────────────
// A file with no text to read (a scanned PDF, a photo of the board) is read
// by the model once, when the learner asks, and the text is kept with the
// file (note-attachments.ts). One flat Nova credit a file, said before it is
// asked (the page shows it). The same transcription as importing a file into
// a note (note-import.ts): it transcribes, it never summarises.
//
// What it can read in one go: up to 3 MB and 20 pages; a longer scan is
// split by the learner. HEIC photos are not read by the model: the page
// turns them into JPEG first where the browser can.

import { generateOpenAIText } from "../../services/openai.service";
import { attachmentText, readNoteAttachment, setAttachmentText } from "./note-attachments";
import { transcribeForNote, IMPORT_PAGES_MAX } from "./note-import";

export const OCR_BYTES_MAX = 3 * 1024 * 1024;
export type OcrResult =
  | { ok: true; textChars: number; complete: boolean; illegible: number }
  | { ok: false; error: "not_found" | "not_needed" | "unsupported" | "too_large" | "unreadable" | "unavailable"; message: string };

export async function readFileWithNova(profileId: string, fileId: string, generate: typeof generateOpenAIText = generateOpenAIText): Promise<OcrResult> {
  const info = await attachmentText(profileId, fileId);
  if (!info) return { ok: false, error: "not_found", message: "That file isn't here." };
  if (info.textStatus === "extracted") return { ok: false, error: "not_needed", message: "Kio already has this file's text." };
  if (info.mimeType === "image/heic") return { ok: false, error: "unsupported", message: "Nova can't read HEIC photos. Save it as a JPEG (or add it from Safari, which converts it) and add that." };
  if (info.byteSize > OCR_BYTES_MAX) return { ok: false, error: "too_large", message: `Nova reads up to ${OCR_BYTES_MAX / 1024 / 1024} MB at a time. Split the file, or export fewer pages.` };
  if (info.pages !== null && info.pages > IMPORT_PAGES_MAX) return { ok: false, error: "too_large", message: `This file has ${info.pages} pages; Nova reads up to ${IMPORT_PAGES_MAX} at a time. Split it, or export fewer pages.` };
  const file = await readNoteAttachment(profileId, fileId);
  if (!file) return { ok: false, error: "not_found", message: "That file isn't here." };
  const r = await transcribeForNote({ file: { name: file.fileName, data: file.bytes.toString("base64") } }, generate);
  if (!r.ok) return { ok: false, error: r.error === "unreadable" ? "unreadable" : r.error === "too_large" || r.error === "too_many_pages" ? "too_large" : r.error === "unsupported" ? "unsupported" : "unavailable", message: r.message };
  await setAttachmentText(profileId, fileId, r.text);
  return { ok: true, textChars: r.text.length, complete: r.complete, illegible: r.illegible };
}
