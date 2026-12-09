import { NextResponse } from "next/server"
import { metered } from "../../../../lib/billing/metered"
//@ts-ignore
import { handleNovaTurn } from "@repo/api/nova/entry"
//@ts-ignore
import { checkRateLimit } from "@repo/api/services/rateLimit.service"
import { resolveNovaLearner } from "../../../../lib/nova/resolve-learner"
import { fitText, omittedLine } from "@repo/api/nova/retrieval/fit"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// What a learner can paste (Dec 2026: no visible limit, about 80 pages).
// A message longer than CHAT_TEXT_DIRECT is read through retrieval: the
// parts most related to what they asked go to Nova, and Nova is told which
// parts were left out (nova/retrieval/fit.ts). Never cut silently.
const MAX_TEXT_LENGTH = 300_000
const CHAT_TEXT_DIRECT = 8_000
function fitMessage(text: string): string {
  if (text.length <= CHAT_TEXT_DIRECT) return text
  const f = fitText(text, { query: `${text.slice(0, 1_000)} ${text.slice(-1_000)}`, budget: CHAT_TEXT_DIRECT - 600 })
  return `${f.text}\n\n(${omittedLine(`This message (${text.length.toLocaleString("en-US")} characters)`, f)})`
}

// One turn at a time per learner, the same rule the Telegram webhook applies.
// In-process, like that one: correct for a single API instance.
const inFlight = new Map<string, number>()
const LOCK_TTL_MS = 45_000

// POST /api/nova/message  { text, about? }
// A message to Nova from the web app: natural language, or a slash command
// such as "/study Deadlocks". It runs the same turn Telegram runs, for the
// same learner, and returns the reply instead of sending it to Telegram.
// Request / response: NovaMessageRequest / NovaMessageResponse.
export async function POST(req: Request) {
  const fail = (status: number, error: string, message: string) =>
    NextResponse.json({ ok: false, error, message }, { status })

  const learner = await resolveNovaLearner()
  if (learner.kind === "unauthenticated") return fail(401, "unauthenticated", "Sign in to talk to Nova.")
  if (learner.kind === "not_nova")        return fail(409, "not_nova", "This account is not set up with Nova.")
  if (learner.kind === "not_connected")   return fail(409, "not_connected", "Choose Nova in setup first.")

  const body = await req.json().catch(() => null) as { text?: unknown; about?: unknown } | null
  const raw = typeof body?.text === "string" ? body.text.trim() : ""
  if (raw.length > MAX_TEXT_LENGTH) return fail(413, "too_long", "That's more than Nova can read in one message (about 80 pages). Add it to a note as a file instead.")
  const text = fitMessage(raw)
  // A card on the learner's Knowledge Map the question is about ("topic:<id>"),
  // or the map itself ("map", "map:<workspace>"):
  // the server reads it from their own map (product/map-context.ts).
  const about = typeof body?.about === "string" && /^(?:(subject|topic|task|note|resource):[A-Za-z0-9_-]{1,64}|map(?::[A-Za-z0-9_-]{1,64})?)$/.test(body.about) ? body.about : undefined
  if (!text) return fail(400, "empty", "Say something first.")

  const limit = await checkRateLimit(learner.platformChatId, learner.channel)
  if (!limit.allowed) return fail(429, "rate_limited", "You've reached the message limit for now. Try again shortly.")

  const since = inFlight.get(learner.platformChatId)
  if (since !== undefined && Date.now() - since < LOCK_TTL_MS) {
    return fail(429, "rate_limited", "Nova is still working on your last message.")
  }
  inFlight.set(learner.platformChatId, Date.now())

  try {
    // One request on the plan's daily allowance; its tokens are metered.
    const run = await metered(learner.platformChatId, () => handleNovaTurn({
      platformChatId:   learner.platformChatId,
      text,
      onboardingDone:   learner.onboardingDone,
      surface:          "web",
      awaitPersistence: true,   // the page re-reads state right after the reply
      ...(about ? { about } : {}),
    }), { feature: "nova_chat" })
    if (!run.ok) return run.response
    const turn = run.value as Awaited<ReturnType<typeof handleNovaTurn>>
    if (!turn.ok) return fail(502, "failed", turn.reply)
    return NextResponse.json({ ok: true, reply: turn.reply, intervention: turn.intervention, ...(turn.link ? { link: turn.link } : {}) })
  } catch (err) {
    console.error("[nova/message]", err)
    return fail(500, "failed", "Something went wrong on Nova's end. Try again in a moment.")
  } finally {
    inFlight.delete(learner.platformChatId)
  }
}
