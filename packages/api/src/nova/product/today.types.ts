// ─── Today view: the contract between Nova and the Home page ──────────────────
// A read model. Every field is computed by an existing engine; the frontend
// renders it and decides nothing. This file has no imports so the web app can
// import its types directly.

export type TodayUrgency = "critical" | "high" | "normal" | "optional";
export type TodayActivity = "review" | "practice" | "new_material" | "exam_prep";

export interface TodayAction {
  // The topic's own id, for changing today's plan (skip it, move it).
  topicId?:        string;
  topicName:       string;
  subjectName:     string;
  activityType:    TodayActivity;
  durationMinutes: number;
  urgency:         TodayUrgency;
  // Why this, in the engines' own terms. Short facts, most important first:
  // "exam in 6 days", "mastery 32%", "review 3 days overdue".
  reasons:         string[];
  rationale:       string;          // the planning engine's sentence
}

// Why there are no blocks, when there are none.
export type PlanEmptyReason =
  | "no_topics"        // Nova has no topics on record to plan from
  | "too_little_time"  // the time the student has is shorter than any block
  | "recovery"         // recovery mode, and nothing comfortable to revisit
  | "done_today"       // studied today, and the rest of the day is used or nothing is left
  | "subject_done"     // the subject chosen for today has nothing left to plan today
  | "nothing_due";     // nothing is due and no exam is close

// No rule raises a day above the learner's own time.
export type PlanBudgetBasisName =
  | "preferred" | "stated_time" | "recovery" | "reentry" | "no_pressure";

// The work still to do for the nearest exam does not fit the time before it.
// Nova states it and offers these choices; it never adds time by itself.
export type ShortfallChoiceKind =
  | "keep_time"          // stay inside the time given; the weakest topics come first
  | "add_time_today"     // the learner says they have longer today
  | "change_usual_time"; // the learner changes their usual daily time

export interface PlanShortfallView {
  examTitle:        string;
  daysUntil:        number;
  topicsRemaining:  number;
  topicsThatFit:    number;
  minutesNeeded:    number;
  minutesAvailable: number;
  dailyMinutes:     number;
  summary:          string;     // one sentence, every figure from the fields above
  // What the count rests on that is not on record.
  assumptions:      string[];
  choices:          Array<{ kind: ShortfallChoiceKind; label: string; detail: string }>;
}

export interface TodayActiveSession {
  id:                     string;
  topicName:              string | null;
  subjectName:            string | null;
  status:                 "in_progress" | "paused";
  startedAt:              string;
  elapsedMinutes:         number;   // time spent paused is excluded
  plannedDurationMinutes: number;
}

export interface TodayDeadline {
  title:       string;
  subjectName: string | null;
  subjectId?:  string | null;
  examType:    string;      // as stored
  // What kind of date it is, and the word for it (product/deadline-types.ts).
  kind:        "exam" | "assignment" | "project" | "interview" | "certification" | "other";
  kindLabel:   string;
  scheduledAt: string;
  daysUntil:   number;
  // The topics of its subject (and the subjects inside it): how many there
  // are and how many are not yet solid (planning-engine notYetSolid). Absent
  // when the date is filed under no subject.
  topics?:     { total: number; notSolid: number } | null;
}

export interface TodayWeakArea {
  topicName:      string;
  subjectName:    string;
  masteryPercent: number;
  lastStudiedAt:  string | null;
  reviewDue:      boolean;
}

export interface TodayConstraint {
  category:    string;
  subtype:     string | null;
  description: string;
  expiresAt:   string | null;
}

// What the learner changed about today's plan (product/plan-overrides.ts).
export interface TodayPlanChangesView {
  skipped: Array<{ topicId: string; topicName: string }>;
  added:   Array<{ topicId: string; topicName: string }>;
  ordered: boolean;
}

// One of the learner's subjects as Today's subject switcher shows it: how far
// through it they are and where they left off. Counts from the record only.
// One of the learner's top-level subjects (one inside no other subject on
// record). Subjects inside it are counted with it, never shown on their own.
export interface TodaySubjectProgress {
  // Absent from an older API.
  subjectId?:    string;
  subjectName:   string;
  // How many subjects sit inside it, at any depth.
  innerSubjects?: number;
  topicsTotal:   number;
  topicsStarted: number;            // topics with at least one finished session behind them
  // The topic they studied last in it, and when; null with none.
  lastTopic:     string | null;
  lastStudiedAt: string | null;
  // The first topic not started yet, in the order they were given.
  nextTopic:     string | null;
}

