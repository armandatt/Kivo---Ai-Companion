// Memory strength (MASTERY_V2, 29 Nov): every constant in one place, to tune.
// docs/product/MASTERY.md explains each one.

export type Rating = "struggled" | "okay" | "good" | "crushed_it";

export const MEMORY = {
  // Stability (days) after the first finished session, by its rating.
  firstStability: { struggled: 1, okay: 2, good: 4, crushed_it: 6 } as Record<Rating, number>,
  // Each later session multiplies stability by its rating's factor (never below 1).
  growth: { struggled: 1.2, okay: 1.8, good: 2.5, crushed_it: 3.0 } as Record<Rating, number>,
  // A session this soon after the previous one counts at this share of its effect (cramming).
  crammingHours: 12,
  crammingShare: 0.5,
  maxStabilityDays: 180,
  // Review when strength would fall to this.
  reviewAt: 0.7,
  // Label bands on strength today.
  strongFrom: 0.85,
  solidFrom: 0.7,
  gettingThereFrom: 0.5,
  // Only finished focus sessions this long count (Progress's rule).
  minMinutes: 10,
  // A session with no rating is counted as this (said so in the explanation).
  unratedAs: "okay" as Rating,
} as const;

export const RATING_WORD: Record<Rating, string> = { struggled: "Struggled", okay: "Okay", good: "Good", crushed_it: "Crushed it" };
