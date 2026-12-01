// Planner v2 (1 Dec): every weight and limit in one place, to tune.
export const PLAN_V2 = {
  horizonDays: 14,           // deadlines that shape a day
  criticalDays: 3,           // an exam this close makes its unfinished topics must-haves
  reviewShareMax: 0.4,       // of the day's minutes, unless an exam is critical
  itemsMax: 6,               // in the whole day (with what is already there)
  minBlock: 15, maxBlock: 120,
  defaultBlock: 25,
  reviewBlockMax: 20,
  breakEvery: 50, breakMinutes: 5,
  skipPenaltyAfter: 2,       // days skipped in a row before an item shrinks
  // Scores (higher first).
  task: { overdue: 85, today: 80, soon3: 60, soon7: 40, later: 20, high: 10, medium: 4 },
  newTopic: { base: 10, examBase: 50, examPerDayCloser: 4 },
  continueTopic: { base: 30, recentBonus: 10, recentDays: 3, examBase: 40, examPerDayCloser: 3 },
  review: { base: 35, perPointFaded: 0.5, examBonus: 20 },
  skipPenalty: 20,
  // Block length the learner finishes: a planned length counts as finished
  // when its session ran at least this share of it.
  finishedShare: 0.8, fitMinSamples: 3, fitGood: 0.7, fitBad: 0.5,
} as const;
