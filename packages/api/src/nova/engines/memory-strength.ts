// ─── Memory strength (MASTERY_V2, 29 Nov) ─────────────────────────────────────
// "How likely you are to remember this topic today": a spaced-review estimate
// from finished focus sessions of MEMORY.minMinutes or more and the learner's
// own "How did it go?". Pure: no database, no clock of its own, no model.
//
//   stability S (days)  first session: MEMORY.firstStability[rating]
//                       each later one: S × growth[rating] (half the gain when
//                       under crammingHours after the previous), ≤ maxStabilityDays
//   strength today      R = e^(−t / S), t = days since the last session
//   next review         last + S × ln(1 / reviewAt)
//   label               Strong ≥ 85%, Solid ≥ 70%, Getting there ≥ 50%, else
//                       Shaky; no session: New. One session: "early estimate",
//                       never Strong.
//
// The percent is worked out from the same rounded figures the explanation
// shows (days and stability to one decimal), so the shown working gives
// exactly the shown number. Topic status (the learner's word) is a different
// thing and never enters here.

import { MEMORY, RATING_WORD, type Rating } from "./memory-strength.config";

export type MemoryLabel = "new" | "strong" | "solid" | "getting_there" | "shaky";
export const MEMORY_LABEL_TEXT: Record<MemoryLabel, string> = { new: "New", strong: "Strong", solid: "Solid", getting_there: "Getting there", shaky: "Shaky" };

export interface MemorySession { at: Date; minutes: number; outcome: string | null; timed: boolean }
export interface MemoryStep { at: string; rating: Rating; rated: boolean; factor: number | null; halved: boolean; stabilityAfter: number }
export interface MemoryStrength {
  label: MemoryLabel;
  percent: number | null;          // 0–100, null for New
  stabilityDays: number | null;    // one decimal
  daysSince: number | null;        // one decimal
  lastStudiedAt: string | null;
  nextReviewAt: string | null;
  reviewInDays: number | null;     // whole days, 0 = today or overdue
  sessions: number;
  early: boolean;
  lastRating: Rating | null;
  steps: MemoryStep[];             // the newest MEMORY_STEPS_SHOWN
}
export const MEMORY_STEPS_SHOWN = 8;

const DAY = 86_400_000;
const r1 = (n: number) => Math.round(n * 10) / 10;
const asRating = (o: string | null): { rating: Rating; rated: boolean } =>
  o === "struggled" || o === "okay" || o === "good" || o === "crushed_it" ? { rating: o, rated: true } : { rating: MEMORY.unratedAs, rated: false };

export const NEW_MEMORY: MemoryStrength = { label: "new", percent: null, stabilityDays: null, daysSince: null, lastStudiedAt: null, nextReviewAt: null, reviewInDays: null, sessions: 0, early: false, lastRating: null, steps: [] };

export function labelFor(strength: number, sessions: number): MemoryLabel {
  if (sessions === 0) return "new";
  if (strength >= MEMORY.strongFrom && sessions > 1) return "strong";
  if (strength >= MEMORY.solidFrom) return "solid";
  if (strength >= MEMORY.gettingThereFrom) return "getting_there";
  return "shaky";
}

export function memoryStrength(all: MemorySession[], now: Date): MemoryStrength {
  const sessions = all.filter(s => s.timed && s.minutes >= MEMORY.minMinutes && s.at.getTime() <= now.getTime()).sort((a, b) => a.at.getTime() - b.at.getTime());
  if (sessions.length === 0) return NEW_MEMORY;
  const steps: MemoryStep[] = [];
  let S = 0;
  let prev: Date | null = null;
  for (const s of sessions) {
    const { rating, rated } = asRating(s.outcome);
    if (prev === null) {
      S = MEMORY.firstStability[rating];
      steps.push({ at: s.at.toISOString(), rating, rated, factor: null, halved: false, stabilityAfter: r1(S) });
    } else {
      const halved = s.at.getTime() - prev.getTime() < MEMORY.crammingHours * 3_600_000;
      const full = MEMORY.growth[rating];
      const factor = halved ? 1 + (full - 1) * MEMORY.crammingShare : full;
      S = Math.min(MEMORY.maxStabilityDays, S * Math.max(1, factor));
      steps.push({ at: s.at.toISOString(), rating, rated, factor: Math.round(factor * 100) / 100, halved, stabilityAfter: r1(S) });
    }
    prev = s.at;
  }
  const last = sessions[sessions.length - 1]!;
  const stabilityDays = r1(S);
  const daysSince = r1(Math.max(0, now.getTime() - last.at.getTime()) / DAY);
  const strength = Math.exp(-daysSince / stabilityDays);
  const percent = Math.round(strength * 100);
  const reviewAt = new Date(last.at.getTime() + stabilityDays * Math.log(1 / MEMORY.reviewAt) * DAY);
  return {
    label: labelFor(percent / 100, sessions.length), percent, stabilityDays, daysSince,
    lastStudiedAt: last.at.toISOString(), nextReviewAt: reviewAt.toISOString(),
    reviewInDays: Math.max(0, Math.ceil((reviewAt.getTime() - now.getTime()) / DAY)),
    sessions: sessions.length, early: sessions.length === 1, lastRating: asRating(last.outcome).rating,
    steps: steps.slice(-MEMORY_STEPS_SHOWN),
  };
}

const daysWord = (d: number) => (d < 1 ? (d === 0 ? "today" : "less than a day ago") : `${d} day${d === 1 ? "" : "s"} ago`);
const inDays = (d: number) => (d <= 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`);

// One line for a card's hover: "3 sessions · last 2 days ago · rated Good · review in 4 days".
export function memoryLine(m: MemoryStrength): string {
  if (m.sessions === 0) return "No finished session of 10 minutes or more yet";
  return [`${m.sessions} session${m.sessions === 1 ? "" : "s"}`, `last ${daysWord(m.daysSince!)}`, m.lastRating ? `rated ${RATING_WORD[m.lastRating]}` : null, `review ${inDays(m.reviewInDays!)}`, m.early ? "early estimate" : null].filter(Boolean).join(" · ");
}

// The working, in the learner's own numbers, for "How this is calculated".
export function memoryWorking(m: MemoryStrength): { formula: string; mine: string; growth: string[]; review: string } | null {
  if (m.sessions === 0) return null;
  const growth = m.steps.map((s, i) => {
    const word = `${RATING_WORD[s.rating]}${s.rated ? "" : " (no rating given, counted as Okay)"}`;
    if (s.factor === null) return `First session, rated ${word}: stability starts at ${s.stabilityAfter} days.`;
    return `${i === 0 ? "Then" : "Next"} a session rated ${word}: ×${s.factor}${s.halved ? " (half effect: under 12 hours after the one before)" : ""} → ${s.stabilityAfter} days.`;
  });
  return {
    formula: "strength = e^(−days since last study ÷ stability)",
    mine: `Last studied ${m.daysSince} days ago, stability ${m.stabilityDays} days → e^(−${m.daysSince} ÷ ${m.stabilityDays}) = ${m.percent}%.`,
    growth,
    review: `Review ${inDays(m.reviewInDays!)} keeps it above ${Math.round(MEMORY.reviewAt * 100)}%.`,
  };
}
