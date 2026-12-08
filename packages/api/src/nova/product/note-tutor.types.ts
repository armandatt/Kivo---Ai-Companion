// ─── Nova as a tutor on a note: the contract with the notes page ──────────────
// No imports beyond the assist contract's types, so the web app imports it
// directly. Rules: product/note-tutor.ts.

import type { NoteAssistSource } from "./note-assist.types";
import type { NoteRef } from "./note-outline";

// What the learner asked for. Each is one model call on the learner's request.
//   explain     explain the note, the passage or their question, intuition first
//   simpler     the last explanation again, more plainly
//   example     a worked example or analogy
//   steps       a walk-through in stages, each tried before it is shown
//   check       find gaps: one question that tests the idea, nothing told yet
//   practice    one exercise grounded in the note
//   evaluate    check the learner's answer to an exercise
//   quiz        a short quiz (choices, with why each answer is right)
//   brainstorm  ideas, questions, angles from the material
//   flashcards  question and answer cards from the note
//   summary     the note or passage, briefly
//   compare     two concepts side by side
//   connect     which of their notes and saved pages this connects to
//   organize    a title, overview, headings, concepts and questions for raw material
//   deeper      (Tutor v2) the last answer again, deeper: mechanisms, edge cases, why
//   exam        (Tutor v2) an exam-style answer for 2, 5 or 10 marks (marks)
export const TUTOR_MODES = [
  "explain", "simpler", "example", "steps", "check", "practice", "evaluate", "quiz",
  "brainstorm", "flashcards", "summary", "compare", "connect", "organize", "deeper", "exam",
] as const;
export type TutorMode = (typeof TUTOR_MODES)[number];

// What a learner can send (Dec 2026: no visible limit). Far above what goes
// into one prompt: a longer message or passage is read through retrieval
// (nova/retrieval/fit.ts), and the model is told what it was not given.
// About 80 pages of text; the request body limit is the real bound.
export const TUTOR_MESSAGE_MAX   = 300_000;
export const TUTOR_SELECTION_MAX = 300_000;
export const TUTOR_ANSWER_MAX    = 2_000;
export const TUTOR_HISTORY_MAX   = 8;       // turns the page sends back
export const TUTOR_TURN_MAX      = 1_500;   // characters of each turn
// A request with files in it: up to 3 MB of them, as base64 in the JSON.
export const TUTOR_BODY_MAX      = 4_300_000;

export type TutorBasis = "notes" | "nova";

// Tutor v2 (NOVA_TUTOR_V2, Dec 2026): exam answers by marks.
export const EXAM_MARKS = [2, 5, 10] as const;
export type ExamMarks = (typeof EXAM_MARKS)[number];
// A chip's follow-up carries the question and the answer it follows, bounded.
export const FOLLOW_UP_QUESTION_MAX = 600;
export const FOLLOW_UP_ANSWER_MAX = 6_000;
export type TutorResult = "correct" | "partly" | "incorrect";

// A turn of the conversation as the page recorded it.
export interface TutorTurn { role: "learner" | "nova"; text: string }

// An exercise Nova set. It travels back with the learner's answer: the
// server keeps no conversation. `answer` is the expected answer, which the
// page keeps folded until the learner has tried.
export interface TutorExercise {
  question: string;
  kind:     "open" | "choice";
  choices:  string[];          // empty for an open question
  answer:   string;
  hint:     string | null;
  basis:    TutorBasis;
}

export interface TutorRequest {
  mode:         TutorMode;
  message?:     string;         // what the learner typed
  selection?:   string;         // the passage they chose in the note
  noteVersion?: string;         // the note's updatedAt as the page has it
  history?:     TutorTurn[];
  results?:     TutorResult[];  // how their last answers went, newest last
  exercise?:    TutorExercise;  // evaluate only
  answer?:      string;         // evaluate only
  // A screenshot, photo or PDF for this one message (workspace-generation's
  // checkFiles). Read for this answer and not kept; later turns do not have it.
  files?:       Array<{ name: string; data: string }>;
  // Screenshots stored on this note first (POST /api/nova/notes/images), by
  // id: attached with this message, and ones attached earlier in this
  // conversation, sent again so a follow-up can still see them. At most 4
  // in all. The bytes never travel in the conversation.
  images?:        string[];
  earlierImages?: string[];
  // Tutor v2. exam: the marks the answer is for. A chip (Simpler, Go deeper,
  // Example, Exam answer, Quiz me) sends the question and the answer it
  // follows, so the follow-up builds on that answer, not a fresh guess.
  marks?:         ExamMarks;
  followUpOf?:    { question: string; answer: string };
  // evaluate: where the exercise came from (logged as a TutorCheck).
  origin?:        "quiz_me" | "practice" | "check";
}

