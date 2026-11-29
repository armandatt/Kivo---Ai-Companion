// ─── Nova Persistence ─────────────────────────────────────────────────────────
// SKILL.md §1.5 — fire-and-forget. All writes are non-blocking.
// Orchestrator does NOT await persistence writes before returning the reply.
// On error: log and swallow (never fail the response for a write error).
// Owner: Persistence layer.
//
// ── Source-of-truth hierarchy ────────────────────────────────────────────────
//
//   EVIDENCE   — SessionExecutionReport (produced when a session ends)
//                Feeds: Knowledge (mastery), Learning DNA, Retention scheduler.
//                All mastery updates from a report use source="session_report"
//                (full FSRS interval update, reviewCount++).
//
//   OBSERVATION — Conversation signals (study_report without a tracked session)
//                 Feeds: mastery probability softly (source="conversation_signal").
//                 No FSRS interval change. No reviewCount increment.
//
//   NO engine may run a full FSRS update from conversation if an execution
//   report exists. consumeExecutionReport() is the ONLY entry point for evidence.
//   Observations are decided by the consolidation layer.
//
// ── Consolidation boundary (SKILL.md §11.7) ──────────────────────────────────
//
//   This module writes three things directly:
//     1. the conversation log (the record of what happened)
//     2. the interactive study-session lifecycle (an entity the student is
//        explicitly operating: start, pause, resume, end)
//     3. the academic-state score snapshot (the State Engine's own time series)
//   Everything inferred from the turn — facts, reality, behavioral patterns,
//   investigation state, self-reported sessions — is emitted as evidence and
//   written only by the consolidation runner. A turn's consolidation is a
//   retryable job in Postgres, applied in one transaction.

import { prisma } from "@repo/db/client";
import type { AcademicState, AcademicStateSnapshot } from "../types/academic-state.types";
import type { ResponseBrainOutput } from "../types/response.types";
import type { PatternAnalysis, SignalEngineOutput } from "../types/engine.types";
import type { AcademicUnderstanding } from "../types/understanding.types";
import type { ActiveSessionInfo } from "../engines/study-snapshot";
import type { SessionContext, SessionAction } from "../types/session.types";
import { saveUserMessage, saveAssistantMessage } from "../adapters/conversation-adapter";
import { buildTurnEvidence } from "../consolidation/evidence-builder";
import { consolidateTurn } from "../consolidation/run-consolidation";
import { likeLiteral, normalizeTopicName, resolveTopicSubject, updateTopicMastery } from "../engines/topic-mastery-engine";
import { buildExecutionReport, buildSessionContext, computeSessionAction, sessionEvidence } from "../engines/study-session-engine";
import { markTopicStarted } from "../product/topic-status";
import { AUTO_SAVED_RUNNING, UNCONFIRMED_STATUS } from "../engines/session-clock";
import { pauseLengthSeconds, pausedSecondsOf, sessionAbandonment, sessionClosure, sessionElapsedSeconds, type Abandonment } from "../engines/session-clock";
import { withEstablishedSignal } from "../engines/signal-engine";
import { translateNovaCommand } from "../commands";
import type { SessionEvidence, SessionExecutionReport, SessionOutcome } from "../types/session.types";
import { refreshLearningDna } from "./learning-dna-store";

export interface PersistenceInput {
  userId:          string;
  profileId:       string | null;
  platformChatId:  string;
  userText:        string;
  brainOutput:     ResponseBrainOutput;
  academicState:   AcademicState;
  signals:         SignalEngineOutput;
  graphNode:       string;
  intervention:    string;
  // Step 3: Daily Study Loop
  understanding:   AcademicUnderstanding;
  activeSession:   ActiveSessionInfo | null;
  subjects:        Array<{ id: string; name: string }>;
  // Step 4: Interactive Study Session
  sessionContext:  SessionContext | null;
  sessionAction:   SessionAction | null;
  // Consolidation
  patterns:        PatternAnalysis;
  patternScanRan:  boolean;
  // True when the surface that received the message runs session commands
  // itself (Telegram: through product/session.ts, with an outcome). The turn
  // then starts, pauses, resumes and ends nothing; it still records what the
  // student said during a session (a confusion point).
  sessionCommandsHandled?: boolean;
  now:             Date;
}

export interface PersistedTurn {
  evidenceKinds:       string[];
  consolidationQueued: boolean;
}

