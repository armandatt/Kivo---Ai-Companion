import { NextResponse } from "next/server"
import { randomUUID } from "node:crypto"
//@ts-ignore
import { filesOfNote, saveNoteAttachmentBytes, fileMarkdown, NOTE_FILE_BYTES_MAX } from "@repo/api/nova/product/note-attachments"
import { noteFail, requireNoteLearner } from "../../../../../../lib/nova/note-access"
import { importStorage, uploadBytesLimit } from "../../../../../../lib/nova/portable-access"
import { rateGate } from "../../../../../../lib/rate-limits"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

type Context = { params: Promise<{ id: string }> }
const NO_STORE = { "cache-control": "no-store" }

// GET  /api/nova/notes/:id/files   the files kept with this note, with whether
//                                  their text has been read
// POST /api/nova/notes/:id/files   one file into the note (Dec 2026): the
//      file's bytes as the body (application/octet-stream), its name in
//      x-kio-file-name (URI-encoded), a retry key in x-kio-client-key.
//      Checked by its bytes: a PDF, Word, PowerPoint, HEIC photo, or text,
//      Markdown or CSV; executables and anything unknown are refused. Up to
//      10 MB, counted on the account's storage allowance, private to the
//      account. Its text is read now; the page then puts its line in the note.
export async function GET(_req: Request, { params }: Context) {
  const access = await requireNoteLearner()
  if (access.denied) return access.denied
  return NextResponse.json({ ok: true, files: await filesOfNote(access.profileId, (await params).id) }, { headers: NO_STORE })
}

export async function POST(req: Request, { params }: Context) {
  try {
    const access = await requireNoteLearner()
    if (access.denied) return access.denied
    const limited = await rateGate("notes.images", { learner: access.platformChatId })
    if (limited) return limited
    const declared = Number(req.headers.get("content-length") ?? "0")
    if (declared > NOTE_FILE_BYTES_MAX) return noteFail(413, "too_large", `That file is larger than ${NOTE_FILE_BYTES_MAX / 1_000_000} MB.`)
    const bytes = new Uint8Array(await req.arrayBuffer())
    if (bytes.length === 0) return noteFail(400, "invalid", "That file is empty.")
    if (bytes.length > NOTE_FILE_BYTES_MAX) return noteFail(413, "too_large", `That file is larger than ${NOTE_FILE_BYTES_MAX / 1_000_000} MB.`)
    const heavy = await uploadBytesLimit(access.platformChatId, bytes.length)
    if (heavy) return heavy
    const gate = await importStorage(access)(bytes.length)
    if (gate.refused) return NextResponse.json({ ok: false, error: "storage_allowance_exhausted", message: gate.refused }, { status: 413, headers: NO_STORE })
    const fileName = (() => { try { return decodeURIComponent(req.headers.get("x-kio-file-name") ?? "") || "file" } catch { return "file" } })()
    const given = req.headers.get("x-kio-client-key") ?? ""
    const clientKey = given.length >= 8 && given.length <= 120 ? given : `note-file:${randomUUID()}`
    const saved = await saveNoteAttachmentBytes(access.profileId, { noteId: (await params).id, bytes, fileName, clientKey }).finally(() => { void gate.release() })
    if (!saved.ok) return NextResponse.json(saved, { status: saved.error === "not_found" ? 404 : saved.error === "too_large" ? 413 : saved.error === "unsupported" ? 415 : 400, headers: NO_STORE })
    return NextResponse.json({ ok: true, file: saved.file, created: saved.created, line: fileMarkdown(saved.file.fileName, saved.file.id) }, { headers: NO_STORE })
  } catch (err) {
    console.error("[nova/notes/:id/files POST]", (err as Error).name)
    return noteFail(500, "failed", "That file didn't save. Try again.")
  }
}
