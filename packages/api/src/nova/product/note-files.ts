// ─── Files in a note's text: what they are and how they are written ──────────
// Pure (no database). A file kept with a note (note-attachments.ts) is named
// in the note's text on a line of its own as [name](kivo-file:<id>), the way
// an image is ![caption](kivo-image:<id>). Shared .kivo packages (portable/)
// use the same marks with package-local refs (a1, a2…).

import { createHash } from "node:crypto";

export const NOTE_FILE_SCHEME = "kivo-file:";
export const NOTE_FILE_BYTES_MAX = 10_000_000;
export const NOTE_FILE_NAME_MAX = 160;
// What a file kept with a note is (Dec 2026: more than PDFs):
//   document  a PDF (read in Kio's PDF reader)
//   office    a Word (.docx) or PowerPoint (.pptx) file: its text is shown
//   image     a HEIC photo (PNG, JPEG and WebP go in as note images)
//   text      plain text, Markdown or CSV
// Told by the file's bytes, never its name or the type the browser gives
// (the name only tells text, Markdown and CSV apart, which share bytes).
// Executables, scripts and anything unknown are refused.
export type AttachmentKind = "document" | "office" | "image" | "text" | "other";
export type FileInfo = { kind: Exclude<AttachmentKind, "other">; mimeType: string; label: string };

export const FILE_TYPES_SAID = "a PDF, Word (.docx), PowerPoint (.pptx), image (PNG, JPEG, WebP, HEIC), or text (.txt, .md, .csv)";
const startsWith = (b: Uint8Array, bytes: number[], at = 0) => b.length >= at + bytes.length && bytes.every((x, i) => b[at + i] === x);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, Math.min(to, b.length)));

/** A program or script: never kept, whatever it is called. */
export function isExecutable(b: Uint8Array): boolean {
  return startsWith(b, [0x4d, 0x5a])                         // MZ: Windows .exe/.dll
    || startsWith(b, [0x7f, 0x45, 0x4c, 0x46])               // ELF
    || startsWith(b, [0xcf, 0xfa, 0xed, 0xfe]) || startsWith(b, [0xfe, 0xed, 0xfa, 0xcf]) || startsWith(b, [0xca, 0xfe, 0xba, 0xbe]) // Mach-O
    || startsWith(b, [0x23, 0x21]);                          // #! script
}

// A zip's own file names, read from its central directory (no unzipping).
export function zipNames(b: Uint8Array): string[] {
  const names: string[] = [];
  for (let i = 0; i + 46 <= b.length && names.length < 2_000; i++) {
    if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 0x01 && b[i + 3] === 0x02) {
      const n = b[i + 28]! | (b[i + 29]! << 8);
      names.push(ascii(b, i + 46, i + 46 + n));
      i += 45 + n;
    }
  }
  return names;
}

function isUtf8Text(b: Uint8Array): boolean {
  if (b.includes(0)) return false;
  try { new TextDecoder("utf-8", { fatal: true }).decode(b); return true; } catch { return false; }
}

// What a file is, by its bytes (and, for text, its name's ending).
export function fileInfo(bytes: Uint8Array, name = ""): FileInfo | null {
  if (isExecutable(bytes)) return null;
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { kind: "document", mimeType: "application/pdf", label: "PDF" };
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    const names = zipNames(bytes);
    if (names.includes("word/document.xml")) return { kind: "office", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", label: "Word document" };
    if (names.some(n => n.startsWith("ppt/slides/slide"))) return { kind: "office", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", label: "PowerPoint" };
    return null;
  }
  if (ascii(bytes, 4, 8) === "ftyp" && ["heic", "heix", "hevc", "heim", "heis", "mif1", "msf1"].includes(ascii(bytes, 8, 12))) return { kind: "image", mimeType: "image/heic", label: "HEIC photo" };
  if (isUtf8Text(bytes)) {
    const lower = name.toLowerCase();
    if (lower.endsWith(".csv")) return { kind: "text", mimeType: "text/csv", label: "CSV" };
    if (lower.endsWith(".md") || lower.endsWith(".markdown")) return { kind: "text", mimeType: "text/markdown", label: "Markdown" };
    return { kind: "text", mimeType: "text/plain", label: "Text" };
  }
  return null;
}

/** A file name as it may be shown and downloaded: no path, no control characters, never empty. */
export function cleanFileName(raw: unknown, fallback = "document.pdf"): string {
  const s = typeof raw === "string" ? raw : "";
  const base = s.split(/[\\/]/).pop() ?? "";
  const clean = base.normalize("NFC").replace(/[\u0000-\u001f\u007f<>:"|?*[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, NOTE_FILE_NAME_MAX).trim();
  return clean && clean !== "." && clean !== ".." ? clean : fallback;
}

export const sha256Hex = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

export function checkFileBytes(bytes: Uint8Array, name = ""): ({ ok: true } & FileInfo) | { ok: false; error: "invalid" | "unsupported" | "too_large"; message: string } {
  if (bytes.length === 0) return { ok: false, error: "invalid", message: "That file is empty." };
  if (bytes.length > NOTE_FILE_BYTES_MAX) return { ok: false, error: "too_large", message: `That file is larger than ${NOTE_FILE_BYTES_MAX / 1_000_000} MB.` };
  const info = fileInfo(bytes, name);
  if (!info) return { ok: false, error: "unsupported", message: `That kind of file can't be kept with a note: ${FILE_TYPES_SAID}.` };
  return { ok: true, ...info };
}

// "[Lecture 3.pdf](kivo-file:abc123)" on a line of its own → { name, id }.
export function fileLine(line: string): { name: string; id: string } | null {
  const m = /^\[([^\]\n]{1,200})\]\(kivo-file:([A-Za-z0-9_-]{1,64})\)$/.exec(line.trim());
  return m ? { name: m[1]!.trim(), id: m[2]! } : null;
}
export const fileMarkdown = (name: string, id: string) => `[${name.replace(/[[\]\n]/g, " ").trim() || "file"}](${NOTE_FILE_SCHEME}${id})`;

const FILE_REF = /\]\(kivo-file:([A-Za-z0-9_-]{1,64})\)/g;
/** The file ids a note's text names, once each, in order. */
export function filesInText(text: string): string[] {
  return [...new Set([...text.matchAll(FILE_REF)].map(m => m[1]!))];
}
