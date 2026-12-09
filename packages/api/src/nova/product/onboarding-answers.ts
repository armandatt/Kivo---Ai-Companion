// ─── Web onboarding: what the quiz sends, checked ─────────────────────────────
// v3 (the current page) is checkOnboardingV3, at the end of this file. v2 is
// kept below, unchanged, for a page loaded before v3 shipped: the server
// still accepts it, through the same once-only write.
//
// v2 had five steps, each kept because something read its answer:
//
//   1. audience       → learningContexts (vocabulary, templates, a context line)
//   2. first focus    → template order, the setup page's first step, a context
//                       line, and the sign-up goal seeded into Nova's goals
//   3. accountability → UserProfile.accountabilityStyle (register: wording tone)
//      style (3 q.)   → PersonalityAssessment kivo-style-v2 (wording lines)
//   4. companion name → UserProfile.creatureName (a display name only)
//
// The browser's timezone travels with it unasked (the proactive tick and
// every "today" need one). Nothing else is accepted.
//
// Pure: imports only other pure modules, so the web app can use it.

import { AUDIENCES, checkFirstFocus, type Audience, type FirstFocus } from "./first-focus";
import { validateStyleAnswers, type StyleAnswers } from "../../personality/style-items";
import {
  OBSTACLES, OBSTACLE_LABELS, TELEGRAM_ANSWERS, WORKING_ON, WORKING_ON_LABELS, checkMultiAnswer, checkWeeklyHours, withoutNotSure,
  type MultiAnswer, type ObstacleId, type TelegramAnswer, type WeeklyHours, type WorkingOnId,
} from "./onboarding-options";
import { isTone, type Tone } from "./tone";
import { REPLY_LANGUAGES, type ReplyLanguage } from "../types/understanding.types";

export const ONBOARDING_VERSION = 2;
export const DEFAULT_COMPANION_NAME = "Nova";
export const COMPANION_NAME_MAX = 30;

export interface OnboardingAnswersV2 {
  audience:            Audience;
  firstFocus:          FirstFocus;
  accountabilityStyle: "soft" | "hard";
  style:               StyleAnswers;
  // What the learner calls their companion. A display name: the companion is
  // Nova whatever it is called, and no identity is keyed by it.
  companionName:       string;
}

export type OnboardingField = "audience" | "firstFocus" | "accountabilityStyle" | "style" | "companionName";
export type OnboardingCheck =
  | { ok: true; answers: OnboardingAnswersV2 }
  | { ok: false; field: OnboardingField; message: string };

// Whitespace and control characters collapsed to single spaces.
function oneLine(text: string): string {
  return [...text].map(ch => (ch.trim() === "" || ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? " " : ch))
    .join("").split(" ").filter(Boolean).join(" ");
}

// Empty means the default; anything else is kept as typed, on one line.
export function checkCompanionName(value: unknown): { ok: true; name: string } | { ok: false; message: string } {
  if (value === undefined || value === null) return { ok: true, name: DEFAULT_COMPANION_NAME };
  if (typeof value !== "string") return { ok: false, message: "The name should be text." };
  const name = oneLine(value);
  if (!name) return { ok: true, name: DEFAULT_COMPANION_NAME };
  if ([...name].length > COMPANION_NAME_MAX) return { ok: false, message: `Keep the name to ${COMPANION_NAME_MAX} characters or fewer.` };
  return { ok: true, name };
}

export function isOnboardingV2(body: unknown): boolean {
  return !!body && typeof body === "object" && (body as { version?: unknown }).version === ONBOARDING_VERSION;
}

export function checkOnboardingV2(body: unknown): OnboardingCheck {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, field: "audience", message: "Nothing to save." };
  const raw = body as Record<string, unknown>;

  if (typeof raw.audience !== "string" || !(AUDIENCES as readonly string[]).includes(raw.audience)) {
    return { ok: false, field: "audience", message: "Choose what best describes you." };
  }
  const focus = checkFirstFocus(raw.firstFocus);
  if (!focus.ok) {
    const message = focus.reason === "detail_required" ? "Tell Nova in a few words what you'd like help with."
      : focus.reason === "detail_too_long" ? "Keep that to a sentence."
      : "Choose what you'd like help with first.";
    return { ok: false, field: "firstFocus", message };
  }
  if (raw.accountabilityStyle !== "soft" && raw.accountabilityStyle !== "hard") {
    return { ok: false, field: "accountabilityStyle", message: "Choose how Nova should respond when you fall behind." };
  }
  const style = validateStyleAnswers(raw.style);
  if (!style.ok) return { ok: false, field: "style", message: "Answer each of the questions about how you like to be helped." };
  const name = checkCompanionName(raw.companionName);
  if (!name.ok) return { ok: false, field: "companionName", message: name.message };

  return {
    ok: true,
    answers: {
      audience:            raw.audience as Audience,
      firstFocus:          focus.value,
      accountabilityStyle: raw.accountabilityStyle,
      style:               style.answers,
      companionName:       name.name,
    },
  };
}

