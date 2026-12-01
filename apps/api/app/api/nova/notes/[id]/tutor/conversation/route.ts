import { NextResponse } from "next/server"
//@ts-ignore
import { loadTutorConversation, saveTutorConversation, TUTOR_CONVERSATION_BYTES_MAX } from "@repo/api/nova/product/tutor-conversations"
import { noteFail, requireNoteLearner } from "../../../../../../../lib/nova/note-access"
import { readSmallJson } from "../../../../../../../lib/nova/extension-access"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Context = { params: Promise<{ id: string }> }

// GET /api/nova/notes/:id/tutor/conversation → { entries, version, updatedAt }
// PUT { entries, version } → { ok, version } | 409 { error: "conflict", current }
// Nova Tutor's conversation on one of the learner's notes, kept so a reload,
// a new tab or another device shows it (product/tutor-conversations.ts).
// No model call, no credit.
export async function GET(_req: Request, { params }: Context) {
  try {
    const access = await requireNoteLearner()
    if (access.denied) return access.denied
    const read = await loadTutorConversation(access.profileId, (await params).id)
    if (!read) return noteFail(404, "not_found", "That note doesn't exist.")
    return NextResponse.json({ ok: true, ...read }, { headers: { "cache-control": "no-store" } })
  } catch (err) {
    console.error("[nova/notes/:id/tutor/conversation GET]", err)
    return noteFail(500, "failed", "That didn't work. Try again.")
  }
}

export async function PUT(req: Request, { params }: Context) {
  try {
    const access = await requireNoteLearner()
    if (access.denied) return access.denied
    const body = await readSmallJson(req, TUTOR_CONVERSATION_BYTES_MAX + 10_000)
    if (!body.ok) return noteFail(body.reason === "too_large" ? 413 : 400, body.reason === "too_large" ? "too_long" : "invalid", "That conversation is too long to keep.")
    const out = await saveTutorConversation(access.profileId, (await params).id, body.body)
    if (out.ok) return NextResponse.json(out)
    if (out.error === "conflict") return NextResponse.json(out, { status: 409 })
    if (out.error === "not_found") return noteFail(404, "not_found", "That note doesn't exist.")
    return noteFail(out.error === "too_large" ? 413 : 400, out.error === "too_large" ? "too_long" : "invalid", "That conversation could not be kept.")
  } catch (err) {
    console.error("[nova/notes/:id/tutor/conversation PUT]", err)
    return noteFail(500, "failed", "That didn't work. Try again.")
  }
}