// ── Fire-and-forget wrapper ────────────────────────────────────────────────────

export function persistTurnAsync(input: PersistenceInput): void {
  // DO NOT await — this is intentionally non-blocking
  persistTurn(input).catch(err => {
    console.error("[nova:persistence] Write failed:", err);
  });
}

// ── Full turn persistence ──────────────────────────────────────────────────────

export async function persistTurn(input: PersistenceInput): Promise<PersistedTurn> {
  const {
    userId, profileId, userText, brainOutput,
    academicState, signals, graphNode, intervention,
    understanding, activeSession, subjects,
    sessionContext, sessionAction, now,
  } = input;

  const { tasks: sessionTasks } = sessionLifecycle({
    profileId, signals, sessionAction, sessionContext, activeSession,
    topic: understanding.topic, subjects, now,
    commandsHandled: input.sessionCommandsHandled === true,
  });

  // 1. Conversation log first: the user message id is the provenance of
  //    every piece of evidence this turn produces.
  let sourceMessageId: string | null = null;
  try {
    sourceMessageId = await saveUserMessage(userId, userText, {
      intent:  understanding.intent,
      emotion: understanding.emotion,
      signals: signals.detectedSignals.map(s => s.type),
      secondaryIntents: understanding.secondaryIntents,
      language: understanding.request?.language ?? null,
      languageHeld: understanding.request?.languageRequest ?? null,
    }, now);
  } catch (err) {
    console.error("[nova:persistence] user message save failed:", err);
  }

  // 2. Evidence → Consolidation → Durable state.
  const evidence = buildTurnEvidence({
    userId, profileId, sourceMessageId, userText,
    observedAt:    now,
    signals:       signals.detectedSignals,
    understanding,
    patterns:      input.patterns,
    brainOutput,
  });

  await Promise.allSettled([
    saveAssistantMessage(userId, brainOutput.reply, `nova_${intervention}`, {
      intervention,
      reasoningMode: brainOutput.reasoningMode,
      confidence:    brainOutput.confidence,
      graphNode,
    }, now),

    // No source message, no provenance: nothing from this turn may become
    // durable state.
    sourceMessageId === null ? Promise.resolve(null) : consolidateTurn({
      messageId: sourceMessageId,
      userId, profileId, evidence, now,
      patternScanRan:   input.patternScanRan,
      hasActiveSession: activeSession !== null,
    }),

    // 3. Academic state snapshot
    profileId ? persistStateSnapshot(profileId, academicState, now) : Promise.resolve(),

    // 4. Session lifecycle tasks (all fire in parallel)
    ...sessionTasks,
  ]);

  return {
    evidenceKinds: [...new Set(evidence.map(e => e.kind === "signal" ? `signal:${e.signalType}` : e.kind))],
    consolidationQueued: sourceMessageId !== null,
  };
}

// ── State snapshot ────────────────────────────────────────────────────────────

async function persistStateSnapshot(
  profileId: string,
  state:     AcademicState,
  now:       Date,
): Promise<void> {
  const snapshot: AcademicStateSnapshot = {
    timestamp:      now.toISOString(),
    scores:         state.scores,
    semesterPhase:  state.semesterPhase,
    activeMode:     state.activeMode,
    momentaryState: state.momentaryState,
  };

  const existing = await prisma.novaCognitiveState.findUnique({
    where:  { profileId },
    select: { stateHistory: true },
  });

  const prior      = (existing?.stateHistory as unknown as AcademicStateSnapshot[] | null) ?? [];
  const updated    = [...prior, snapshot].slice(-12);
  const serialized = JSON.parse(JSON.stringify(updated)) as object[];

  await prisma.novaCognitiveState.upsert({
    where:  { profileId },
    update: { stateHistory: serialized },
    create: { profileId, stateHistory: serialized },
  });
}

// ── Session lifecycle ─────────────────────────────────────────────────────────
// One routing of (signals, session action) to session writes. A chat turn
// (persistTurn) and a session command from the web app (persistSessionEnd)
// both go through it, so "the session ended" means one thing.

const OPEN_STATUSES = ["in_progress", "paused"];

interface SessionLifecycleInput {
  commandsHandled?: boolean;
  profileId:      string | null;
  signals:        SignalEngineOutput;
  sessionAction:  SessionAction | null;
  sessionContext: SessionContext | null;
  activeSession:  ActiveSessionInfo | null;
  topic:          string | null;
  subjects:       Array<{ id: string; name: string }>;
  // The learner's answer to "How did it go?", when the session is ended by
  // a surface that asks.
  outcome?:       SessionOutcome | null;
  now:            Date;
}

