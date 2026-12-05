import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { createHash } from "node:crypto";
import { FORMAT_SPELLINGS, WRITE, writtenName } from "../format-names";
import { packArchive, sniffPackageType, unpackArchive } from "../kivo-archive";
import { buildPackage, MAP_FORMAT_V2 } from "../map-package";
import { buildNotePackage, NOTE_FORMAT, packNote, unpackNote } from "../note-package";
import { png } from "./fixtures";

// Kivo → Kio (Dec 2026): files say kivo.* or kio.*. A reader accepts both
// spellings for ever; a writer writes WRITE's. These tests take a file this
// server wrote and re-spell its format names the other way (checksums
// recomputed, as a real file of that spelling would have them).

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const OTHER: Record<keyof typeof WRITE, string> = (WRITE.archive as string) === FORMAT_SPELLINGS.kio.archive ? FORMAT_SPELLINGS.kivo : FORMAT_SPELLINGS.kio;

function respell(bytes: Uint8Array, from: Record<string, string>, to: Record<string, string>): Uint8Array {
  const files = unzipSync(bytes);
  const swap = (text: string) => Object.keys(from).reduce((t, k) => t.split(`"${from[k]}"`).join(`"${to[k]}"`), text);
  for (const name of ["graph.json", "note.json"]) if (files[name]) files[name] = strToU8(swap(strFromU8(files[name]!)));
  const manifest = JSON.parse(swap(strFromU8(files["manifest.json"]!)));
  manifest.files = manifest.files.map((e: { path: string }) => ({ ...e, bytes: files[e.path]!.length, sha256: sha(files[e.path]!) }));
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  return zipSync(files);
}

const map = () => buildPackage({
  rootSubjectIds: ["S1"], format: MAP_FORMAT_V2,
  subjects: [{ id: "S1", name: "Algorithms", parentId: null }],
  topics: [{ id: "T1", subjectId: "S1", name: "Graphs", parentId: null, kind: null, position: 0, archived: false }],
  notes: [{ id: "N1", title: "BFS", body: "# BFS\nQueue.", subjectId: "S1", topicName: "Graphs" }],
  resources: [], title: "Algorithms", description: null, license: "cc-by-4.0",
  attribution: { creator: "Asha", source: null, packageId: null, exportedAt: null }, privateNotesLeftOut: 0,
}).pkg;

const note = () => buildNotePackage({
  title: "Dijkstra", subjectName: "Algorithms", topicName: "Graphs", source: null, creator: "Asha", now: new Date("2026-12-06T00:00:00Z"),
  body: "# Dijkstra\n![g](kivo-image:img-1)\n", images: [{ id: "img-1", mimeType: "image/png", width: 40, height: 30, bytes: png(40, 30, 2), sourceUrl: null, sourceTitle: null, page: null }], files: [],
});

describe("portable format names: Kivo and Kio spellings", () => {
  it("names the other spelling as the written one, and leaves everything else alone", () => {
    expect(writtenName(OTHER.archive)).toBe(WRITE.archive);
    expect(writtenName(OTHER.mapV2)).toBe(WRITE.mapV2);
    expect(writtenName(OTHER.note)).toBe(WRITE.note);
    expect(writtenName(WRITE.mapV2)).toBe(WRITE.mapV2);
    expect(writtenName("kivo.map/1")).toBe("kivo.map/1");
    expect(writtenName("other.map/9")).toBe("other.map/9");
    expect(writtenName(undefined)).toBeUndefined();
  });

  it("writes one spelling everywhere in a map file", () => {
    const files = unzipSync(packArchive(map()).bytes);
    const manifest = JSON.parse(strFromU8(files["manifest.json"]!));
    expect(manifest).toMatchObject({ format: WRITE.archive, contentFormat: WRITE.mapV2, mapFormat: WRITE.mapV2 });
    expect(JSON.parse(strFromU8(files["graph.json"]!)).format).toBe(WRITE.mapV2);
  });

  it("opens a map file spelled the other way, as the same map", () => {
    const written = packArchive(map()).bytes;
    const other = respell(written, WRITE, OTHER);
    expect(strFromU8(unzipSync(other)["manifest.json"]!)).toContain(OTHER.archive);
    const a = unpackArchive(written), b = unpackArchive(other);
    if (!a.ok || !b.ok) throw new Error(`unpack failed: ${!a.ok ? a.reason : ""} ${!b.ok ? b.reason : ""}`);
    expect(b.pkg).toEqual(a.pkg);
    expect(b.manifest.contentFormat).toBe(WRITE.mapV2);
    expect(sniffPackageType(other)).toBe("map");
  });

  it("opens a note file spelled the other way, as the same note", () => {
    const { pkg, assetData } = note();
    const written = packNote(pkg, assetData);
    const other = respell(written, WRITE, OTHER);
    const a = unpackNote(written), b = unpackNote(other);
    if (!a.ok || !b.ok) throw new Error(`unpack failed: ${!a.ok ? a.reason : ""} ${!b.ok ? b.reason : ""}`);
    expect(b.pkg).toEqual(a.pkg);
    expect(b.pkg.format).toBe(NOTE_FORMAT);
    expect(sniffPackageType(other)).toBe("note");
  });

  it("still refuses a file whose graph and manifest disagree, whichever the spelling", () => {
    const files = unzipSync(packArchive(map()).bytes);
    files["graph.json"] = strToU8(strFromU8(files["graph.json"]!).replace(`"${WRITE.mapV2}"`, `"kivo.map/1"`));
    const manifest = JSON.parse(strFromU8(files["manifest.json"]!));
    manifest.files = manifest.files.map((e: { path: string }) => ({ ...e, bytes: files[e.path]!.length, sha256: sha(files[e.path]!) }));
    files["manifest.json"] = strToU8(JSON.stringify(manifest));
    const out = unpackArchive(zipSync(files));
    expect(out.ok).toBe(false);
  });
});
