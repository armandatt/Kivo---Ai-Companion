// ─── Nova's Markdown, as Telegram can show it (Tutor v2, Dec 2026) ──────────
// Nova writes Markdown (NovaMarkdown draws it on the web). Telegram shows a
// small set of HTML tags, so the same text is turned into that: bold,
// italic, code, links and quotes kept; headings bold; lists with bullets;
// a table as one line per row ("• Row — Col: value · Col: value"); LaTeX as
// readable Unicode (x², √n, O(n log n)); a diagram left out with a line
// saying it is on Kivo. Everything else is escaped text, so nothing the
// model writes becomes markup Telegram would refuse.
//
// splitForTelegram cuts a long reply at paragraph, then line, boundaries
// (a code block too long for one message becomes several), each part under
// Telegram's limit and each with its tags closed.
//
// Pure, no imports. Held by telegram-format.test.ts (the same samples as
// the web renderer, tests/fixtures/markdown/samples.json).

export const TELEGRAM_TEXT_MAX = 4_000;   // Telegram's limit is 4,096

export const escapeHtml = (s: string) => s.split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;");

// ── LaTeX as text ────────────────────────────────────────────────────────────

const SYMBOLS: Array<[string, string]> = [
  ["\\times", "×"], ["\\cdot", "·"], ["\\div", "÷"], ["\\pm", "±"], ["\\leq", "≤"], ["\\geq", "≥"], ["\\le", "≤"], ["\\ge", "≥"],
  ["\\neq", "≠"], ["\\ne", "≠"], ["\\approx", "≈"], ["\\equiv", "≡"], ["\\infty", "∞"], ["\\rightarrow", "→"], ["\\to", "→"],
  ["\\leftarrow", "←"], ["\\Rightarrow", "⇒"], ["\\iff", "⇔"], ["\\in", "∈"], ["\\notin", "∉"], ["\\subseteq", "⊆"], ["\\subset", "⊂"],
  ["\\cup", "∪"], ["\\cap", "∩"], ["\\forall", "∀"], ["\\exists", "∃"], ["\\sum", "Σ"], ["\\prod", "Π"], ["\\int", "∫"],
  ["\\partial", "∂"], ["\\nabla", "∇"], ["\\alpha", "α"], ["\\beta", "β"], ["\\gamma", "γ"], ["\\delta", "δ"], ["\\Delta", "Δ"],
  ["\\epsilon", "ε"], ["\\theta", "θ"], ["\\lambda", "λ"], ["\\mu", "μ"], ["\\pi", "π"], ["\\sigma", "σ"], ["\\Sigma", "Σ"],
  ["\\phi", "φ"], ["\\omega", "ω"], ["\\Omega", "Ω"], ["\\rho", "ρ"], ["\\tau", "τ"], ["\\eta", "η"], ["\\log", "log"], ["\\ln", "ln"],
  ["\\sin", "sin"], ["\\cos", "cos"], ["\\tan", "tan"], ["\\max", "max"], ["\\min", "min"], ["\\lim", "lim"], ["\\ldots", "…"],
  ["\\dots", "…"], ["\\cdots", "⋯"], ["\\quad", " "], ["\\,", " "], ["\\;", " "], ["\\!", ""], ["\\left", ""], ["\\right", ""],
  ["\\%", "%"], ["\\$", "$"], ["\\{", "{"], ["\\}", "}"],
];
const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "n": "ⁿ", "i": "ⁱ", "(": "⁽", ")": "⁾" };
const SUB: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "i": "ᵢ", "j": "ⱼ", "n": "ₙ", "(": "₍", ")": "₎" };

// The {…} group starting at i (s[i] === "{"), and where it ends.
function group(s: string, i: number): { body: string; end: number } {
  if (s[i] !== "{") return { body: s[i] ?? "", end: i + 1 };
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "{") depth++;
    else if (s[j] === "}") { depth--; if (depth === 0) return { body: s.slice(i + 1, j), end: j + 1 }; }
  }
  return { body: s.slice(i + 1), end: s.length };
}
const script = (body: string, map: Record<string, string>, mark: string) =>
  [...body].every(c => map[c]) ? [...body].map(c => map[c]).join("") : `${mark}(${body})`;

