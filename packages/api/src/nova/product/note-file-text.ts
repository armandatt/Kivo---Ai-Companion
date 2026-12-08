// ─── The text of a file kept with a note (Dec 2026) ──────────────────────────
// Every file a learner adds to a note has its text read once, and kept with
// the file (NovaNoteAttachment.text), so Nova, the Tutor, search and the
// planner can use it (long text is read through retrieval when it is used,
// retrieval/fit.ts). What can be read without a model is read here:
//   text, Markdown, CSV  as they are
//   Word (.docx)         its paragraphs, headings kept as Markdown headings
//   PowerPoint (.pptx)   each slide's text under "## Slide N"
//   PDF                  its text layer, page by page
// A scanned PDF (no text layer) or a photo needs Nova to read it
// (textStatus "needs_ocr"): that is a model call, asked for and paid for by
// the learner (note-file-ocr.ts), never done unasked.
//
// No regex (SKILL.md): XML is read by scanning for tags.

import { unzipSync, strFromU8 } from "fflate";
import type { FileInfo } from "./note-files";

export type TextStatus = "none" | "extracted" | "needs_ocr" | "failed";
export type Extracted = { status: TextStatus; text: string; pages: number | null };
// Kept with the file; longer is cut (and said) — about 300 pages of text.
export const FILE_TEXT_MAX = 1_000_000;
// Below this many characters a page has no real text layer (a scan).
const SCANNED_CHARS_PER_PAGE = 40;

const decodeEntities = (s: string) => s.split("&lt;").join("<").split("&gt;").join(">").split("&quot;").join('"').split("&apos;").join("'").split("&amp;").join("&");

// The text inside every <tag ...>…</tag> (tag given without "<"), in order.
function textsOf(xml: string, tag: string): string[] {
  const out: string[] = [];
  let at = 0;
  for (;;) {
    const open = xml.indexOf(`<${tag}`, at);
    if (open === -1) break;
    const after = xml[open + tag.length + 1];
    if (after !== ">" && after !== " ") { at = open + 1; continue; }
    const start = xml.indexOf(">", open);
    if (start === -1) break;
    if (xml[start - 1] === "/") { at = start + 1; continue; }
    const close = xml.indexOf(`</${tag}>`, start);
    if (close === -1) break;
    out.push(decodeEntities(xml.slice(start + 1, close)));
    at = close + tag.length + 3;
  }
  return out;
}

// The XML of each <w:p> paragraph, in order.
function blocksOf(xml: string, tag: string): string[] {
  const out: string[] = [];
  let at = 0;
  for (;;) {
    const open = xml.indexOf(`<${tag}`, at);
    if (open === -1) break;
    const after = xml[open + tag.length + 1];
    if (after !== ">" && after !== " " && after !== "/") { at = open + 1; continue; }
    const close = xml.indexOf(`</${tag}>`, open);
    const selfClose = xml.indexOf("/>", open);
    if (close === -1 || (selfClose !== -1 && selfClose < xml.indexOf(">", open) + 1)) { at = open + 1; continue; }
    out.push(xml.slice(open, close));
    at = close + tag.length + 3;
  }
  return out;
}

export function docxText(bytes: Uint8Array): string {
  const files = unzipSync(bytes, { filter: f => f.name === "word/document.xml" });
  const xml = files["word/document.xml"];
  if (!xml) return "";
  return blocksOf(strFromU8(xml), "w:p").map(p => {
    const words = textsOf(p, "w:t").join("");
    if (!words.trim()) return "";
    // A heading style: "Heading1" … "Heading3" (or "Title").
    const style = p.indexOf('w:pStyle w:val="');
    const name = style === -1 ? "" : p.slice(style + 16, p.indexOf('"', style + 16));
    const level = name === "Title" ? 1 : name.startsWith("Heading") ? Math.min(3, Number(name.slice(7)) || 3) : 0;
    const listed = p.includes("<w:numPr>");
    return level ? `${"#".repeat(level)} ${words.trim()}` : listed ? `- ${words.trim()}` : words.trim();
  }).filter(Boolean).join("\n\n");
}

export function pptxText(bytes: Uint8Array): { text: string; slides: number } {
  const files = unzipSync(bytes, { filter: f => f.name.startsWith("ppt/slides/slide") && f.name.endsWith(".xml") });
  const order = Object.keys(files).map(n => ({ n, i: Number(n.slice("ppt/slides/slide".length, -4)) })).filter(x => Number.isInteger(x.i)).sort((a, b) => a.i - b.i);
  const parts = order.map(({ n, i }) => {
    const paras = blocksOf(strFromU8(files[n]!), "a:p").map(p => textsOf(p, "a:t").join("").trim()).filter(Boolean);
    return paras.length ? `## Slide ${i}\n\n${paras.join("\n")}` : `## Slide ${i}\n\n(no text on this slide)`;
  });
  return { text: parts.join("\n\n"), slides: order.length };
}

export async function pdfText(bytes: Uint8Array): Promise<{ text: string; pages: number }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
  const pages: string[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let line = "";
      const lines: string[] = [];
      for (const item of content.items as Array<{ str?: string; hasEOL?: boolean }>) {
        line += item.str ?? "";
        if (item.hasEOL) { lines.push(line.trim()); line = ""; }
      }
      if (line.trim()) lines.push(line.trim());
      pages.push(lines.filter(Boolean).join("\n"));
      if (pages.join("\n").length > FILE_TEXT_MAX) break;
    }
    return { text: pages.map((p, i) => `## Page ${i + 1}\n\n${p || "(no text on this page)"}`).join("\n\n"), pages: doc.numPages };
  } finally {
    await doc.destroy();
  }
}

export async function extractFileText(bytes: Uint8Array, info: FileInfo): Promise<Extracted> {
  try {
    const cut = (t: string) => (t.length > FILE_TEXT_MAX ? `${t.slice(0, FILE_TEXT_MAX)}\n\n(… the rest of this file's text was too long to keep)` : t);
    if (info.kind === "text") return { status: "extracted", text: cut(new TextDecoder("utf-8").decode(bytes)), pages: null };
    if (info.kind === "image") return { status: "needs_ocr", text: "", pages: null };
    if (info.mimeType.includes("wordprocessingml")) { const t = docxText(bytes); return { status: t.trim() ? "extracted" : "needs_ocr", text: cut(t), pages: null }; }
    if (info.mimeType.includes("presentationml")) { const r = pptxText(bytes); return { status: "extracted", text: cut(r.text), pages: r.slides }; }
    if (info.kind === "document") {
      const r = await pdfText(bytes);
      const chars = r.text.length - r.pages * 20;   // without the page headings
      return chars < r.pages * SCANNED_CHARS_PER_PAGE ? { status: "needs_ocr", text: "", pages: r.pages } : { status: "extracted", text: cut(r.text), pages: r.pages };
    }
    return { status: "none", text: "", pages: null };
  } catch (err) {
    console.error(JSON.stringify({ layer: "note_files", event: "extract_failed", kind: info.kind, error: (err as Error)?.name ?? "error" }));
    return { status: "failed", text: "", pages: null };
  }
}
