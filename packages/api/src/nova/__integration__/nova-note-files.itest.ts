/**
 * Files in notes (Dec 2026) — real Postgres.
 *
 * Proves: a Word file, a deck, a text file and a PDF are kept with the
 * learner's own note, checked by their bytes, with their text read once and
 * stored (a PDF's text layer included); a scan is marked for Nova to read; the
 * same key stores a file once; the note's files' text is what the Tutor is
 * given; another learner can never read a file or its text; a program is
 * refused whatever it is called.
 *
 *   NOVA_TEST_DATABASE_URL=postgresql://... npx tsx --test src/nova/__integration__/nova-note-files.itest.ts
 */

import "./test-database.js";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";

process.env.TELEGRAM_BOT_TOKEN = "";
process.env.GEMINI_API_KEY = "";
process.env.OPENAI_API_KEY = "";

const { prisma } = await import("@repo/db/client");
const { ensureSetupProfile } = await import("../product/setup.js");
const { createNote } = await import("../product/notes.js");
const { saveNoteAttachmentBytes, attachmentText, noteFilesText, readNoteAttachment, filesOfNote } = await import("../product/note-attachments.js");

const STAMP = Date.now();
const ids: string[] = [];
let n = 0;
async function learner() {
  const id = `web:files_${STAMP}_${n++}`;
  ids.push(id);
  await prisma.messengerUser.create({ data: { platform: "web", platformChatId: id, persona: "nova", displayName: "Asha" } });
  const profileId = (await ensureSetupProfile(id))!.profileId;
  const made = await createNote(profileId, { title: "OS · Deadlocks", body: "# Deadlocks\n" });
  if (!made.ok) throw new Error(made.message);
  return { id, profileId, noteId: made.note.id };
}
after(async () => {
  await prisma.messengerUser.deleteMany({ where: { platformChatId: { in: ids } } });
  await prisma.$disconnect();
});

const docx = zipSync({
  "[Content_Types].xml": strToU8("<Types/>"),
  "word/document.xml": strToU8('<w:document><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Unit 3</w:t></w:r></w:p><w:p><w:r><w:t>Coffman conditions.</w:t></w:r></w:p></w:body></w:document>'),
});
const deck = zipSync({ "[Content_Types].xml": strToU8("<Types/>"), "ppt/slides/slide1.xml": strToU8("<p:sld><a:p><a:r><a:t>Banker&apos;s algorithm</a:t></a:r></a:p></p:sld>") });

async function pdf(text: string): Promise<Uint8Array> {
  const PDFDocument = (await import("pdfkit")).default;
  const doc = new PDFDocument();
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<void>(r => doc.on("end", () => r()));
  if (text) doc.text(text);
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(chunks));
}

test("each kind is kept with its text read once; a scan waits for Nova", async () => {
  const L = await learner();
  const save = (bytes: Uint8Array, fileName: string, key: string) => saveNoteAttachmentBytes(L.profileId, { noteId: L.noteId, bytes, fileName, clientKey: `test-${key}-${STAMP}` });
  const w = await save(docx, "Unit 3.docx", "docx");
  assert.ok(w.ok);
  assert.equal(w.ok && w.file.textStatus, "extracted");
  assert.equal((await attachmentText(L.profileId, w.ok ? w.file.id : ""))?.text, "# Unit 3\n\nCoffman conditions.");
  const p = await save(deck, "Lecture.pptx", "pptx");
  assert.equal(p.ok && p.file.pages, 1);
  const t = await save(strToU8("Wait-for graph: a cycle means deadlock."), "notes.txt", "txt");
  assert.equal(t.ok && t.file.textStatus, "extracted");
  const real = await save(await pdf("Safe state: some order lets every process finish. ".repeat(3)), "safe.pdf", "pdf");
  assert.equal(real.ok && real.file.textStatus, "extracted");
  const scan = await save(await pdf(""), "scan.pdf", "scan");
  assert.equal(scan.ok && scan.file.textStatus, "needs_ocr");

  // The same key again: the file already stored, nothing twice.
  const again = await save(docx, "Unit 3.docx", "docx");
  assert.equal(again.ok && again.created, false);
  assert.equal((await filesOfNote(L.profileId, L.noteId)).length, 5);

  // What the Tutor is given: the read files' text, oldest first.
  const texts = await noteFilesText(L.profileId, L.noteId);
  assert.deepEqual(texts.map(f => f.fileName), ["Unit 3.docx", "Lecture.pptx", "notes.txt", "safe.pdf"]);
  assert.ok(texts[3]!.text.includes("Safe state"));
});

test("another learner can never read a file or its text; programs are refused", async () => {
  const A = await learner(), B = await learner();
  const saved = await saveNoteAttachmentBytes(A.profileId, { noteId: A.noteId, bytes: docx, fileName: "a.docx", clientKey: `iso-${STAMP}` });
  assert.ok(saved.ok);
  const id = saved.ok ? saved.file.id : "";
  assert.equal(await attachmentText(B.profileId, id), null);
  assert.equal(await readNoteAttachment(B.profileId, id), null);
  assert.deepEqual(await noteFilesText(B.profileId, A.noteId), []);
  // B cannot put a file on A's note either.
  const onTheirs = await saveNoteAttachmentBytes(B.profileId, { noteId: A.noteId, bytes: docx, fileName: "x.docx", clientKey: `iso2-${STAMP}` });
  assert.equal(onTheirs.ok, false);
  const exe = await saveNoteAttachmentBytes(A.profileId, { noteId: A.noteId, bytes: strToU8("MZ\u0090\u0000program"), fileName: "notes.pdf", clientKey: `exe-${STAMP}` });
  assert.equal(exe.ok === false && exe.error, "unsupported");
});