export function texToText(tex: string): string {
  let s = tex.trim();
  // Structures first, innermost by repetition.
  for (let guard = 0; guard < 20; guard++) {
    const before = s;
    for (const cmd of ["\\text", "\\mathrm", "\\mathbf", "\\textbf", "\\mathit", "\\operatorname", "\\mbox"]) {
      const at = s.indexOf(`${cmd}{`);
      if (at !== -1) { const g = group(s, at + cmd.length); s = s.slice(0, at) + g.body + s.slice(g.end); }
    }
    const f = s.indexOf("\\frac{") !== -1 ? s.indexOf("\\frac{") : s.indexOf("\\dfrac{");
    if (f !== -1) {
      const len = s.startsWith("\\dfrac", f) ? 6 : 5;
      const a = group(s, f + len), b = group(s, a.end);
      const wrap = (x: string) => (x.length > 1 && !x.startsWith("(") && [...x].some(c => " +-×·".includes(c)) ? `(${x})` : x);
      s = `${s.slice(0, f)}${wrap(a.body)}/${wrap(b.body)}${s.slice(b.end)}`;
    }
    const r = s.indexOf("\\sqrt");
    if (r !== -1) {
      const g = group(s, r + 5);
      s = `${s.slice(0, r)}√${g.body.length > 1 ? `(${g.body})` : g.body}${s.slice(g.end)}`;
    }
    if (s === before) break;
  }
  for (const [k, v] of SYMBOLS) s = s.split(`${k} `).join(`${v} `).split(k).join(v);
  // Superscripts and subscripts.
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "^" || c === "_") {
      const g = group(s, i + 1);
      out += script(g.body, c === "^" ? SUP : SUB, c);
      i = g.end - 1;
      continue;
    }
    out += c;
  }
  return out.split("{").join("").split("}").join("").split("\\").join("").split("  ").join(" ").trim();
}

// ── Inside a line ────────────────────────────────────────────────────────────

const isWordChar = (c: string | undefined) => !!c && c.trim() !== "" && !"*_`$[]()".includes(c);

export function inlineToHtml(text: string): string {
  let out = "";
  let i = 0;
  const find = (mark: string, from: number) => text.indexOf(mark, from);
  while (i < text.length) {
    const c = text[i]!;
    if (c === "`") {
      const end = find("`", i + 1);
      if (end > i) { out += `<code>${escapeHtml(text.slice(i + 1, end))}</code>`; i = end + 1; continue; }
    }
    if (c === "$" && text[i + 1] === "$") {
      const end = find("$$", i + 2);
      if (end > i) { out += escapeHtml(texToText(text.slice(i + 2, end))); i = end + 2; continue; }
    }
    const after = text[i + 1] ?? " ";
    if (c === "$" && after.trim() !== "" && !(after >= "0" && after <= "9")) {
      const end = find("$", i + 1);
      if (end > i + 1 && text[end - 1] !== " ") { out += escapeHtml(texToText(text.slice(i + 1, end))); i = end + 1; continue; }
    }
    if (c === "*" && text[i + 1] === "*") {
      const end = find("**", i + 2);
      if (end > i + 2) { out += `<b>${inlineToHtml(text.slice(i + 2, end))}</b>`; i = end + 2; continue; }
    }
    if (c === "*" && isWordChar(text[i + 1]) && !isWordChar(text[i - 1])) {
      const end = find("*", i + 1);
      if (end > i + 1 && isWordChar(text[end - 1]) && !isWordChar(text[end + 1])) { out += `<i>${inlineToHtml(text.slice(i + 1, end))}</i>`; i = end + 1; continue; }
    }
    if (c === "[") {
      const mid = find("](", i + 1);
      const end = mid === -1 ? -1 : find(")", mid + 2);
      const href = end === -1 ? "" : text.slice(mid + 2, end).trim();
      if (end !== -1 && !text.slice(i + 1, mid).includes("[") && (href.startsWith("https://") || href.startsWith("http://"))) {
        out += `<a href="${escapeHtml(href).split('"').join("&quot;")}">${inlineToHtml(text.slice(i + 1, mid))}</a>`;
        i = end + 1;
        continue;
      }
    }
    out += escapeHtml(c);
    i++;
  }
  return out;
}

// ── Blocks ───────────────────────────────────────────────────────────────────

const cells = (row: string) => { let t = row.trim(); if (t.startsWith("|")) t = t.slice(1); if (t.endsWith("|")) t = t.slice(0, -1); return t.split("|").map(x => x.trim()); };
const isSeparator = (row: string) => cells(row).every(c => c.length > 0 && [...c].every(ch => "-: ".includes(ch)));

