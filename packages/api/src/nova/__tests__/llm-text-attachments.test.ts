import { CONTINUE_LINE, TEXT_ATTACHMENT_DIRECT, attachmentText, buildClaudeRequest, readClaudeMessage } from "../../services/llmProviders";
import { checkFiles, isPlainText } from "../product/workspace-generation";

jest.mock("../../services/openai.service", () => ({ generateOpenAIText: jest.fn() }));

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

describe("long text sent as a file (Dec 2026)", () => {
  it("is given to Claude as a text document, whole when it fits", () => {
    const req = buildClaudeRequest({ prompt: "Summarise it", attachments: [{ name: "Pasted text 1.txt", mimeType: "text/plain", data: b64("Deadlocks need four conditions.") }] }, "claude-haiku-5-5", "low");
    const first = (req.messages[0]!.content as Array<{ type: string; source?: { type: string; data: string } }>)[0]!;
    expect(first.type).toBe("document");
    expect(first.source?.type).toBe("text");
    expect(first.source?.data).toContain("Deadlocks need four conditions.");
  });

  it("is read through retrieval when it is long, and says what was left out", () => {
    const long = Array.from({ length: 60 }, (_, i) => `## Chapter ${i + 1}\n\n${`Chapter ${i + 1} text about topic${i}. `.repeat(120)}`).join("\n\n");
    const text = attachmentText({ name: "book.txt", mimeType: "text/plain", data: b64(long) }, "Explain chapter 42 topic41");
    expect(text.length).toBeLessThan(TEXT_ATTACHMENT_DIRECT + 2_000);
    expect(text).toContain("## Chapter 42");
    expect(text).toContain("left out");
  });

  it("accepts UTF-8 text in a message's files, and refuses binary", () => {
    expect(isPlainText(Buffer.from("नमस्ते, Nova"))).toBe(true);
    expect(isPlainText(Buffer.from([0x00, 0x01, 0x02]))).toBe(false);
    const ok = checkFiles([{ name: "Pasted text 1.txt", data: b64("hello") }]);
    expect(ok.ok && ok.files[0]!.mimeType).toBe("text/plain");
    expect(checkFiles([{ name: "x.bin", data: Buffer.from([0, 159, 146, 150]).toString("base64") }]).ok).toBe(false);
  });

  it("says a text reply stopped at its limit, never cuts it silently", () => {
    const msg = { model: "m", stop_reason: "max_tokens" as const, content: [{ type: "text" as const, text: "Part one" }] } as never;
    expect(readClaudeMessage(msg)).toBe(`Part one${CONTINUE_LINE}`);
    expect(() => readClaudeMessage(msg, { json: true })).toThrow();
  });
});
