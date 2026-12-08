import { NextResponse } from "next/server"
//@ts-ignore
import { attachmentText } from "@repo/api/nova/product/note-attachments"
import { noteFail, requireNoteLearner } from "../../../../../../../lib/nova/note-access"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Context = { params: Promise<{ id: string }> }

// GET /api/nova/notes/files/:id/text
// The text read from a file kept with a note (Dec 2026): what a Word file or
// a deck says, shown in Kio as text (the file itself only ever downloads),
// and what "Turn into notes" works from. To its owner only.
export async function GET(_req: Request, { params }: Context) {
  const access = await requireNoteLearner()
  if (access.denied) return access.denied
  const t = await attachmentText(access.profileId, (await params).id)
  if (!t) return noteFail(404, "not_found", "That file isn't here.")
  return NextResponse.json({ ok: true, file: { id: t.id, noteId: t.noteId, fileName: t.fileName, mimeType: t.mimeType, kind: t.kind, pages: t.pages }, textStatus: t.textStatus, text: t.text }, { headers: { "cache-control": "no-store" } })
}