export interface NovaTodayReady {
  status:      "ready";
  generatedAt: string;
  planChanges?: TodayPlanChangesView;
  learnerName: string | null;       // what they asked Nova to call them, else the signed-in account's name
  // The language they chose for Nova: the greeting is in it (greetings.ts).
  // null: not said. Absent on an older server.
  language?:   "english" | "hindi" | "hinglish" | null;
  goals:       string[];            // what the student said they are working toward
  subjects:    string[];
  // What the student said they have today. The whole plan below was fitted
  // to it by the Planning Engine, the same way the Planner's is.
  availableMinutes: number | null;

  // The subject the learner chose to work on today; null: every subject.
  // Every block below is then that subject's. These three are optional
  // because the web app ships before the API: an older API sends none.
  focusSubject?:    string | null;
  subjectProgress?: TodaySubjectProgress[];
  // What their counted sessions today covered. The plan below is the rest
  // of the day: those topics are not planned again today.
  doneToday?: { minutes: number; topics: Array<{ topicName: string; subjectName: string }> };

  recommendation: TodayAction | null;
  // Why there is no recommendation, when there is none.
  emptyReason:    PlanEmptyReason | null;
  alternatives:   TodayAction[];

  activeSession: TodayActiveSession | null;
  nextDeadline:  TodayDeadline | null;
  upcoming:      TodayDeadline[];   // soonest first, nextDeadline included
  weakArea:      TodayWeakArea | null;
  reviewDue:     { count: number; topics: Array<{ topicName: string; subjectName: string; daysOverdue: number }> };
  constraints:   TodayConstraint[];

  progress: {
    sessionsThisWeek:     number;
    minutesThisWeek:      number;
    streakDays:           number;
    daysSinceLastSession: number | null;
    lastSession:          { topicName: string | null; date: string; minutes: number } | null;
  };

  plan: {
    mode:              "exam_crisis" | "recovery" | "standard";
    blockCount:        number;
    totalMinutesToday: number;
    // The time the day was fitted to and the rule that set it. "stated_time"
    // means the plan was refitted to availableMinutes.
    budgetMinutes:     number;
    budgetBasis:       PlanBudgetBasisName;
    assumptions:       string[];
    shortfall:         PlanShortfallView | null;
  };
}

export type NovaTodayView =
  | NovaTodayReady
  // The account is not a Nova learner yet. Each status maps to one next step.
  | { status: "not_nova" }                  // the account uses another companion
  | { status: "not_connected" }             // no Telegram chat linked to this account
  | { status: "onboarding_incomplete" };    // linked, but Nova has not finished onboarding

// ── Web message endpoint ──────────────────────────────────────────────────────

export interface NovaMessageRequest {
  text: string;   // natural language, or a slash command such as "/study Deadlocks"
}

export type NovaMessageResponse =
  | { ok: true; reply: string; intervention: string | null; link?: { label: string; path: string } }
  | { ok: false; error: "unauthenticated" | "not_connected" | "not_nova" | "rate_limited" | "empty" | "failed"; message: string };

// ── Session commands ──────────────────────────────────────────────────────────
// What the Start / Pause / Resume / End buttons send. Explicit protocol, like
// a slash command: handled by deterministic code, no LLM call.

export interface NovaSessionView {
  id:                     string;
  topicName:              string | null;
  subjectName:            string | null;
  status:                 "in_progress" | "paused";
  startedAt:              string;
  pausedAt:               string | null;
  plannedDurationMinutes: number;      // 0 = no planned length
  // Started with no time limit, by choice (no countdown; nothing is due).
  untimed?:               boolean;
  // What is being worked on when it is not a topic (a task's title, or a
  // Quick Focus session's title).
  label?:                 string | null;
  // A Quick Focus session's optional details beyond its title. Learner-written;
  // read by nothing but the page (never evidence, never in a prompt).
  details?:               { category: string | null; description: string | null } | null;
  // Study time so far as of serverNow, pauses excluded. The page counts up
  // from this value; it never keeps a clock of its own.
  elapsedSeconds:         number;
  serverNow:              string;
  pauseCount:             number;
  confusionPoints:        string[];
}

