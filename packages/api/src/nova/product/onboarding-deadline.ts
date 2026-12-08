// ─── The sign-up deadline, as a dated exam (onboarding v4, Dec 2026) ─────────
// "Any deadline?" is asked once, at sign-up, so the planner can put what is
// due first from day one. The answer lives in the account's onboarding
// answers; this puts it on the learner's Nova profile as a dated exam (the
// same record "my exam is on…" makes), once:
//   - right after onboarding, when the Nova profile already exists, and
//   - when the Nova profile is first made (setup.ts ensureSetupProfile).
// addExam itself refuses a duplicate (same date), a day in the past and a
// learner with no profile, so calling this twice changes nothing.

import { prisma } from "@repo/db/client";
import { addExam } from "./exams";
import { signupDeadlineIn } from "./onboarding-answers";

export { signupDeadlineIn };
import { webAccountOf } from "./learner-key";

export async function seedDeadlineFromSignup(platformChatId: string): Promise<"added" | "none" | "not_ready" | "skipped"> {
  const userId = webAccountOf(platformChatId);
  const row = userId
    ? await prisma.userProfile.findUnique({ where: { userId }, select: { onboardingAnswers: true } })
    : (await prisma.userProfile.findMany({ where: { telegramChatId: platformChatId }, select: { onboardingAnswers: true }, take: 2 })).at(0) ?? null;
  const said = signupDeadlineIn(row?.onboardingAnswers);
  if (!said) return "none";
  const r = await addExam(platformChatId, { title: said.title, subjectName: null, date: said.date, kind: said.kind });
  return r.status === "added" ? "added" : r.status === "not_ready" ? "not_ready" : "skipped";
}