export function markdownToTelegramHtml(md: string, options: { diagramLink?: string | null } = {}): string {
  const lines = md.split("\r\n").join("\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    const t = raw.trim();
    if (t.startsWith("```")) {
      const lang = t.slice(3).trim().split(" ")[0]!.toLowerCase();
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith("```")) code.push(lines[i++]!);
      if (lang === "mermaid") out.push(options.diagramLink ? `<i>📊 A diagram goes with this: <a href="${escapeHtml(options.diagramLink)}">see it on Kivo</a>.</i>` : "<i>📊 A diagram goes with this; see it on Kivo.</i>");
      else out.push(`<pre><code${lang ? ` class="language-${escapeHtml(lang)}"` : ""}>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (t === "$$" || (t.startsWith("$$") && t.endsWith("$$") && t.length > 4)) {
      let tex = t.length > 4 ? t.slice(2, -2) : "";
      if (t === "$$") { const body: string[] = []; i++; while (i < lines.length && lines[i]!.trim() !== "$$") body.push(lines[i++]!); tex = body.join(" "); }
      out.push(`    ${escapeHtml(texToText(tex))}`);
      continue;
    }
    if (t.startsWith("|") && i + 1 < lines.length && isSeparator(lines[i + 1]!)) {
      const head = cells(raw);
      i += 2;
      const rows: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith("|")) rows.push(lines[i++]!);
      i--;
      for (const r of rows) {
        const c = cells(r);
        const rest = c.slice(1).map((v, j) => `${head[j + 1] ? `${inlineToHtml(head[j + 1]!)}: ` : ""}${inlineToHtml(v)}`).join(" · ");
        out.push(`• <b>${inlineToHtml(c[0] ?? "")}</b>${rest ? ` — ${rest}` : ""}`);
      }
      continue;
    }
    let h = 0;
    while (t[h] === "#") h++;
    if (h >= 1 && h <= 6 && t[h] === " ") { out.push(`<b>${inlineToHtml(t.slice(h + 1))}</b>`); continue; }
    if (t.length >= 3 && [...t].every(c => c === "-" || c === "*" || c === "_")) { out.push("———"); continue; }
    if (t.startsWith(">")) {
      const quoted: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith(">")) {
        let q = lines[i++]!.trim().slice(1).trim();
        if (q.startsWith("[!")) { const close = q.indexOf("]"); q = close === -1 ? q : `<b>${inlineToHtml(q.slice(close + 1).trim() || q.slice(2, close))}</b>`; quoted.push(q); continue; }
        quoted.push(inlineToHtml(q));
      }
      i--;
      out.push(`<blockquote>${quoted.join("\n")}</blockquote>`);
      continue;
    }
    const indent = raw.length - raw.trimStart().length;
    if (t.startsWith("- ") || t.startsWith("* ") || t.startsWith("+ ")) {
      out.push(`${indent >= 2 ? "    ◦ " : "• "}${inlineToHtml(t.slice(2))}`);
      continue;
    }
    let n = 0;
    while (t[n] !== undefined && t[n]! >= "0" && t[n]! <= "9") n++;
    if (n > 0 && (t[n] === "." || t[n] === ")") && t[n + 1] === " ") { out.push(`${indent >= 2 ? "    " : ""}${t.slice(0, n)}. ${inlineToHtml(t.slice(n + 2))}`); continue; }
    out.push(inlineToHtml(t));
  }
  // At most one blank line between blocks.
  return out.join("\n").split("\n\n\n").join("\n\n").trim();
}

// ── Long replies ─────────────────────────────────────────────────────────────

// Text with the tags taken out (for a part Telegram refused as HTML).
export function htmlToText(html: string): string {
  let out = "", inTag = false;
  for (const c of html) { if (c === "<") inTag = true; else if (c === ">") inTag = false; else if (!inTag) out += c; }
  return out.split("&lt;").join("<").split("&gt;").join(">").split("&quot;").join('"').split("&amp;").join("&");
}

export function splitForTelegram(html: string, max = TELEGRAM_TEXT_MAX): string[] {
  if (html.length <= max) return [html];
  // Paragraphs, never cut inside a <pre> or <blockquote>.
  const units: string[] = [];
  let cur: string[] = [];
  let open: "pre" | "blockquote" | null = null;
  for (const line of html.split("\n")) {
    cur.push(line);
    if (!open) open = line.includes("<pre>") && !line.includes("</pre>") ? "pre" : line.includes("<blockquote>") && !line.includes("</blockquote>") ? "blockquote" : null;
    else if (line.includes(`</${open}>`)) open = null;
    if (!open && line === "") { units.push(cur.join("\n")); cur = []; }
  }
  if (cur.length) units.push(cur.join("\n"));
  // A unit longer than a message: by lines; a code block re-opened in each part.
  const pieces: string[] = [];
  for (const u of units) {
    if (u.length <= max) { pieces.push(u); continue; }
    const pre = u.startsWith("<pre>");
    const head = pre ? u.slice(0, u.indexOf(">", u.indexOf("<code")) + 1) : "";
    const tail = pre ? "</code></pre>" : "";
    const body = pre ? u.slice(head.length, u.length - tail.length) : u;
    let part = "";
    for (const line of body.split("\n")) {
      const room = max - head.length - tail.length - 1;
      for (let at = 0; at < Math.max(1, line.length); at += room) {
        const bit = line.slice(at, at + room);
        if (part && part.length + 1 + bit.length > room) { pieces.push(`${head}${part}${tail}`); part = ""; }
        part = part ? `${part}\n${bit}` : bit;
      }
    }
    if (part) pieces.push(`${head}${part}${tail}`);
  }
  const out: string[] = [];
  let msg = "";
  for (const p of pieces) {
    if (msg && msg.length + 1 + p.length > max) { out.push(msg.trimEnd()); msg = ""; }
    msg = msg ? `${msg}\n${p}` : p;
  }
  if (msg.trim()) out.push(msg.trimEnd());
  return out;
}