// ─── v3 ───────────────────────────────────────────────────────────────────────
// Nine answers, each with a reader (onboarding-options.ts has the lists):
//
//   0. nickname     → onboardingAnswers.nickname (optional): what Nova calls
//                     them, wherever it speaks (account-preferences-adapter.ts)
//   1. audience     → onboardingAnswers.learningContexts: vocabulary, the
//                     order of templates and options, one context line
//   2. working on   → onboardingAnswers.workingOn: the setup page's templates
//                     and first step, one line in Nova's student context
//   3. weekly hours → onboardingAnswers.weeklyHours: the usual day a new Nova
//                     profile starts with (NovaAcademicProfile.dailyStudyMinutes,
//                     the planner's limit), one context line
//   4. obstacles    → onboardingAnswers.obstacles: a support section in Nova's
//                     context, for the kinds of message it fits
//   5. language     → onboardingAnswers.language: the language Nova speaks
//                     when the message itself does not say (interaction/language.ts)
//   6. tone         → onboardingAnswers.tone (+ accountabilityStyle kept in
//                     step): the register line (decision/register.ts)
//   7. telegram     → onboardingAnswers.telegram: whether the finish screen
//                     offers the linking flow. Never a connection.
//   8. creature     → UserProfile.creatureName: the creature's display name.
//                     Nova stays Nova.
//
// No creature colour, appearance, check-in time or personality questions.

export const ONBOARDING_V3 = 3;
// What Nova calls them, if they say (optional). Kept as typed, on one line.
export const NICKNAME_MAX = 40;
export function checkNickname(value: unknown): { ok: true; nickname: string | null } | { ok: false; message: string } {
  if (value === undefined || value === null) return { ok: true, nickname: null };
  if (typeof value !== "string") return { ok: false, message: "The name should be text." };
  const name = oneLine(value);
  if (!name) return { ok: true, nickname: null };
  if ([...name].length > NICKNAME_MAX) return { ok: false, message: `Keep it to ${NICKNAME_MAX} characters or fewer.` };
  if (name.includes("://") || name.includes("www.")) return { ok: false, message: "That looks like a link, not a name." };
  return { ok: true, nickname: name };
}
export const DEFAULT_CREATURE_NAME = "Kio";
export const CREATURE_NAME_MAX = 30;

// Empty means the default; anything else is kept as typed, on one line.
export function checkCreatureName(value: unknown): { ok: true; name: string } | { ok: false; message: string } {
  if (value === undefined || value === null) return { ok: true, name: DEFAULT_CREATURE_NAME };
  if (typeof value !== "string") return { ok: false, message: "The name should be text." };
  const name = oneLine(value);
  if (!name) return { ok: true, name: DEFAULT_CREATURE_NAME };
  if ([...name].length > CREATURE_NAME_MAX) return { ok: false, message: `Keep the name to ${CREATURE_NAME_MAX} characters or fewer.` };
  return { ok: true, name };
}

export interface OnboardingAnswersV3 {
  // What Nova calls them; null: their account name.
  nickname:     string | null;
  audience:     Audience;
  workingOn:    MultiAnswer<WorkingOnId>;
  weeklyHours:  WeeklyHours;
  obstacles:    MultiAnswer<ObstacleId>;
  language:     ReplyLanguage;
  tone:         Tone;
  telegram:     TelegramAnswer;
  creatureName: string;
}

// In the order asked, so the page can send the learner back to the first
// answer that needs fixing.
export const V3_FIELDS = ["nickname", "audience", "workingOn", "weeklyHours", "obstacles", "language", "tone", "telegram", "creatureName"] as const;
export type OnboardingFieldV3 = (typeof V3_FIELDS)[number];

export type OnboardingCheckV3 =
  | { ok: true; answers: OnboardingAnswersV3 }
  | { ok: false; field: OnboardingFieldV3; message: string };

