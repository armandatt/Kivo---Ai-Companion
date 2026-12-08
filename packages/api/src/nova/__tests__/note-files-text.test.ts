import { strToU8, zipSync } from "fflate";
import { checkFileBytes, fileInfo, isExecutable } from "../product/note-files";
import { docxText, extractFileText, pptxText } from "../product/note-file-text";
import { documentKey, readyDocuments } from "../../connect/documents";

const docx = () => zipSync({
  "[Content_Types].xml": strToU8("<Types/>"),
  "word/document.xml": strToU8(
    '<w:document><w:body>' +
    '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Deadlocks</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t xml:space="preserve">Four conditions: </w:t></w:r><w:r><w:t>mutual exclusion &amp; more.</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:t>Hold and wait</w:t></w:r></w:p>' +
    '<w:p/></w:body></w:document>'),
});
const pptx = () => zipSync({
  "[Content_Types].xml": strToU8("<Types/>"),
  "ppt/slides/slide2.xml": strToU8('<p:sld><a:p><a:r><a:t>Banker&apos;s algorithm</a:t></a:r></a:p><a:p><a:r><a:t>Safe states</a:t></a:r></a:p></p:sld>'),
  "ppt/slides/slide1.xml": strToU8('<p:sld><a:p><a:r><a:t>Unit 3: Deadlocks</a:t></a:r></a:p></p:sld>'),
});

export async function pdfWithText(text: string): Promise<Uint8Array> {
  const PDFDocument = (await import("pdfkit")).default;
  const doc = new PDFDocument();
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<void>(r => doc.on("end", () => r()));
  doc.text(text);
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(chunks));
}

describe("files in notes: what they are, by their bytes", () => {
  it("tells each kind apart, whatever the name says", () => {
    expect(fileInfo(docx())?.label).toBe("Word document");
    expect(fileInfo(pptx())?.label).toBe("PowerPoint");
    expect(fileInfo(strToU8("%PDF-1.4"))?.kind).toBe("document");
    expect(fileInfo(strToU8("a,b\n1,2"), "marks.csv")?.mimeType).toBe("text/csv");
    expect(fileInfo(strToU8("# Notes"), "notes.md")?.mimeType).toBe("text/markdown");
    const heic = new Uint8Array([0, 0, 0, 24, ...strToU8("ftypheic"), 0, 0, 0, 0]);
    expect(fileInfo(heic)?.mimeType).toBe("image/heic");
  });

  it("refuses programs and anything unknown, renamed or not", () => {
    expect(isExecutable(strToU8("MZ\u0090\u0000"))).toBe(true);
    expect(checkFileBytes(strToU8("MZ\u0090\u0000"), "notes.pdf")).toMatchObject({ ok: false, error: "unsupported" });
    expect(checkFileBytes(new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 1, 2]), "a.txt")).toMatchObject({ ok: false });
    expect(checkFileBytes(strToU8("#!/bin/sh\nrm -rf ~"), "run.txt")).toMatchObject({ ok: false });
    expect(checkFileBytes(new Uint8Array([0xff, 0x00, 0x13, 0x37]), "x.bin")).toMatchObject({ ok: false });
    expect(checkFileBytes(zipSync({ "a.txt": strToU8("x") }), "a.zip")).toMatchObject({ ok: false });
    expect(checkFileBytes(new Uint8Array(10_000_001).fill(65), "big.txt")).toMatchObject({ ok: false, error: "too_large" });
  });
});

describe("files in notes: their text", () => {
  it("reads a Word file's paragraphs, headings and lists", () => {
    expect(docxText(docx())).toBe("# Deadlocks\n\nFour conditions: mutual exclusion & more.\n\n- Hold and wait");
  });

  it("reads a deck slide by slide, in order", () => {
    expect(pptxText(pptx())).toEqual({ text: "## Slide 1\n\nUnit 3: Deadlocks\n\n## Slide 2\n\nBanker's algorithm\nSafe states", slides: 2 });
  });

  // The PDF text layer (pdf.js, ESM only) is proven in nova-note-files.itest.ts.
  it("keeps text files as they are; a photo waits for Nova", async () => {
    expect(await extractFileText(strToU8("a,b\n1,2"), fileInfo(strToU8("a,b\n1,2"), "m.csv")!)).toEqual({ status: "extracted", text: "a,b\n1,2", pages: null });
    const heic = new Uint8Array([0, 0, 0, 24, ...strToU8("ftypheic"), 0, 0, 0, 0]);
    expect((await extractFileText(heic, fileInfo(heic)!)).status).toBe("needs_ocr");
  });
});

describe("MCP: files an assistant sends", () => {
  it("takes base64 and a URL, and refuses what it cannot keep, before storing anything", async () => {
    const get = jest.fn(async () => ({ status: 200, body: Buffer.from(docx()), headers: {} }));
    const r = await readyDocuments([{ data: Buffer.from("# Notes").toString("base64"), fileName: "n.md" }, { url: "https://example.org/w.docx", fileName: "w.docx" }], [], get as never);
    expect(r.ok && r.documents.map(d => d.info.label)).toEqual(["Markdown", "Word document"]);
    expect((await readyDocuments([{ data: Buffer.from("MZ\u0090").toString("base64"), fileName: "notes.pdf" }])).ok).toBe(false);
    expect((await readyDocuments([{ fileName: "x.pdf" }])).ok).toBe(false);
    expect(documentKey("n1", "abc")).toBe(documentKey("n1", "abc"));
  });
});