function sessionLifecycle(input: SessionLifecycleInput): {
  tasks: Promise<void>[];
  // Resolves true when this call closed the session and its execution
  // report was consumed. null when the turn does not end a session.
  ended: Promise<boolean> | null;
} {
  const { profileId, signals, sessionAction, sessionContext, activeSession, subjects, now } = input;
  const tasks: Promise<void>[] = [];
  let ended: Promise<boolean> | null = null;
  if (!profileId) return { tasks, ended };

  if (input.commandsHandled) {
    // The surface ran (or will run) the command. Only what the student said
    // about the work is kept: confusion on the session record.
    const point = sessionAction?.writeBack?.confusionPoint;
    if (point && activeSession) tasks.push(applySessionWriteBack(activeSession.id, { confusionPoint: point }));
    return { tasks, ended };
  }

  const hasStudyReport  = signals.detectedSignals.some(s => s.type === "study_report");
  const hasSessionStart = signals.detectedSignals.some(s => s.type === "session_start");
  // How the session went: the learner's own answer if there is one, else a
  // mastery claim in the closing message, else nothing ("unreported").
  const evidence = sessionEvidence({
    outcome:               input.outcome,
    masteryClaimIntensity: signals.detectedSignals.find(s => s.type === "mastery_claim")?.intensity,
  });
  const action = sessionAction?.type;

  if (hasSessionStart && !activeSession) {
    tasks.push(openStudySession(profileId, input.topic, subjects, now));
  }
  if (action === "break_recommendation" && activeSession) {
    tasks.push(pauseStudySession(activeSession.id, now));
  }
  if (action === "resume_session" && activeSession) {
    tasks.push(resumeStudySession(activeSession.id, now));
  }
  if (sessionAction?.writeBack && activeSession) {
    // Confusion points, completed topics and energy on the session record.
    tasks.push(applySessionWriteBack(activeSession.id, sessionAction.writeBack));
  }

  if (action === "end_session" && activeSession && sessionContext) {
    // Close + produce the execution report
    ended = endStudySession(activeSession.id, sessionContext, evidence, subjects, now);
    tasks.push(ended.then(() => undefined));
  } else if (hasStudyReport && activeSession && action !== "end_session") {
    // study_report signal but the session engine didn't route to end_session
    // (shouldn't normally happen, but handle gracefully)
    tasks.push(closeStudySession(activeSession.id, now));
  }
  return { tasks, ended };
}

// ── Session end from a command surface ────────────────────────────────────────
// The web app's End session button is the /done command without a chat turn.
// It produces what /done produces: the same established study_report signal,
// routed by the same session engine to the same execution report, and the
// same evidence handed to the same consolidation job. No LLM call.
// Returns false when there was nothing to end (already ended elsewhere).

export interface SessionEndInput {
  userId:        string;                 // MessengerUser.id
  profileId:     string;
  activeSession: ActiveSessionInfo;
  subjects:      Array<{ id: string; name: string }>;
  surface:       "web" | "telegram";
  // The learner's one-tap answer. null when the end request carried none:
  // the report is then marked "unreported".
  outcome:       SessionOutcome | null;
  now:           Date;
}