export type NovaSessionCommand =
  // plannedMinutes: the length for this session; 0 = no time limit, chosen;
  // null = none given. topicName null: a session on a task or focus item
  // with no topic, named by label; it records no topic and moves no mastery.
  | { action: "start"; topicName: string | null; subjectName: string | null; plannedMinutes: number | null; label?: string | null }
  // A running session's length changed: longer, shorter, or 0 = no time limit.
  // Its record of study time is untouched.
  | { action: "set_length"; minutes: number }
  | { action: "pause" }
  | { action: "resume" }
  // outcome: the learner's one-tap answer to "How did it go?". Without it
  // the session is still closed, and its report is marked "unreported".
  | { action: "end"; outcome: NovaSessionOutcome | null }
  // A running session's optional details (Quick Focus): its title (only for a
  // session with no topic), a category and a description. undefined: unchanged;
  // null: cleared. Changes nothing about its time or what it counts as.
  | { action: "set_details"; title?: string | null; category?: string | null; description?: string | null }
  // What a session with no topic was on (Quick Focus, a task with no topic),
  // said before it ends: one of the learner's own topics, so the session
  // counts toward that topic like any other. Refused when it already has one.
  | { action: "set_topic"; subjectId: string; topicName: string }
  // A FINISHED session with no topic, filed afterwards (bug batch 28 Nov,
  // items 3/4): from the end screen, the saved notice or Progress. Only the
  // learner's own completed session with no topic yet; never re-files one.
  | { action: "file"; sessionId: string; subjectId: string; topicName: string; topicStatus?: "not_started" | "in_progress" | "completed" }
  // An unconfirmed session's time (ran more than two hours past its plan):
  // confirmed whole or trimmed. Then it counts (PR #113 B.1).
  | { action: "confirm_time"; sessionId: string; minutes: number };

export type NovaSessionOutcome = "struggled" | "okay" | "good" | "crushed_it";

export type NovaSessionError =
  | "unauthenticated" | "not_connected" | "not_nova" | "onboarding_incomplete"
  | "invalid" | "no_active_session" | "not_paused" | "already_paused" | "failed"
  // Nothing is running because the last session was left open past its limit
  // and closed uncounted. A kind of "no active session" that can be explained.
  | "session_abandoned";

export type NovaSessionResponse =
  | {
      ok:      true;
      session: NovaSessionView | null;
      // Set by "end": what was recorded.
      ended:   {
        // The session that was closed, so the learner's optional note can be
        // attached to it.
        sessionId: string;
        topicName: string | null;
        minutes:   number;
        outcome:   NovaSessionOutcome | null;
        // False when the session had no subject, so its topic could not be
        // recorded: the session is logged, but Knowledge has nothing new.
        topicRecorded: boolean;
        // False when the timer was stopped before ten minutes of study. The
        // session is kept with the answer the learner gave, but it changed
        // nothing in Knowledge and is not counted by Progress.
        counted: boolean;
        // True when it ran more than two hours past its plan: its time waits
        // for the learner to confirm or trim it (confirm_time) before it counts.
        needsConfirm?: boolean;
        // Applied to today's flow (session reducer, 29 Nov): the item it was
        // on, its time against today's plan, and whether that finished it
        // (a task meeting its planned time is done, with Undo).
        flowItem?: { itemId: string; taskId: string | null; title: string; spentMinutes: number; plannedMinutes: number | null; completed: boolean } | null;
      } | null;
      // The learner's latest session, when it was paused and left past the
      // limit and so was saved for them (bug batch 28 Nov, item 1). Set until
      // they start another session; the page shows it once per session.
      autoSaved?: NovaAutoSavedSession | null;
      // Switches the server sets (read at call time, so they change with no
      // deploy): focusPip, the pop-out timer and the tab clock (FOCUS_PIP).
      features?: { focusPip: boolean };
      // Set by "file": the finished session and the topic it is now on.
      filed?: { sessionId: string; subjectId: string; topicName: string; topicStatus?: "not_started" | "in_progress" | "completed" } | null;
    }
  | { ok: false; error: NovaSessionError; message: string };

export interface NovaAutoSavedSession {
  sessionId: string;
  // What it was on: its topic, or its Quick Focus title.
  label:     string | null;
  topicName: string | null;
  minutes:   number;
  // False under ten minutes: kept, but not in Progress's numbers.
  counted:   boolean;
  // When it was paused (ISO), the moment its clock stopped.
  pausedAt:  string | null;
  message:   string;
  // Its time waits for the learner to confirm or trim it (confirm_time).
  needsConfirm?: boolean;
}
