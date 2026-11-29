// GET  → the learner's Kivo Connect trust settings (per assistant) and the
//        Activity list (changes made without asking, with Undo)
// POST { scope, action, allow: true | false | null } → change one setting
import { NextResponse } from "next/server"
//@ts-ignore
import { setTrust, trustSettings } from "@repo/api/connect/trust"
//@ts-ignore
import { listActivity } from "@repo/api/connect/activity"
import { fail, sameSiteProblem, sessionUser } from "../../../../lib/connect/web-access"
import { readSmallJson } from "../../../../lib/nova/extension-access"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

async function view(userId: string) {
  const [settings, activity] = await Promise.all([trustSettings(userId), listActivity(userId)])
  return NextResponse.json({ ok: true, ...settings, activity }, { headers: { "cache-control": "no-store" } })
}

export async function GET() {
  const user = await sessionUser()
  if (!user) return fail(401, "unauthenticated", "Sign in to Kivo first.")
  return view(user.userId)
}

export async function POST(req: Request) {
  const bad = sameSiteProblem(req)
  if (bad) return bad
  const user = await sessionUser()
  if (!user) return fail(401, "unauthenticated", "Sign in to Kivo first.")
  const body = await readSmallJson(req, 2_000)
  const b = (body.ok ? body.body : {}) as { scope?: unknown; action?: unknown; allow?: unknown }
  const allow = b.allow === true ? true : b.allow === false ? false : b.allow === null ? null : undefined
  if (allow === undefined || !(await setTrust(user.userId, b.scope, b.action, allow))) return fail(400, "invalid", "That setting isn't one Kivo has.")
  return view(user.userId)
}