export async function persistSessionEnd(input: SessionEndInput): Promise<boolean> {
  const { userId, profileId, activeSession, subjects, now } = input;

  // What the command states. Nothing here is a reading of the student's
  // words: the intent is the command's own, the topic is the session's.
  const { text } = translateNovaCommand("/done");
  const signals  = withEstablishedSignal({ detectedSignals: [], stateUpdates: [] }, "study_report", "command");
  const understanding: AcademicUnderstanding = {
    intent: "study_report", emotion: "neutral",
    topic: activeSession.topicName, topicConfidence: activeSession.topicName ? 1 : 0,
    disclosureClass: "none", ambiguityScore: 0, routingSignal: "coaching_only", rawText: text,
  };

  const sessionContext = buildSessionContext(activeSession, NEUTRAL_MASTERY_ESTIMATE, now, profileId);
  const sessionAction  = computeSessionAction(understanding, signals, sessionContext);

  const { tasks, ended } = sessionLifecycle({
    profileId, signals, sessionAction, sessionContext, activeSession,
    topic: understanding.topic, subjects, now,
    outcome: input.outcome,
  });
  const [closed] = await Promise.all([ended ?? Promise.resolve(false), Promise.allSettled(tasks)]);
  // Another request or a chat turn got there first: it owns the evidence.
  if (!closed) return false;

  let sourceMessageId: string | null = null;
  try {
    sourceMessageId = await saveUserMessage(userId, text, {
      intent:  understanding.intent,
      emotion: understanding.emotion,
      signals: signals.detectedSignals.map(s => s.type),
      surface: input.surface,
    }, now);
  } catch (err) {
    console.error("[nova:persistence] session-end message save failed:", err);
  }
  // No source message, no provenance: the session row and its report stand,
  // nothing else becomes durable.
  if (sourceMessageId === null) return true;

  const evidence = buildTurnEvidence({
    userId, profileId, sourceMessageId, userText: text,
    observedAt:  now,
    signals:     signals.detectedSignals,
    understanding,
    patterns:    { detectedPatterns: [], dominantPattern: null, analysisRunAt: now, messagesSinceLastRun: 0 },
    brainOutput: null,
  });
  await consolidateTurn({
    messageId: sourceMessageId,
    userId, profileId, evidence, now,
    patternScanRan:   false,
    hasActiveSession: true,   // as in a chat turn: the state the command arrived in
  }).catch(err => console.error("[nova:persistence] session-end consolidation failed:", err));

  return true;
}

const NEUTRAL_MASTERY_ESTIMATE = 0.5;

// The session writers below are exported for the product session commands
// (product/session.ts). A button and a chat turn open and pause a session
// through the same code. Each write is conditional on the state it expects,
// so a repeated or concurrent command changes nothing.

