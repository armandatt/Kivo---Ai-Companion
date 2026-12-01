import { NextResponse } from "next/server"
//@ts-ignore
import { duplicateGroups } from "@repo/api/nova/product/map-identity"
//@ts-ignore
import { learnerZone } from "@repo/api/connect/map-deletion"
import { noteFail, requireNoteLearner } from "../../../../../lib/nova/note-access"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// GET /api/nova/knowledge-map/duplicates (2 Dec): the learner's maps that look
// like copies of each other, with which one looks like the original and what
// tells each apart (product/map-identity.ts). Read-only; deletes nothing: the
// map's own Delete map dialog does that, shown first.
export async function GET() {
  try {
    const access = await requireNoteLearner()
    if (access.denied) return access.denied
    const groups = await duplicateGroups(access.profileId, await learnerZone(access.profileId))
    return NextResponse.json({ ok: true, groups }, { headers: { "cache-control": "no-store" } })
  } catch (err) {
    console.error("[nova/knowledge-map/duplicates]", (err as Error).name)
    return noteFail(500, "failed", "Couldn't check for duplicate maps.")
  }
}
