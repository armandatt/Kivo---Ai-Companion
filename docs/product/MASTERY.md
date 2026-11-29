# Memory strength (MASTERY_V2)

The bar on a topic: **how likely the learner is to remember it today**. Public
explainer: `/docs/memory-strength` (reads the same constants).

- Engine: `packages/api/src/nova/engines/memory-strength.ts` (pure).
- Constants: `packages/api/src/nova/engines/memory-strength.config.ts` (tune here).
- Loader: `packages/api/src/nova/product/memory.ts` over `focus-history.ts memoryHistory`.
- Flag: `MASTERY_V2=off` turns it off at once (read at call time); the map
  falls back to the old estimate.

## Model

- Evidence: finished, timed focus sessions of 10 minutes or more on the topic
  (Progress's rule), with the learner's "How did it go?". Unrated counts as Okay
  and says so.
- Stability S (days): first session 1 / 2 / 4 / 6 (Struggled / Okay / Good /
  Crushed it); each later session × 1.2 / 1.8 / 2.5 / 3.0. Under 12 h after
  the previous session: half the gain. Capped at 180 days; never lowered.
- Strength today: `R = e^(−t / S)`, t = days since the last session.
- Next review: `last + S × ln(1/0.7)` (≈ 0.36 × S).
- Labels: Strong ≥ 85 % (never on one session), Solid ≥ 70 %, Getting there
  ≥ 50 %, Shaky below; no session: New, no bar. One session: "early estimate".
- Status (Not started / In progress / Completed) is the learner's word and is
  a separate channel: it never changes R, and R never changes it.

The percent is computed from the same rounded numbers the working shows (days
and stability to one decimal), so the shown working gives exactly the bar.

## Where it shows

- Map card: label and bar under the title, in the subject accent; hover gives
  "3 sessions · last 2 days ago · rated Good · review in 4 days".
- Topic panel: "How this is calculated" with the learner's own numbers.
- Kivo Connect (`get_knowledge_map` and other map tools): `label`,
  `memoryStrength`, `stabilityDays`, `lastStudiedAt`, `nextReviewAt`,
  `earlyEstimate`, `why`, `howCalculated`.

## Calibration

When a rated session ends on a topic, the strength predicted just before it
is stored in that session's `executionReport.predictedStrength`, beside its
`outcome`, so it can later be checked whether low strength goes with
Struggled.

## The old bar (before 29 Nov)

`masteryProbability`: first session = the rating's value (0.30 / 0.60 / 0.75 /
0.90); each later session `0.6 × old + 0.4 × value`. Bands: Weak < 40 %,
Developing < 70 %, Solid. It never decayed, so "Solid · 84%" stayed 84 % after
months idle. It still feeds the planner's existing rules; the bar no longer
shows it while MASTERY_V2 is on.
