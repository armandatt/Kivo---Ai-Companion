import { NextResponse } from "next/server"

export const dynamic = "force-dynamic"

// GET /api/features: switches the web app reads at run time, so each can be
// turned off without a new build (Dec 2026).
//   NOTE_WIDGETS  sandboxed interactive widgets in notes; off unless "on".
export function GET() {
  return NextResponse.json({ noteWidgets: (process.env.NOTE_WIDGETS ?? "off").toLowerCase() === "on" }, { headers: { "cache-control": "no-store" } })
}