// One learner, one open session. Two starts can arrive together (two tabs, or
// the web app and a chat turn), so the check and the insert run under a row
// lock on the learner's profile: the second start waits, then finds the
// session the first one opened and creates nothing.
export async function openStudySession(
  profileId: string,
  topic:     string | null,
  subjects:  Array<{ id: string; name: string }>,
  now:       Date,
  // Known when the session starts from a plan block rather than a sentence.
  // label: what a session with no topic is on (a task's title); kept as its focus.
  planned:   { subjectId?: string | null; durationMinutes?: number | null; label?: string | null } = {},
): Promise<void> {
  // A session that starts from a plan block or a Knowledge topic arrives
  // with its subject, and that subject is the authority. Only a start with
  // no subject (a chat turn) is resolved from the topic.
  const match = !planned.subjectId && topic ? await resolveTopicSubject(topic, subjects) : null;
  let started: { subjectId: string; topicName: string } | null = null;
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "NovaAcademicProfile" WHERE id = ${profileId} FOR UPDATE`;

    const open = await tx.novaStudySession.findFirst({
      where:  { profileId, status: { in: OPEN_STATUSES } },
      select: ABANDON_SELECT,
    });
    // A session nobody came back to does not stand in the way of a new one.
    const stale = open ? abandonmentOf(open, now) : null;
    if (open && !(stale && await abandonRow(tx, open, stale))) return;

    const subjectId = planned.subjectId ?? match?.subjectId ?? null;
    const topicName = topic ? (match?.resolvedName ?? normalizeTopicName(topic)) : null;
    if (subjectId && topicName) started = { subjectId, topicName };
    await tx.novaStudySession.create({
      data: {
        profileId,
        subjectId,
        // The topic's existing spelling when it is one the student already has.
        topicName,
        plannedDurationMinutes: planned.durationMinutes ?? null,
        currentFocus:    planned.label ?? null,
        durationMinutes: 0,
        activityType:    "active",
        status:          "in_progress",
        sessionDate:     now,
      },
    });
  }).catch(err => { started = null; console.error("[nova:session] start failed", err); });
  // Starting a session on a topic not yet started moves it to in progress
  // (topic-status.ts). Never to completed.
  const s0 = started as { subjectId: string; topicName: string } | null;
  if (s0) await markTopicStarted(s0.subjectId, s0.topicName, now).catch(() => false);
}

// A running session's length, changed by the learner: longer, shorter, or 0
// for no time limit. Guarded on it still being open, so a session ended a
// moment ago is not changed. Its study time is untouched.
export async function setSessionLength(sessionId: string, minutes: number): Promise<boolean> {
  const done = await prisma.novaStudySession.updateMany({ where: { id: sessionId, status: { in: OPEN_STATUSES } }, data: { plannedDurationMinutes: minutes } });
  return done.count === 1;
}

// A running session's own details (Quick Focus): its title, when it has no
// topic (a topic session is named by its topic), and a category and a
// description. Only while it is open; nothing about its time changes.
export async function setSessionDetails(
  sessionId: string,
  details: { title?: string | null; category?: string | null; description?: string | null },
  current: { topicName: string | null; details: { category: string | null; description: string | null } | null },
): Promise<boolean> {
  const next = {
    category:    details.category    !== undefined ? details.category    : current.details?.category ?? null,
    description: details.description !== undefined ? details.description : current.details?.description ?? null,
  };
  const done = await prisma.novaStudySession.updateMany({
    where: { id: sessionId, status: { in: OPEN_STATUSES } },
    data: {
      ...(details.title !== undefined && current.topicName === null ? { currentFocus: details.title } : {}),
      focusDetails: next,
    },
  });
  return done.count === 1;
}

// What a running session with no topic was on, chosen by the learner before
// ending it: one of their own active topics (looked up here, by subject and
// name, any case). Guarded on the session still being open and still having
// no topic, so it never replaces a topic. The topic's own spelling is kept.
export async function setSessionTopic(profileId: string, sessionId: string, subjectId: string, topicName: string): Promise<string | null> {
  const topic = await prisma.novaTopicMastery.findFirst({
    where:  { subjectId, subject: { profileId }, archivedAt: null, name: { equals: likeLiteral(topicName.trim()), mode: "insensitive" } },
    select: { name: true },
  });
  if (!topic) return null;
  const done = await prisma.novaStudySession.updateMany({
    where: { id: sessionId, profileId, status: { in: OPEN_STATUSES }, topicName: null },
    data:  { subjectId, topicName: topic.name },
  });
  return done.count === 1 ? topic.name : null;
}

// A finished session with no topic, filed afterwards (bug batch 28 Nov, items
// 3/4). Conditional on it being this learner's, completed, and still on no
// topic, so a session is filed once and an earlier choice is never replaced.
// Its time, report and every other field stay as they are.
export async function fileEndedSession(profileId: string, sessionId: string, subjectId: string, topicName: string): Promise<string | null> {
  const topic = await prisma.novaTopicMastery.findFirst({
    where:  { subjectId, subject: { profileId }, archivedAt: null, name: { equals: likeLiteral(topicName.trim()), mode: "insensitive" } },
    select: { name: true },
  });
  if (!topic) return null;
  const done = await prisma.novaStudySession.updateMany({
    where: { id: sessionId, profileId, status: "completed", topicName: null },
    data:  { subjectId, topicName: topic.name },
  });
  if (done.count === 1) await markTopicStarted(subjectId, topic.name).catch(() => false);
  return done.count === 1 ? topic.name : null;
}

// An End more than two hours past the plan (owner decision 28 Nov, PR #113
// B.1): the End is recorded in full (report, mastery, Learning DNA), then
// its time waits for the learner: marked unconfirmed, it is in none of
// Progress's numbers (nor Learning DNA's) until they confirm or trim it.
export async function markUnconfirmed(profileId: string, sessionId: string, now: Date): Promise<boolean> {
  const row = await prisma.novaStudySession.findFirst({ where: { id: sessionId, profileId, status: "completed" }, select: { executionReport: true } });
  if (!row) return false;
  const report = (row.executionReport && typeof row.executionReport === "object" ? row.executionReport : {}) as Record<string, unknown>;
  const done = await prisma.novaStudySession.updateMany({
    where: { id: sessionId, profileId, status: "completed" },
    data:  { status: UNCONFIRMED_STATUS, executionReport: { ...report, autoClosed: AUTO_SAVED_RUNNING, endedBy: "learner", awaitingConfirm: true } as object },
  });
  if (done.count === 1) await refreshLearningDna(profileId, now).catch(err => console.error("[nova:dna] refresh failed", err));
  return done.count === 1;
}

// The learner's word on an unconfirmed session's time: all of it, or less.
// Then it counts like any session. Only theirs, only once, never more than recorded.
export async function confirmSessionTime(profileId: string, sessionId: string, minutes: number): Promise<{ minutes: number } | null> {
  const row = await prisma.novaStudySession.findFirst({ where: { id: sessionId, profileId, status: UNCONFIRMED_STATUS }, select: { durationMinutes: true, executionReport: true } });
  if (!row) return null;
  const kept = Math.max(0, Math.min(row.durationMinutes, Math.round(minutes)));
  const report = (row.executionReport && typeof row.executionReport === "object" ? row.executionReport : {}) as Record<string, unknown>;
  const done = await prisma.novaStudySession.updateMany({
    where: { id: sessionId, profileId, status: UNCONFIRMED_STATUS },
    data:  { status: "completed", durationMinutes: kept, executionReport: { ...report, confirmed: true, recordedMinutes: row.durationMinutes } as object },
  });
  if (done.count === 1) await refreshLearningDna(profileId, new Date()).catch(err => console.error("[nova:dna] refresh failed", err));
  return done.count === 1 ? { minutes: kept } : null;
}

// ── Sessions nobody came back to ──────────────────────────────────────────────
// The rule is engines/session-clock.ts (sessionAbandonment). These are its
// only writers: the tick's sweep, a Start over a session left open, and a
// Pause or Resume that arrives past the limit. Ending is not one of them (see
// endStudySession): the limit is for sessions nobody is attending, and an End
// is someone attending. Once a session is abandoned, nothing reopens it.

const ABANDON_SELECT = {
  id: true, profileId: true, sessionDate: true, status: true, pausedAt: true,
  totalPausedMinutes: true, totalPausedSeconds: true, plannedDurationMinutes: true,
} as const;
type AbandonRow = {
  id: string; profileId: string; sessionDate: Date; status: string; pausedAt: Date | null;
  totalPausedMinutes: number; totalPausedSeconds: number; plannedDurationMinutes: number | null;
};

const abandonmentOf = (row: AbandonRow, now: Date): Abandonment | null => sessionAbandonment({
  startedAt: row.sessionDate, status: row.status, pausedAt: row.pausedAt,
  totalPausedSeconds: pausedSecondsOf(row), plannedDurationMinutes: row.plannedDurationMinutes,
}, now);

// Conditional on the session still being as it was judged: a resume, an end
// or another tick that got there first leaves this with nothing to do. No
// report is written and no engine is fed, so nothing here can move mastery.
async function abandonRow(
  db:      Pick<typeof prisma, "novaStudySession">,
  row:     AbandonRow,
  verdict: Abandonment,
): Promise<boolean> {
  // Paused too long: saved as completed with the time up to the pause, marked
  // so the learner is told. Left running: abandoned (engines/session-clock.ts).
  const closure = sessionClosure(verdict);
  const closed = await db.novaStudySession.updateMany({
    where: { id: row.id, status: row.status, pausedAt: row.pausedAt },
    data:  {
      status: closure.status, durationMinutes: closure.durationMinutes,
      ...(closure.autoClosed ? { executionReport: { autoClosed: closure.autoClosed, pausedAt: row.pausedAt?.toISOString() ?? null } } : {}),
    },
  });
  if (closed.count === 1) {
    console.log(JSON.stringify({ layer: "nova:session", sessionId: row.id, profileId: row.profileId, outcome: closure.autoClosed ? "auto_saved" : "abandoned", reason: verdict.reason, minutes: closure.durationMinutes }));
  }
  return closed.count === 1;
}

// ── For the scheduler (services/schedulerIdle.ts) ─────────────────────────────
// The open sessions as the sweep reads them, and whether the sweep would
// close any of them at moment t: the same rule (abandonmentOf), so a tick
// that would close a session is never skipped.
export type OpenSessionRow = AbandonRow;

export async function openSessionsForSweep(): Promise<OpenSessionRow[]> {
  return prisma.novaStudySession.findMany({ where: { status: { in: OPEN_STATUSES } }, select: ABANDON_SELECT });
}

export function anySessionAbandonableAt(rows: readonly OpenSessionRow[], t: Date): boolean {
  return rows.some(row => abandonmentOf(row, t) !== null);
}

// true: the session was past its limit and is now closed as abandoned.
export async function abandonIfStale(sessionId: string, now: Date): Promise<boolean> {
  const row = await prisma.novaStudySession.findUnique({ where: { id: sessionId }, select: ABANDON_SELECT });
  const verdict = row ? abandonmentOf(row, now) : null;
  return row !== null && verdict !== null && abandonRow(prisma, row, verdict);
}

// Every open session past its limit, for one learner or for all of them.
// Run by the proactive tick before it looks at anyone, so a forgotten timer
// stops holding back that learner's messages on the next tick.
export async function abandonStaleSessions(now: Date, profileId?: string): Promise<number> {
  const open = await prisma.novaStudySession.findMany({
    where:  { status: { in: OPEN_STATUSES }, ...(profileId ? { profileId } : {}) },
    select: ABANDON_SELECT,
  });
  let closed = 0;
  for (const row of open) {
    const verdict = abandonmentOf(row, now);
    if (verdict && await abandonRow(prisma, row, verdict)) closed++;
  }
  return closed;
}

export async function pauseStudySession(sessionId: string, now: Date): Promise<void> {
  if (await abandonIfStale(sessionId, now).catch(() => false)) return;
  await prisma.novaStudySession.updateMany({
    where: { id: sessionId, status: "in_progress" },
    data: {
      status:   "paused",
      pausedAt: now,
      pauseCount: { increment: 1 },
    },
  }).catch(() => {});
}

export async function resumeStudySession(sessionId: string, now: Date): Promise<void> {
  if (await abandonIfStale(sessionId, now).catch(() => false)) return;
  const session = await prisma.novaStudySession.findUnique({
    where:  { id: sessionId },
    select: { pausedAt: true, totalPausedMinutes: true, totalPausedSeconds: true },
  });
  if (!session?.pausedAt) return;

  const totalPaused = pausedSecondsOf(session) + pauseLengthSeconds(session.pausedAt, now);

  // Conditional on the pause being the one that was read: a second resume
  // finds it gone and adds nothing.
  await prisma.novaStudySession.updateMany({
    where: { id: sessionId, status: "paused", pausedAt: session.pausedAt },
    data: {
      status:             "in_progress",
      pausedAt:           null,
      totalPausedSeconds: totalPaused,
      totalPausedMinutes: Math.floor(totalPaused / 60),
    },
  }).catch(() => {});
}

// Pausing and resuming are not written here: break_recommendation and
// resume_session go through pauseStudySession / resumeStudySession, the one
// place the pause clock is kept.
async function applySessionWriteBack(
  sessionId: string,
  wb:        SessionAction["writeBack"],
): Promise<void> {
  const data: Record<string, unknown> = {};

  if (wb.confusionPoint) {
    const session = await prisma.novaStudySession.findUnique({
      where:  { id: sessionId },
      select: { confusionPoints: true },
    });
    const existing = session?.confusionPoints ?? [];
    if (!existing.includes(wb.confusionPoint)) {
      data["confusionPoints"] = [...existing, wb.confusionPoint];
    }
  }

  if (wb.topicCompleted) {
    const session = await prisma.novaStudySession.findUnique({
      where:  { id: sessionId },
      select: { topicsCompleted: true },
    });
    const existing = session?.topicsCompleted ?? [];
    if (!existing.includes(wb.topicCompleted)) {
      data["topicsCompleted"] = [...existing, wb.topicCompleted];
    }
  }

  if (wb.energyLevel) data["energyLevel"] = wb.energyLevel;

  if (Object.keys(data).length === 0) return;

  await prisma.novaStudySession.update({
    where: { id: sessionId },
    data,
  }).catch(() => {});
}

async function closeStudySession(sessionId: string, now: Date): Promise<void> {
  const session = await prisma.novaStudySession.findUnique({
    where:  { id: sessionId },
    select: { sessionDate: true, status: true, pausedAt: true, totalPausedMinutes: true, totalPausedSeconds: true },
  });
  if (!session) return;

  const seconds = sessionElapsedSeconds({
    startedAt: session.sessionDate, status: session.status, pausedAt: session.pausedAt,
    totalPausedSeconds: pausedSecondsOf(session),
  }, now);

  await prisma.novaStudySession.updateMany({
    where: { id: sessionId, status: { in: OPEN_STATUSES } },
    data:  { status: "completed", durationMinutes: Math.max(1, Math.floor(seconds / 60)) },
  }).catch(() => {});
}

async function endStudySession(
  sessionId:      string,
  sessionContext: SessionContext,
  evidence:       SessionEvidence,
  subjects:       Array<{ id: string; name: string }>,
  now:            Date,
): Promise<boolean> {
  // An End is the learner saying they were here, so it is never judged
  // against the abandonment limit: a session that is still open is ended as
  // a session, with all of its study time, however far past its plan it ran.
  //
  // End and the abandonment sweep race on one row, and the row decides: each
  // is a single conditional UPDATE on the session still being open, so the
  // database lets exactly one of them through. Whichever commits first owns
  // the outcome; the other matches no row and writes nothing. An End that
  // finds the session already abandoned returns false here, and nothing is
  // counted.
  // 1. Produce execution report (pure function — no DB)
  const report = buildExecutionReport(sessionContext, null, evidence, now);

  // 2. Close session with report + accurate duration. Conditional on the
  //    session still being open: only the call that closes it goes on to
  //    feed the engines, so a report is consumed exactly once.
  const closed = await prisma.novaStudySession.updateMany({
    where: { id: sessionId, status: { in: OPEN_STATUSES } },
    data: {
      status:          "completed",
      durationMinutes: report.actualDurationMinutes,
      focusQuality:    report.focusQuality,
      executionReport: JSON.parse(JSON.stringify(report)) as object,
    },
  }).then(r => r.count === 1).catch(err => { console.error("[nova:session] end failed", err); return false; });
  if (!closed) return false;

  // 3. Feed all long-term engines from the execution report.
  //    This is the ONLY place that uses source="session_report".
  await consumeExecutionReport(report, subjects, now);
  return true;
}

// ── consumeExecutionReport ────────────────────────────────────────────────────
// Single entry point for session evidence → long-term engine writes.
// ALL callers that have a SessionExecutionReport MUST go through here.
// NEVER call updateTopicMastery("session_report") from anywhere else.

async function consumeExecutionReport(
  report:   SessionExecutionReport,
  subjects: Array<{ id: string; name: string }>,
  now:      Date,
): Promise<void> {
  // Knowledge: FSRS update for every topic covered in the session
  await Promise.allSettled(report.masteryUpdates.map(u =>
    updateTopicMastery(u.subjectId, u.topicName, u.confidence, now, "session_report", report.sessionId)
  ));

  // Learning DNA: recomputed from the learner's recent sessions, this one
  // included. One session never sets a value by itself (learning-dna-engine.ts).
  await refreshLearningDna(report.profileId, now).catch(err => console.error("[nova:dna] refresh failed", err));
}

// ── The learner's own note on a finished session ──────────────────────────────
// Three short answers they may give after ending a session (what got done,
// what got in the way, the next step), kept on the session as they wrote
// them. It is theirs to read back. It is not a rating: it feeds no mastery,
// no review schedule, no Learning DNA and no consolidation, and nothing here
// reads it into any of those.
//
// Written once. The write is guarded on the session being this learner's,
// finished, and still without a note, so a repeated or concurrent save
// changes nothing.
export async function saveSessionNote(profileId: string, sessionId: string, text: string): Promise<"saved" | "exists" | "not_found"> {
  const written = await prisma.novaStudySession.updateMany({
    where: { id: sessionId, profileId, status: "completed", reflectionText: null },
    data:  { reflectionText: text },
  });
  if (written.count > 0) return "saved";
  const row = await prisma.novaStudySession.findFirst({
    where:  { id: sessionId, profileId, status: "completed" },
    select: { id: true },
  });
  return row ? "exists" : "not_found";
}

// The note from the learner's most recent finished session on a topic that has one.
export async function latestSessionNote(profileId: string, subjectId: string, topicName: string): Promise<{ text: string | null; date: Date } | null> {
  const row = await prisma.novaStudySession.findFirst({
    where:   { profileId, subjectId, status: "completed", reflectionText: { not: null }, topicName: { equals: topicName, mode: "insensitive" } },
    orderBy: { sessionDate: "desc" },
    select:  { reflectionText: true, sessionDate: true },
  });
  return row ? { text: row.reflectionText, date: row.sessionDate } : null;
}

// Calibration (MASTERY_V2, 29 Nov): the memory strength Kivo predicted for the
// topic just before this session, stored beside the learner's rating in the
// session's report, so it can later be checked whether low strength really
// goes with "Struggled". Bookkeeping only: nothing reads it back.
export async function recordPredictedStrength(sessionId: string, percent: number | null): Promise<void> {
  const row = await prisma.novaStudySession.findUnique({ where: { id: sessionId }, select: { executionReport: true } });
  if (!row?.executionReport || typeof row.executionReport !== "object") return;
  await prisma.novaStudySession.update({ where: { id: sessionId }, data: { executionReport: { ...(row.executionReport as object), predictedStrength: percent } } });
}
