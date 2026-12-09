import { NextResponse } from "next/server"
import { prisma } from "@repo/db/client"
//@ts-ignore
import { recordTutorCheck } from "@repo/api/nova/product/tutor-checks"
import { requireNoteLearner } from "../../../../../../lib/nova/note-access"
import { rateGate } from "../../../../../../lib/rate-limits"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Context = { params: Promise<{ id: string }> }

// POST /api/nova/notes/:id/checks  { question, correct }
// An answer to a quiz block in the note (Dec 2026), logged as a Tutor check
// on the note's topic. Logged only: memory strength does not read it yet.
// No model call; nothing else changes.
export async function POST(req: Request, { params }: Context) {
  const access = await requireNoteLearner()
  if (access.denied) return access.denied
  const limited = await rateGate("notes.tutor", { learner: access.platformChatId })
  if (limited) return limited
  const body = await req.json().catch(() => null) as { question?: unknown; correct?: unknown } | null
  const question = typeof body?.question === "string" ? body.question.trim().slice(0, 2_000) : ""
  if (!question || typeof body?.correct !== "boolean") return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 })
  const noteId = (await params).id
  const note = await prisma.novaNote.findFirst({ where: { id: noteId, profileId: access.profileId }, select: { id: true, subjectId: true, topicName: true } })
  if (!note) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 })
  await recordTutorCheck(access.profileId, { noteId: note.id, subjectId: note.subjectId, topicName: note.topicName, origin: "note_quiz", question, result: body.correct ? "correct" : "incorrect" })
  return NextResponse.json({ ok: true })
}
