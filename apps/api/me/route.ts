import { prisma } from "@repo/db/client"
import { NextResponse } from "next/server"
import { getSession } from "../lib/auth/session"

export async function GET() {
  try {
    const session = await getSession()

    if (!session) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      )
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        email: true,
        name: true,
        image: true,
        emailVerified: true,
      },
    })

    if (!user) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      )
    }

    // The creature's name, and whether it has been named yet: one-page
    // onboarding (Dec 2026) leaves naming to the Creature page.
    const profile = await prisma.userProfile.findUnique({ where: { userId: session.userId }, select: { creatureName: true, onboardingAnswers: true } })
    const answers = profile?.onboardingAnswers && typeof profile.onboardingAnswers === "object" && !Array.isArray(profile.onboardingAnswers) ? profile.onboardingAnswers as Record<string, unknown> : {}
    return NextResponse.json({ user, creatureName: profile?.creatureName ?? null, creatureNamed: answers.creatureNamed !== false })
  } catch (error) {
    console.error("[ME ERROR]", error)
    return NextResponse.json(
      { error: "Something went wrong" },
      { status: 500 }
    )
  }
}
