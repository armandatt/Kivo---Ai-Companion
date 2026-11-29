// POST → undo one change an assistant made without asking (connect/activity.ts)
import { NextResponse } from "next/server"
//@ts-ignore
import { listActivity, undoActivity } from "@repo/api/connect/activity"
//@ts-ignore
import { profileForAccount } from "@repo/api/connect/learner"
import { fail, sameSiteProblem, sessionUser } from "../../../../../lib/connect/web-access"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const bad = sameSiteProblem(req)
  if (bad) return bad
  const user = await sessionUser()
  if (!user) return fail(401, "unauthenticated", "Sign in to Kivo first.")
  const profileId = await profileForAccount(user.userId)
  if (!profileId) return fail(403, "not_ready", "Finish setting up Kivo first.")
  const r = await undoActivity(user.userId, profileId, (await params).id)
  if (!r.ok) return fail(409, "not_undone", r.message)
  return NextResponse.json({ ok: true, message: r.message, activity: await listActivity(user.userId) })
}