// A part of an explanation. "notes" means what the learner's sources say,
// with the [S#] it rests on; a part with no citation of a given source is
// shown as Nova's own, whatever the model called it.
// refs: the passages of the note (S1) it rests on, checked to be blocks of
// the note Nova was given (note-outline.ts); the page finds each in the note
// as it is now and shows it. Only a part with basis "notes" has any.
export interface TutorSection { basis: TutorBasis; heading: string | null; text: string; refs?: NoteRef[] }
// A stage of a walk-through. `prompt` is what the learner may try before it
// is shown.
export interface TutorStep { title: string; text: string; prompt: string | null }
export interface TutorQuizItem { question: string; choices: string[]; answer: number; why: string; basis: TutorBasis }
export interface TutorIdea { title: string; text: string; basis: TutorBasis }
export interface TutorCard { front: string; back: string; basis: TutorBasis }
export interface TutorVerdict { result: TutorResult; feedback: string; next: string }
// For raw material: suggestions only. The page offers each to add; nothing
// replaces the learner's text.
export interface TutorOrganize {
  title:     string | null;
  overview:  string | null;
  outline:   string | null;     // a structured version, '# ' headings and '- ' lists
  concepts:  string[];
  questions: string[];
  tags:      string[];
}

export interface TutorReply {
  ok: true;
  mode:         TutorMode;
  sources:      NoteAssistSource[];
  // The saved version the answer was given from, and whether the page said
  // it had a different one.
  noteVersion:  string;
  versionDiffers: boolean;
  // The passage discussed, and the heading it sits under in the note. found:
  // false when the note as saved does not contain it.
  // ref: the block it was found in, so an addition about it can go after it.
  passage:      { text: string; heading: string | null; found: boolean; ref?: NoteRef | null } | null;
  // A heading of the note an addition from this reply belongs under, as
  // Nova suggested it and found in the note. null: none suggested or found.
  place?:       string | null;
  // Only part of a long note was given.
  partial:      boolean;
  sections:     TutorSection[];
  steps:        TutorStep[];
  exercise:     TutorExercise | null;
  quiz:         TutorQuizItem[];
  ideas:        TutorIdea[];
  cards:        TutorCard[];
  verdict:      TutorVerdict | null;
  organize:     TutorOrganize | null;
  // Notes and saved pages it connects to, from the sources given.
  related:      Array<{ sourceId: string; why: string }>;
  followUps:    string[];
  // The sources do not contain what was asked.
  notInSources: boolean;
  // The learner asked for the note to be changed: the tutor does not edit,
  // so the page hands the request to Nova's editor (note-edit.ts).
  editRequest?: boolean;
  // ── Tutor v2 (NOVA_TUTOR_V2). Absent on a v1 reply. ──
  // "v2": sections[0] is one Markdown answer (style guide, nova/tutor/style.ts),
  // drawn by NovaMarkdown with numbered sources.
  format?:      "v2";
  // The sources the answer actually used, in the order of their numbers
  // ([1], [2]…): ids of given sources only, found by code in the text (and
  // S1 when passages of the note were named). The model cannot add one.
  cited?:       string[];
  // An exam-style answer, and for how many marks.
  examMarks?:   ExamMarks | null;
  // A topic the question builds on that is Shaky or not started for them,
  // chosen by the model from the list code gave it; worded by the page.
  refresher?:   { topicId: string; topic: string; subjectId: string; state: "shaky" | "not_started" } | null;
}

export type TutorError =
  | "invalid" | "too_long" | "not_found" | "empty" | "unavailable" | "rate_limited"
  | "unauthenticated" | "not_nova" | "not_connected" | "onboarding_incomplete" | "allowance_used" | "failed";

// retryable: the model was busy, slow or its reply came back incomplete.
export type TutorResponse = TutorReply | { ok: false; error: TutorError; message: string; retryable?: boolean };
