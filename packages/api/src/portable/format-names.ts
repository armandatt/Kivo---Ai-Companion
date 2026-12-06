// ─── The portable formats' names, old and new (Kivo → Kio, Dec 2026) ─────────
// A file says what it is with these names (manifest.json, graph.json,
// note.json). Files made before the rebrand say kivo.*; new files say what
// WRITE says. Every reader accepts both spellings and turns the other one
// into the written one as soon as it is parsed, so nothing after that has to
// know there were two. Old files are accepted for ever (docs/rebrand/COMPATIBILITY.md).
//
// "kivo.map/1" has only one spelling: nothing has written it since 25 Nov.

const KIO = { archive: "kio.archive/1", mapV2: "kio.map/2", note: "kio.note/1" } as const;
const KIVO = { archive: "kivo.archive/1", mapV2: "kivo.map/2", note: "kivo.note/1" } as const;

/** The names new files carry. */
export const WRITE = KIO;
/** The other spelling of the same formats: read, never written. */
const OTHER = KIVO;

export const MAP_FORMAT_V1_NAME = "kivo.map/1";

const TO_WRITTEN: Record<string, string> = {
  [OTHER.archive]: WRITE.archive,
  [OTHER.mapV2]: WRITE.mapV2,
  [OTHER.note]: WRITE.note,
};

/** A format name as this server writes it: the other spelling becomes the written one; anything else is returned as it is. */
export function writtenName<T>(name: T): T | string {
  return typeof name === "string" && Object.prototype.hasOwnProperty.call(TO_WRITTEN, name) ? TO_WRITTEN[name]! : name;
}

/** Both spellings, for tests and messages. */
export const FORMAT_SPELLINGS = { kio: KIO, kivo: KIVO } as const;
