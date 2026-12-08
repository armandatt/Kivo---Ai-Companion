// ─── Kio Connect: files an assistant puts in a note (Dec 2026) ───────────────
// A PDF, Word or PowerPoint file, a HEIC photo, or text / Markdown / CSV,
// kept with a note byte for byte (nova/product/note-attachments.ts) and
// named in its text as [name](kivo-file:<id>). Its text is read once
// (note-file-text.ts) so Nova and search can use it. Given as:
//   data   base64 bytes
//   url    a public https:// address (fetched through safeGet: public
//          addresses only, size-capped)
//   files  ChatGPT's attached files (openai/fileParams), fetched at once
// Checked by its bytes before anything is stored: executables, scripts and
// unknown types are refused; up to 10 MB a file, 3 a call; counted on the
// learner's storage allowance; private to the account.

import { createHash } from "node:crypto";
import { z } from "zod";
import { checkFileBytes, cleanFileName, FILE_TYPES_SAID, NOTE_FILE_BYTES_MAX, type FileInfo } from "../nova/product/note-files";
import { FetchRefused, safeGet, type Get } from "../nova/product/paper-fetch";
import { ChatGptFileSchema, type ChatGptFile } from "./images";

export const DOCUMENTS_PER_WRITE = 3;
const FETCH_TIMEOUT_MS = 20_000;

export const DocumentInputSchema = z.object({
  data: z.string().max(Math.ceil(NOTE_FILE_BYTES_MAX * 4 / 3) + 200).optional().describe("The file's bytes, base64 (a data:…;base64, prefix is fine)."),
  url: z.string().max(2_000).optional().describe("Or a public https:// address of the file. Kio fetches it once."),
  fileName: z.string().max(200).describe("The file's name, with its extension (e.g. \"Lecture 3.pdf\", \"notes.md\")."),
});
export type DocumentInput = z.infer<typeof DocumentInputSchema>;

export const documentsArg = z.array(DocumentInputSchema).max(DOCUMENTS_PER_WRITE).optional()
  .describe(`Files to keep with the note: each { data (base64) | url (public https), fileName }. ${FILE_TYPES_SAID}; up to ${NOTE_FILE_BYTES_MAX / 1_000_000} MB each, ${DOCUMENTS_PER_WRITE} a call.`);
export const documentFilesArg = z.array(ChatGptFileSchema).max(DOCUMENTS_PER_WRITE).optional()
  .describe("ChatGPT only: files the learner attached in this chat (PDF, Word, PowerPoint, text). They go after `documents`.");

export interface ReadyDocument { bytes: Uint8Array; fileName: string; info: FileInfo; hash: string }
export type ReadyDocuments = { ok: true; documents: ReadyDocument[] } | { ok: false; index: number; message: string };

const base64Of = (data: string) => { const comma = data.startsWith("data:") ? data.indexOf(",") : -1; return comma === -1 ? data : data.slice(comma + 1); };

export async function readyDocuments(documents: DocumentInput[] = [], files: ChatGptFile[] = [], get: Get = safeGet): Promise<ReadyDocuments> {
  const all = [
    ...documents.map(d => ({ data: d.data, url: d.url, fileName: d.fileName })),
    ...files.map(f => ({ data: undefined as string | undefined, url: f.download_url, fileName: f.file_name ?? "file" })),
  ];
  if (all.length > DOCUMENTS_PER_WRITE) return { ok: false, index: DOCUMENTS_PER_WRITE, message: `At most ${DOCUMENTS_PER_WRITE} files at a time.` };
  const ready: ReadyDocument[] = [];
  for (const [index, d] of all.entries()) {
    if (!d.data === !d.url) return { ok: false, index, message: `File ${index + 1}: give either data (base64) or url, not both or neither.` };
    let bytes: Uint8Array;
    if (d.data) bytes = new Uint8Array(Buffer.from(base64Of(d.data), "base64"));
    else {
      try {
        const r = await get(d.url!, { accept: "*/*", maxBytes: NOTE_FILE_BYTES_MAX, timeoutMs: FETCH_TIMEOUT_MS });
        if (r.status !== 200) return { ok: false, index, message: `File ${index + 1}: the address answered ${r.status}.` };
        bytes = new Uint8Array(r.body);
      } catch (err) {
        return { ok: false, index, message: `File ${index + 1}: ${err instanceof FetchRefused ? (err.reason === "too_large" ? `larger than ${NOTE_FILE_BYTES_MAX / 1_000_000} MB` : err.message) : "it couldn't be fetched"}.` };
      }
    }
    const fileName = cleanFileName(d.fileName, "file");
    const checked = checkFileBytes(bytes, fileName);
    if (!checked.ok) return { ok: false, index, message: `File ${index + 1} (${fileName}): ${checked.message}` };
    const { ok: _ok, ...info } = checked;
    void _ok;
    ready.push({ bytes, fileName, info, hash: createHash("sha256").update(bytes).digest("hex") });
  }
  return { ok: true, documents: ready };
}

// The file's key on a note: the same bytes on the same note are one file,
// however often a call is retried.
export const documentKey = (noteId: string, hash: string) => `mcp-file:${createHash("sha256").update(`${noteId}:${hash}`).digest("hex").slice(0, 48)}`;
