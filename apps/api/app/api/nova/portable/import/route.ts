import { after, NextResponse } from "next/server"
//@ts-ignore
import { listImports, startImport } from "@repo/api/portable/import"
import { noteFail } from "../../../../../lib/nova/note-access"
import { requireImportLearner } from "../../../../../lib/nova/import-access"
import { crossSiteUpload, importStorage, portableLimit, portableSlot, readUpload, uploadBytesLimit } from "../../../../../lib/nova/portable-access"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 120

// GET  /api/nova/portable/import   the learner's imports, newest first
// POST /api/nova/portable/import[?copy=1|?mode=update|copy|new]   body: the .kivo map (bytes) →
// imports it as the session learner's own copy (portable/import.ts). The
// same file again returns the import already made (or finishes a stopped
// one); ?copy=1 makes another, independent copy. Storage for its images and
// files is reserved before anything is written. A .kivo note is refused
// (wrong_package_type) before anything is written.
export async function GET() {
  try {
    const access = await requireImportLearner()
    if (access.denied) return access.denied
    return NextResponse.json({ ok: true, imports: await listImports(access.profileId) }, { headers: { "cache-control": "no-store" } })
  } catch (err) {
    console.error("[nova/portable/import GET]", (err as Error).name)
    return noteFail(500, "failed", "Your imports couldn't be loaded.")
  }
}

export async function POST(req: Request) {
  try {
    const cross = crossSiteUpload(req)
    if (cross) return cross
    const access = await requireImportLearner(req)
    if (access.denied) return access.denied
    const limited = await portableLimit("import", access.platformChatId)
    if (limited) return limited
    const upload = await readUpload(req)
    if (!upload.ok) return upload.response
    const heavy = await uploadBytesLimit(access.platformChatId, upload.bytes.length)
    if (heavy) return heavy
    const slot = await portableSlot("import", access.platformChatId)
    if (slot.refused) return slot.refused
    const params = new URL(req.url).searchParams
    const copy = params.get("copy") === "1"
    // ?mode=update|copy|new (1 Dec): with the same map imported before, the
    // page asks first (422 already_imported, with the map that is there).
    const asked = params.get("mode")
    const mode = asked === "update" || asked === "copy" || asked === "new" ? asked : undefined
    // The work runs after the response (P0, 28 Nov): a large map took ~50 s,
    // and its result was only ever carried back by this one request. The page
    // follows the job with GET /api/nova/portable/import/:id instead. The slot
    // is held until the work ends.
    let background = false
    const r = await startImport(access.profileId, upload.bytes, {
      admit: importStorage(access), copy, mode,
      // The file's name as chosen (x-kivo-file-name, encoded), to tell maps apart later.
      fileName: (() => { try { return decodeURIComponent(req.headers.get("x-kivo-file-name") ?? "") || null } catch { return null } })(),
      background: (work: () => Promise<unknown>) => { background = true; after(async () => { try { await work() } finally { await slot.release() } }) },
    }).finally(() => { if (!background) void slot.release() })
    const status = r.ok ? (r.status === "running" ? 202 : 200) : r.reason === "storage" ? 413 : r.status === "refused" ? 422 : 500
    return NextResponse.json(r, { status, headers: { "cache-control": "no-store" } })
  } catch (err) {
    console.error("[nova/portable/import POST]", (err as Error).name)
    return noteFail(500, "failed", "The import stopped. Nothing was lost; try again and it continues where it stopped.")
  }
}
