// ─── Kivo Connect: what an assistant may change without asking (29 Nov) ──────
// The learner's own choice, per kind of change, for all assistants or one
// (Claude, ChatGPT, other). Only this file reads or writes NovaConnectTrust.
//
//   note_edit    replace or edit a note's text   default: allow (a version
//                                                is saved first; Undo on Kivo)
//   note_delete  delete a note                   default: ask (it goes to
//                                                Recently deleted, 30 days)
//   restructure  move, rename or refile notes,   default: ask
//                topics and subjects
//
// Never configurable: more than BULK_MAX items in one request always asks,
// and so does deleting a subject or a topic. Nothing an assistant does deletes
// for good: a deleted note is in Recently deleted.

import { prisma } from "@repo/db/client";

export const TRUST_KINDS = ["note_edit", "note_delete", "restructure"] as const;
export type TrustKind = typeof TRUST_KINDS[number];
export type Trust = Record<TrustKind, boolean>;
export const TRUST_DEFAULT: Trust = { note_edit: true, note_delete: false, restructure: false };
export const TRUST_SCOPES = ["all", "claude", "chatgpt", "other"] as const;
export type TrustScope = typeof TRUST_SCOPES[number];

// Which assistant a client is, from the name it registered with.
export function scopeOfClient(name: string): Exclude<TrustScope, "all"> {
  const n = name.toLowerCase();
  return n.includes("claude") || n.includes("anthropic") ? "claude" : n.includes("chatgpt") || n.includes("openai") ? "chatgpt" : "other";
}

// The kind of a change for trust; null: always asks or never asks.
export function trustKindOf(op: string): TrustKind | null {
  if (op === "replace_note_body" || op === "edit_note_text") return "note_edit";
  if (op === "delete_note") return "note_delete";
  if (["rename_note", "file_note", "rename_topic", "rename_subject", "move_topic", "move_subject"].includes(op)) return "restructure";
  return null;
}

// Pure: stored rows to the trust in effect for one assistant. Its own row
// wins over "all", which wins over the default.
export function trustFrom(rows: Array<{ scope: string; action: string; allow: boolean }>, scope: string): Trust {
  const t = { ...TRUST_DEFAULT };
  for (const k of TRUST_KINDS) {
    const all = rows.find(r => r.scope === "all" && r.action === k);
    const own = rows.find(r => r.scope === scope && r.action === k);
    if (all) t[k] = all.allow;
    if (own) t[k] = own.allow;
  }
  return t;
}

export async function loadTrust(userId: string, clientName: string): Promise<Trust> {
  const rows = await prisma.novaConnectTrust.findMany({ where: { userId }, select: { scope: true, action: true, allow: true } });
  return trustFrom(rows, scopeOfClient(clientName));
}

// For the AI Assistants page: every scope's settings and whether each is its own or inherited.
export async function trustSettings(userId: string): Promise<{ scopes: Record<TrustScope, Trust>; own: Array<{ scope: string; action: string; allow: boolean }> }> {
  const rows = await prisma.novaConnectTrust.findMany({ where: { userId }, select: { scope: true, action: true, allow: true } });
  const scopes = Object.fromEntries(TRUST_SCOPES.map(s => [s, trustFrom(rows, s)])) as Record<TrustScope, Trust>;
  return { scopes, own: rows };
}

// allow null: back to inheriting (the row goes).
export async function setTrust(userId: string, scope: unknown, action: unknown, allow: boolean | null): Promise<boolean> {
  if (!TRUST_SCOPES.includes(scope as TrustScope) || !TRUST_KINDS.includes(action as TrustKind)) return false;
  const where = { userId_scope_action: { userId, scope: scope as string, action: action as string } };
  if (allow === null) { await prisma.novaConnectTrust.deleteMany({ where: { userId, scope: scope as string, action: action as string } }); return true; }
  await prisma.novaConnectTrust.upsert({ where, create: { userId, scope: scope as string, action: action as string, allow }, update: { allow } });
  return true;
}
