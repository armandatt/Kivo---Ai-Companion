import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@repo/db/client"
import { getSession } from "../lib/auth/session"

export async function PATCH(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const name = typeof body.name === "string" ? body.name.trim() : ""
  if (!name || name.length > 50) {
    return NextResponse.json({ error: "Invalid name" }, { status: 400 })
  }

  // Named now (or the default kept on purpose): the Creature page stops asking.
  const existing = await prisma.userProfile.findUnique({ where: { userId: session.userId }, select: { onboardingAnswers: true } })
  const answers = existing?.onboardingAnswers && typeof existing.onboardingAnswers === "object" && !Array.isArray(existing.onboardingAnswers) ? existing.onboardingAnswers as Record<string, unknown> : null
  await prisma.userProfile.upsert({
    where: { userId: session.userId },
    update: { creatureName: name, ...(answers && answers.creatureNamed === false ? { onboardingAnswers: { ...answers, creatureNamed: true } as never } : {}) },
    create: { userId: session.userId, creatureName: name, secondaryDomains: [], aspirationWords: [] },
  })

  return NextResponse.json({ ok: true })
}
