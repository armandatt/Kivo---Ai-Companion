import { NextResponse } from "next/server"
import { metered } from "../../../../../../lib/billing/metered"
//@ts-ignore
import { explainIntoNote } from "@repo/api/nova/product/note-explain"
//@ts-ignore
import { withTextStream } from "@repo/api/services/openai.service"
//@ts-ignore
import { loadChosenLanguage } from "@repo/api/nova/product/surface-language"
import { noteFail, requireNoteLearner } from "../../../../../../lib/nova/note-access"
import { readSmallJson } from "../../../../../../lib/nova/extension-access"
import { answerLive } from "../../../../../../lib/nova/stream-answer"
import { rateGate } from "../../../../../../lib/rate-limits"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 120

type Context = { params: Promise<{ id: string }> }

// A passage up to ~80 pages, as JSON.
const EXPLAIN_BODY_MAX = 1_400_000

// POST /api/nova/notes/:id/explain  { action, passage?, section?, focus? }
// Explain into my notes (Dec 2026): Nova writes a study note for the learner
// to add to this note (product/note-explain.ts). Nothing is saved here: the
// page shows it and adds it only when they say so. One request, one Nova
// credit. With Accept: application/x-ndjson the note's words come as they
// are written (stream-answer.ts).
export async function POST(req: Request, { params }: Context) {
  try {
    const access = await requireNoteLearner()
    if (access.denied) return access.denied
    const limited = await rateGate("notes.tutor", { learner: access.platformChatId })
    if (limited) return limited
    const read = await readSmallJson(req, EXPLAIN_BODY_MAX)
    if (!read.ok) return noteFail(read.reason === "too_large" ? 413 : 400, read.reason === "too_large" ? "too_long" : "invalid", read.reason === "too_large" ? "That's more than Nova can read at once. Choose a part of it." : "That isn't something Nova can write.")
    const noteId = (await params).id
    return await answerLive(req, async onLive => {
      const language = await loadChosenLanguage(access.platformChatId)
      let sofar = ""
      const generate = onLive ? withTextStream((delta: string) => { sofar += delta; onLive(sofar) }) : undefined
      const run = await metered(access.platformChatId, () => explainIntoNote(access.profileId, noteId, read.body, generate, { language }), { feature: "notes_explain" })
      if (!run.ok) return run.response
      const result = run.value as Awaited<ReturnType<typeof explainIntoNote>>
      if (result.ok) return NextResponse.json(result, { headers: { "cache-control": "no-store" } })
      const status = result.error === "not_found" ? 404 : result.error === "unavailable" ? 503 : 400
      return NextResponse.json(result, { status })
    }, () => noteFail(500, "failed", "That didn't work. Try again."))
  } catch (err) {
    console.error("[nova/notes/:id/explain]", err)
    return noteFail(500, "failed", "That didn't work. Try again.")
  }
}