export function isOnboardingV3(body: unknown): boolean {
  return !!body && typeof body === "object" && (body as { version?: unknown }).version === ONBOARDING_V3;
}

const MULTI_MESSAGE = { empty: "Choose at least one, or add your own.", unknown: "Choose from the list, or add your own.", bad_entry: "Check the ones you added: each should be one short line." };

export function checkOnboardingV3(body: unknown): OnboardingCheckV3 {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, field: "audience", message: "Nothing to save." };
  const raw = body as Record<string, unknown>;

  const nickname = checkNickname(raw.nickname);
  if (!nickname.ok) return { ok: false, field: "nickname", message: nickname.message };
  if (typeof raw.audience !== "string" || !(AUDIENCES as readonly string[]).includes(raw.audience)) {
    return { ok: false, field: "audience", message: "Choose what you currently do." };
  }
  const workingOn = checkMultiAnswer(raw.workingOn, WORKING_ON, WORKING_ON_LABELS, { required: true });
  if (!workingOn.ok) return { ok: false, field: "workingOn", message: MULTI_MESSAGE[workingOn.reason] };
  const weekly = checkWeeklyHours(raw.weeklyHours);
  if (!weekly.ok) return { ok: false, field: "weeklyHours", message: weekly.message };
  const obstacles = checkMultiAnswer(raw.obstacles, OBSTACLES, OBSTACLE_LABELS, { required: true });
  if (!obstacles.ok) return { ok: false, field: "obstacles", message: MULTI_MESSAGE[obstacles.reason] };
  const language = REPLY_LANGUAGES.find(l => l === raw.language);
  if (!language) return { ok: false, field: "language", message: "Choose the language Nova should speak." };
  if (!isTone(raw.tone)) return { ok: false, field: "tone", message: "Choose how Nova should talk to you." };
  const telegram = TELEGRAM_ANSWERS.find(t => t === raw.telegram);
  if (!telegram) return { ok: false, field: "telegram", message: "Say whether you use Telegram." };
  const name = checkCreatureName(raw.creatureName);
  if (!name.ok) return { ok: false, field: "creatureName", message: name.message };

  return {
    ok: true,
    answers: {
      nickname:     nickname.nickname,
      audience:     raw.audience as Audience,
      workingOn:    workingOn.value,
      weeklyHours:  weekly.value,
      obstacles:    withoutNotSure(obstacles.value),
      language,
      tone:         raw.tone,
      telegram,
      creatureName: name.name,
    },
  };
}

// ─── v4 (Dec 2026): one page, two questions ──────────────────────────────────
// Only what makes the first value happen is asked:
//
//   1. goal      What are you learning right now? Their words, and/or one
//                chip. → Nova's first goal (seeded by goals.ts), the first
//                Knowledge Map (Build with Nova opens pre-filled with it and
//                any file attached), onboardingAnswers.goal.
//   2. deadline  The next exam or deadline, or none. → a dated exam on their
//                profile (the planner's priorities; onboarding-deadline.ts),
//                onboardingAnswers.deadline.
//
// Everything else is defaulted or learned: the name from the account, the
// language from how they write (Hinglish detection as before), weekly time
// from their sessions, Telegram offered when it helps, and the creature
// named on the Creature page (onboardingAnswers.creatureNamed: false).

export const ONBOARDING_V4 = 4;
export const GOAL_KINDS = ["university_course", "exam", "certification", "work_skill", "interview_prep", "for_myself"] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];
export const GOAL_KIND_LABEL: Record<GoalKind, string> = {
  university_course: "A university course",
  exam:              "An exam",
  certification:     "A certification",
  work_skill:        "A skill for work",
  interview_prep:    "Interview prep",
  for_myself:        "Something for myself",
};
// What a chip says about what they do (learningContexts), when it says one.
export const GOAL_KIND_AUDIENCE: Partial<Record<GoalKind, Audience>> = {
  university_course: "college", certification: "working", work_skill: "working", interview_prep: "working",
};
// What kind of date a deadline is, by the chip (product/deadline-types.ts).
export const GOAL_KIND_DEADLINE: Record<GoalKind, "exam" | "certification" | "interview" | "project" | "other"> = {
  university_course: "exam", exam: "exam", certification: "certification", work_skill: "project", interview_prep: "interview", for_myself: "other",
};
export const GOAL_TEXT_MAX = 300;
// A deadline is a day from today up to this far ahead.
export const DEADLINE_DAYS_MAX = 3 * 366;

