// Who may import (or preview, or follow) a .kivo Knowledge Map (1 Dec).
//
// Importing never waits for Nova's setup: a student who got a roadmap from a
// senior starts from it. Notes' gate (note-access.ts) refused an account
// whose Nova space wasn't set up ("Finish setting up with Nova first"), so a
// new account, or one mid-onboarding, could not import at all.
//
// Here, as for Kivo Connect (connect/learner.ts): an account that has not
// chosen a companion is a Nova learner (every Kivo account is), its learning
// space is made if missing (setup.ts ensureConnectSpace), and the browser's
// timezone is stored when none is (recordLearnerTimezone writes only then).
// Only a Rex account is refused, and it is told so. The account still comes
// from the session cookie only.

import { NextResponse } from "next/server"
//@ts-ignore
import { resolveLearnerForAccount } from "@repo/api/nova/product/learner-identity"
//@ts-ignore
import { ensureConnectSpace } from "@repo/api/nova/product/setup"
//@ts-ignore
import { recordLearnerTimezone } from "@repo/api/nova/product/learning-dna"
import { getSession } from "../auth/session"

const fail = (status: number, error: string, message: string) => NextResponse.json({ ok: false, error, message }, { status })

export async function requireImportLearner(req?: Request): Promise<
  { profileId: string; platformChatId: string; denied?: undefined } | { profileId?: undefined; platformChatId?: undefined; denied: NextResponse }
> {
  const session = await getSession()
  if (!session) return { denied: fail(401, "unauthenticated", "Sign in to Kivo to import a Knowledge Map.") }
  const learner = await resolveLearnerForAccount(session.userId, session.name ?? null, { undecided: "nova" })
  if (learner.kind === "not_nova") return { denied: fail(409, "not_nova", "This account uses a different Kivo companion, which has no Knowledge Map to import into.") }
  if (learner.kind !== "learner") return { denied: fail(409, learner.kind, "Kivo couldn't open your learning space. Sign out and in again, then try the import again.") }
  const space = await ensureConnectSpace(learner.platformChatId)
  if (!space) return { denied: fail(500, "failed", "Kivo couldn't make your learning space. Try again in a moment.") }
  const tz = req ? new URL(req.url).searchParams.get("tz") : null
  if (tz) await recordLearnerTimezone(learner.platformChatId, tz).catch(() => null)
  return { profileId: space.profileId, platformChatId: learner.platformChatId }
}
