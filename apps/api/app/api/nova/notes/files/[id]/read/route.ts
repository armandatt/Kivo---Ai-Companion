import { NextResponse } from "next/server"
import { metered } from "../../../../../../../lib/billing/metered"
//@ts-ignore
import { readFileWithNova } from "@repo/api/nova/product/note-file-ocr"
import { noteFail, requireNoteLearner } from "../../../../../../../lib/nova/note-access"
import { rateGate } from "../../../../../../../lib/rate-limits"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

type Context = { params: Promise<{ id: string }> }

// POST /api/nova/notes/files/:id/read
// Nova reads a scan or a photo kept with a note (product/note-file-ocr.ts):
// one model call, one flat Nova credit (the page says so before it asks),
// and the text is kept with the file.
export async function POST(_req: Request, { params }: Context) {
  try {
    const access = await requireNoteLearner()
    if (access.denied) return access.denied
    const limited = await rateGate("notes.tutor", { learner: access.platformChatId })
    if (limited) return limited
    const fileId = (await params).id
    const run = await metered(access.platformChatId, () => readFileWithNova(access.profileId, fileId), { feature: "notes_file_read" })
    if (!run.ok) return run.response
    const r = run.value as Awaited<ReturnType<typeof readFileWithNova>>
    return NextResponse.json(r, { status: r.ok ? 200 : r.error === "not_found" ? 404 : r.error === "unavailable" ? 503 : 400, headers: { "cache-control": "no-store" } })
  } catch (err) {
    console.error("[nova/notes/files/:id/read]", (err as Error).name)
    return noteFail(500, "failed", "Nova couldn't read that file. Try again.")
  }
}
