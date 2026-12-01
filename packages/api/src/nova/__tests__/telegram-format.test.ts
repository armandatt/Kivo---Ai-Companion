// Nova's Markdown as Telegram HTML (Tutor v2): the same samples the web
// renderer is held to (tests/fixtures/markdown/samples.json), snapshotted,
// plus the rules: only Telegram's tags, everything else escaped, LaTeX as
// Unicode, a diagram left out with a line, long replies split cleanly.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { htmlToText, markdownToTelegramHtml, splitForTelegram, texToText } from "../telegram/telegram-format";

const samples = JSON.parse(readFileSync(join(__dirname, "../../../tests/fixtures/markdown/samples.json"), "utf8")) as Record<string, string>;
const ALLOWED = ["b", "i", "code", "pre", "a", "blockquote"];
const tagsIn = (html: string) => { const out: string[] = []; let i = html.indexOf("<"); while (i !== -1) { const end = html.indexOf(">", i); out.push(html.slice(i + 1, end).split(" ")[0]!.split("/").join("")); i = html.indexOf("<", end); } return out; };

describe("Markdown as Telegram HTML", () => {
  for (const [name, text] of Object.entries(samples)) {
    it(`converts: ${name}`, () => {
      const html = markdownToTelegramHtml(text, { diagramLink: "https://www.thekivo.in/notes" });
      expect(html).toMatchSnapshot();
      for (const t of tagsIn(html)) expect(ALLOWED).toContain(t);
    });
  }

  it("bold, code, lists, a table as rows, a diagram as a line", () => {
    expect(markdownToTelegramHtml(samples.concept!)).toContain("<b>deadlock</b>");
    expect(markdownToTelegramHtml(samples.concept!)).toContain("• <b>Mutual exclusion</b>: one holder at a time");
    expect(markdownToTelegramHtml(samples.table!)).toContain("• <b>Holds</b> — Mutex: one owner · Semaphore: a count");
    expect(markdownToTelegramHtml(samples.code!)).toContain('<pre><code class="language-python">def search(a, x):');
    expect(markdownToTelegramHtml(samples.code!)).toContain("a[mid] &lt; x");
    expect(markdownToTelegramHtml(samples.nested!)).toContain("    ◦ build the wait-for graph");
    expect(markdownToTelegramHtml(samples.mermaid!)).not.toContain("SYN-ACK");
    expect(markdownToTelegramHtml(samples.mermaid!)).toContain("see it on Kivo");
  });

  it("nothing the model writes becomes markup", () => {
    const html = markdownToTelegramHtml(samples.escape!);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(markdownToTelegramHtml("[click](javascript:alert(1))")).not.toContain("<a");
    expect(markdownToTelegramHtml("5 * 3 * 2 and a_b_c")).toBe("5 * 3 * 2 and a_b_c");
    expect(markdownToTelegramHtml("Costs $5 and $10 today")).toBe("Costs $5 and $10 today");
  });

  it("LaTeX reads as text", () => {
    expect(texToText("x^2 + y^{n}")).toBe("x² + yⁿ");
    expect(texToText("\\sqrt{n}")).toBe("√n");
    expect(texToText("O(n \\log n)")).toBe("O(n log n)");
    expect(texToText("\\frac{FV}{(1+r)^n}")).toBe("FV/(1+r)ⁿ");
    expect(texToText("a_{i} \\leq b_2")).toBe("aᵢ ≤ b₂");
    expect(texToText("\\text{rate} \\times 100\\%")).toBe("rate × 100%");
  });

  it("a long reply is split at paragraph boundaries, every part under the limit with its tags closed", () => {
    const para = "**Point.** " + "word ".repeat(150);
    const md = Array.from({ length: 12 }, () => para).join("\n\n") + "\n\n```python\n" + Array.from({ length: 400 }, (_, i) => `x${i} = ${i}`).join("\n") + "\n```";
    const parts = splitForTelegram(markdownToTelegramHtml(md), 4000);
    expect(parts.length).toBeGreaterThan(2);
    for (const p of parts) {
      expect(p.length).toBeLessThanOrEqual(4000);
      for (const t of ["b", "pre", "code"]) expect(p.split(`<${t}`).length).toBe(p.split(`</${t}>`).length);
    }
    expect(parts.join("\n")).toContain("x399 = 399");
    expect(splitForTelegram("short")).toEqual(["short"]);
  });

  it("a part Telegram refuses as HTML can go as plain text", () => {
    expect(htmlToText("<b>a &lt; b</b> &amp; c")).toBe("a < b & c");
  });
});