export interface OnboardingAnswersV4 {
  goal:     { text: string | null; kind: GoalKind | null };
  // YYYY-MM-DD, the day they gave; null: no fixed deadline.
  deadline: string | null;
}
export type OnboardingFieldV4 = "goal" | "deadline";
export type OnboardingCheckV4 =
  | { ok: true; answers: OnboardingAnswersV4 }
  | { ok: false; field: OnboardingFieldV4; message: string };

export function isOnboardingV4(body: unknown): boolean {
  return !!body && typeof body === "object" && (body as { version?: unknown }).version === ONBOARDING_V4;
}

const isDigits = (s: string) => s.length > 0 && [...s].every(c => c >= "0" && c <= "9");
export function isIsoDay(v: unknown): v is string {
  if (typeof v !== "string" || v.length !== 10 || v[4] !== "-" || v[7] !== "-") return false;
  const [y, m, d] = [v.slice(0, 4), v.slice(5, 7), v.slice(8, 10)];
  if (!isDigits(y) || !isDigits(m) || !isDigits(d)) return false;
  const t = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === v;
}

// today: the learner's own day (YYYY-MM-DD), from the page's timezone.
export function checkOnboardingV4(body: unknown, today: string): OnboardingCheckV4 {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, field: "goal", message: "Nothing to save." };
  const raw = body as Record<string, unknown>;
  const g = raw.goal && typeof raw.goal === "object" && !Array.isArray(raw.goal) ? raw.goal as Record<string, unknown> : {};
  if (g.text !== undefined && g.text !== null && typeof g.text !== "string") return { ok: false, field: "goal", message: "Say what you're learning in words." };
  const text = typeof g.text === "string" ? oneLine(g.text) : "";
  if ([...text].length > GOAL_TEXT_MAX) return { ok: false, field: "goal", message: `Keep it to ${GOAL_TEXT_MAX} characters; you can add more with Nova next.` };
  const kind = g.kind === undefined || g.kind === null ? null : GOAL_KINDS.find(k => k === g.kind) ?? undefined;
  if (kind === undefined) return { ok: false, field: "goal", message: "Choose one of the options, or write your own." };
  // Starting from a roadmap someone sent, or a template, needs no goal: the
  // file or the template says what it is.
  const elsewhere = raw.start === "import" || raw.start === "template";
  if (!text && !kind && !elsewhere) return { ok: false, field: "goal", message: "Tell Kio what you're learning, or choose one of the options." };
  let deadline: string | null = null;
  if (raw.deadline !== null && raw.deadline !== undefined) {
    if (!isIsoDay(raw.deadline)) return { ok: false, field: "deadline", message: "Choose a date, or No fixed deadline." };
    if (raw.deadline < today) return { ok: false, field: "deadline", message: "That date has passed. Choose a day from today on." };
    const days = (Date.parse(`${raw.deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000;
    if (days > DEADLINE_DAYS_MAX) return { ok: false, field: "deadline", message: "Choose a date within the next three years." };
    deadline = raw.deadline;
  }
  return { ok: true, answers: { goal: { text: text || null, kind }, deadline } };
}

/** The goal in words: what they wrote, else the chip's label. */
export const goalWords = (a: OnboardingAnswersV4): string => a.goal.text ?? (a.goal.kind ? GOAL_KIND_LABEL[a.goal.kind] : "");

// The deadline said at sign-up (v4), as the dated exam it becomes, or null.
type SignupDeadline = { title: string; date: string; kind: (typeof GOAL_KIND_DEADLINE)[GoalKind] };

/** The deadline said at sign-up, or null. Pure. */
export function signupDeadlineIn(onboardingAnswers: unknown): SignupDeadline | null {
  if (!onboardingAnswers || typeof onboardingAnswers !== "object" || Array.isArray(onboardingAnswers)) return null;
  const a = onboardingAnswers as Record<string, unknown>;
  if (a.version !== 4 || !isIsoDay(a.deadline)) return null;
  const g = a.goal && typeof a.goal === "object" ? a.goal as { text?: unknown; kind?: unknown } : {};
  const kind = GOAL_KINDS.find(k => k === g.kind) ?? null;
  const text = typeof g.text === "string" && g.text.trim() ? g.text.trim() : null;
  if (!text && !kind) return null;
  return { title: goalWords({ goal: { text, kind }, deadline: a.deadline }).slice(0, 80), date: a.deadline, kind: kind ? GOAL_KIND_DEADLINE[kind] : "other" };
}

