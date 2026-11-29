import { approvalNeeded, type Change } from "../changes";
import { scopeOfClient, trustFrom, trustKindOf, TRUST_DEFAULT } from "../trust";

jest.mock("@repo/db/client", () => ({ prisma: {} }));

const replace: Change = { op: "replace_note_body", noteId: "n", body: "x", baseUpdatedAt: "t" };
const del: Change = { op: "delete_note", noteId: "n" };
const rename: Change = { op: "rename_note", noteId: "n", title: "y" };
const removeTopic: Change = { op: "remove_topic", topicId: "t" };

describe("Kivo Connect trust", () => {
  test("defaults: edits allowed, deletes and restructures ask", () => {
    expect(TRUST_DEFAULT).toEqual({ note_edit: true, note_delete: false, restructure: false });
    expect(approvalNeeded([replace], TRUST_DEFAULT).needed).toBe(false);
    expect(approvalNeeded([del], TRUST_DEFAULT).needed).toBe(true);
    expect(approvalNeeded([rename], TRUST_DEFAULT).needed).toBe(true);
  });
  test("with no trust given, the old rules hold", () => {
    expect(approvalNeeded([replace]).needed).toBe(true);
  });
  test("deleting a topic always asks, whatever is allowed", () => {
    expect(trustKindOf("remove_topic")).toBeNull();
    expect(approvalNeeded([removeTopic], { note_edit: true, note_delete: true, restructure: true }).needed).toBe(true);
  });
  test("more than 10 items always asks", () => {
    const many = Array.from({ length: 11 }, (_, i): Change => ({ op: "edit_note_text", noteId: `n${i}`, edits: [{ find: "a", replace: "b" }], baseUpdatedAt: "t" }));
    expect(approvalNeeded(many, { note_edit: true, note_delete: true, restructure: true }).needed).toBe(true);
    expect(approvalNeeded(many.slice(0, 10), TRUST_DEFAULT).needed).toBe(false);
  });
  test("an assistant's own setting wins over all assistants", () => {
    const rows = [{ scope: "all", action: "note_delete", allow: true }, { scope: "claude", action: "note_delete", allow: false }];
    expect(trustFrom(rows, "claude").note_delete).toBe(false);
    expect(trustFrom(rows, "chatgpt").note_delete).toBe(true);
  });
  test("assistant from its client name", () => {
    expect(scopeOfClient("Claude")).toBe("claude");
    expect(scopeOfClient("ChatGPT")).toBe("chatgpt");
    expect(scopeOfClient("Cursor")).toBe("other");
  });
});
