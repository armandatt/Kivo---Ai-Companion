// ─── Tutor quick checks, logged (1 Dec) ──────────────────────────────────────
// The only writer of NovaTutorCheck: one row each time the Tutor checks an
// answer to its own question (Quiz me, a practice question, a check), with
// the note's topic and how it went. Logged only: memory strength, mastery
// and the review schedule do not read it. It is a record kept so that real
// evidence can later sit beside the learner's own "How did it go?", by a
// decision made then. A failed write never fails the answer.

import { prisma } from "@repo/db/client";
import type { TutorResult } from "./note-tutor.types";

export type TutorCheckOrigin = "quiz_me" | "practice" | "check" | "note_quiz";
export const TUTOR_CHECK_ORIGINS: readonly TutorCheckOrigin[] = ["quiz_me", "practice", "check"];

export async function recordTutorCheck(profileId: string, check: {
  noteId: string | null; subjectId: string | null; topicName: string | null; origin: TutorCheckOrigin; question: string; result: TutorResult;
}): Promise<void> {
  try {
    // The topic, when the note's subject has one of that name (as sessions are matched).
    const topic = check.subjectId && check.topicName
      ? await prisma.novaTopicMastery.findFirst({ where: { subjectId: check.subjectId, name: { equals: check.topicName, mode: "insensitive" }, subject: { profileId }, archivedAt: null }, select: { id: true } })
      : null;
    await prisma.novaTutorCheck.create({ data: {
      profileId, noteId: check.noteId, subjectId: check.subjectId, topicName: check.topicName, topicId: topic?.id ?? null,
      origin: check.origin, question: check.question.slice(0, 2_000), result: check.result, correct: check.result === "correct",
    } });
  } catch (err) {
    console.error(JSON.stringify({ layer: "nova_tutor_check", event: "write_failed", error: (err as Error)?.name ?? "error" }));
  }
}
