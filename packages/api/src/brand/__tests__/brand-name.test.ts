// The product is Kio (rebrand, Dec 2026). This test fails on the old name,
// "Kivo", anywhere in the product's source except the places listed below,
// each kept on purpose. Identifiers that keep old data and old clients
// working (kivo.archive/1, kivo-image:, kivo_user_id, KIVO_CONNECT_ORIGIN, …)
// are lower-case or joined words and are not what this checks: they are
// listed with their reasons in docs/rebrand/COMPATIBILITY.md.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..", "..", "..", "..", "..");
const SCAN = ["apps/web", "apps/api", "apps/extension/src", "apps/extension/store", "packages/api/src", "packages/db/prisma"];
const SKIP_DIRS = new Set(["node_modules", ".next", "generated", "dist", "build", ".turbo"]);
const TEXT = /\.(ts|tsx|js|mjs|cjs|jsx|json|md|html|css|prisma|txt)$/;

// The old name as a word on its own (not part of kivo-image:, thekivo.in, KivoLogo, …).
const OLD_NAME = /(?<![\w.\-/@])Kivo(?![\w-])/g;

// Where the old name is said on purpose, and why.
const ALLOWED: Record<string, string> = {
  "apps/web/components/legal/to-confirm.ts": "FORMER_NAME: each legal page says once that Kio was called Kivo",
  "apps/web/app/(legal)/terms/2026-11-23/page.tsx": "the Terms as published before the rebrand, kept unchanged",
  "apps/web/app/(legal)/privacy/2026-11-23/page.tsx": "the Privacy Policy as published before the rebrand, kept unchanged",
  "apps/web/app/(dashboard)/creature/page.tsx": "\"Kivo\" was the creature's default name; activity text still matches it",
  "apps/api/lib/connect/mcp.ts": "tells ChatGPT and Claude the old name, so they say Kio",
  "packages/api/src/portable/format-names.ts": "explains the old and new spellings of the file formats",
  "packages/api/src/portable/kivo-archive.ts": "explains why both spellings of a file are read",
  "packages/api/src/portable/__tests__/format-names.test.ts": "tests both spellings",
  "packages/api/src/brand/__tests__/brand-name.test.ts": "this test",
};

function files(dir: string): string[] {
  const out: string[] = [];
  let entries: string[];
  try { entries = readdirSync(dir); } catch { return out; }
  for (const name of entries) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...files(full));
    else if (TEXT.test(name) && st.size < 2_000_000) out.push(full);
  }
  return out;
}

describe("the product's name is Kio", () => {
  const all = SCAN.flatMap(d => files(join(ROOT, d)));

  it("finds the source it is meant to check", () => {
    expect(all.length).toBeGreaterThan(500);
  });

  it("says Kivo only where it is kept on purpose", () => {
    const found: string[] = [];
    for (const f of all) {
      const rel = relative(ROOT, f).split("\\").join("/");
      if (ALLOWED[rel]) continue;
      const text = readFileSync(f, "utf8");
      text.split("\n").forEach((line, i) => { if (OLD_NAME.test(line)) found.push(`${rel}:${i + 1}: ${line.trim().slice(0, 120)}`); OLD_NAME.lastIndex = 0; });
    }
    expect(found).toEqual([]);
  });

  it("every allowed file still exists and still needs its exception", () => {
    for (const rel of Object.keys(ALLOWED)) {
      const text = readFileSync(join(ROOT, rel), "utf8");
      expect({ rel, mentions: OLD_NAME.test(text) }).toEqual({ rel, mentions: true });
      OLD_NAME.lastIndex = 0;
    }
  });
});
