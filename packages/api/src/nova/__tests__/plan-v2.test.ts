import { blockLength, candidatesOf, draftOf, validatePlan, type PlanInputs, type SnapshotTopic } from "../engines/plan-v2";

const topic = (id: string, over: Partial<SnapshotTopic> = {}): SnapshotTopic => ({ id, name: id, subjectId: "os", subject: "OS", status: "not_started", studiable: true, reviewDue: false, memoryPercent: null, lastStudiedDaysAgo: null, order: 0, ...over });
const base = (over: Partial<PlanInputs> = {}): PlanInputs => ({ budget: 120, slotsLeft: 6, taken: [], topics: [], tasks: [], deadlines: [], sessions: [], skipped: [], everStudied: true, ...over });
const plan = (p: PlanInputs) => { const c = candidatesOf(p); return { ...c, draft: draftOf(p, c.candidates) } };

describe("planner v2", () => {
  test("an exam in 2 days: its unstarted topics lead and are critical", () => {
    const p = base({ topics: [topic("Deadlocks"), topic("Paging", { order: 1 }), topic("Scheduling", { order: 2 }), topic("Graphs", { subjectId: "dsa", subject: "DSA", status: "in_progress", lastStudiedDaysAgo: 1 })], deadlines: [{ kind: "exam", id: "e", title: "OS exam", subjectId: "os", daysLeft: 2 }] });
    const { candidates, draft } = plan(p);
    expect(candidates.slice(0, 3).map(c => c.title)).toEqual(["Deadlocks", "Paging", "Scheduling"]);
    expect(candidates.filter(c => c.critical).length).toBe(3);
    expect(draft.items.slice(0, 3).every(c => c.subject === "OS")).toBe(true);
    expect(draft.items[0]!.reason).toBe("OS exam in 2 days: Deadlocks not started");
  });
  test("a completed topic is never new learning; only a due review", () => {
    const done = plan(base({ topics: [topic("Done", { status: "completed" })] }));
    expect(done.candidates).toHaveLength(0);
    const due = plan(base({ topics: [topic("Done", { status: "completed", reviewDue: true, memoryPercent: 52, lastStudiedDaysAgo: 6 })] }));
    expect(due.candidates[0]!.role).toBe("review");
    expect(due.candidates[0]!.reason).toBe("Review: memory at 52%, last studied 6 days ago");
  });
  test("many reviews, no deadline: most faded first, at most 40% of the day", () => {
    const topics = Array.from({ length: 8 }, (_, i) => topic(`R${i}`, { status: "completed", reviewDue: true, memoryPercent: 30 + i * 5 }));
    const { draft } = plan(base({ budget: 100, topics: [...topics, topic("New1"), topic("New2", { order: 1 })] }));
    const reviews = draft.items.filter(c => c.role === "review");
    expect(reviews[0]!.title).toBe("R0");
    expect(reviews.reduce((s, c) => s + c.minutes, 0)).toBeLessThanOrEqual(40);
  });
  test("45 free minutes: the draft fits them", () => {
    const { draft } = plan(base({ budget: 45, topics: [topic("A"), topic("B", { order: 1 }), topic("C", { order: 2 })], tasks: [{ id: "t", title: "Essay", priority: "high", estimate: 60, dueInDays: 0, subject: null }] }));
    expect(draft.minutes).toBeLessThanOrEqual(45);
  });
  test("finishes 25-minute blocks, abandons 60: blocks of 25", () => {
    const sessions = [...Array.from({ length: 5 }, () => ({ minutes: 25, planned: 25, status: "completed" })), ...Array.from({ length: 3 }, () => ({ minutes: 20, planned: 60, status: "abandoned" }))];
    expect(blockLength(sessions).minutes).toBe(25);
    const { draft } = plan(base({ sessions, topics: [topic("A"), topic("B", { order: 1 })] }));
    expect(draft.items.every(c => c.minutes === 25)).toBe(true);
  });
  test("skipped 3 days running: a shorter block, said so", () => {
    const { candidates } = plan(base({ topics: [topic("Stuck", { status: "in_progress" })], skipped: [{ ref: "topic:Stuck", skippedDays: 3 }] }));
    expect(candidates[0]!.minutes).toBeLessThan(25);
    expect(candidates[0]!.reason).toMatch(/skipped 3 days running/);
  });
  test("a new learner starts with the first topics of the nearest-deadline subject", () => {
    const { draft } = plan(base({ everStudied: false, topics: [topic("A1", { subjectId: "a", subject: "Art" }), topic("M1", { subjectId: "m", subject: "Maths" })], deadlines: [{ kind: "task", id: "x", title: "x", subjectId: "m", daysLeft: 9 }, { kind: "exam", id: "e", title: "Maths test", subjectId: "m", daysLeft: 9 }] }));
    expect(draft.items[0]!.title).toBe("M1");
  });
  test("nothing to do: an empty draft, never invented work", () => {
    const { draft, candidates } = plan(base({ topics: [topic("Done", { status: "completed", memoryPercent: 90 })] }));
    expect(candidates).toHaveLength(0);
    expect(draft.items).toHaveLength(0);
    expect(draft.note).toMatch(/Nothing is due/);
  });
  test("validation: unknown, completed-as-new, over budget, duplicates and missing critical items are refused", () => {
    const p = base({ budget: 60, topics: [topic("Deadlocks"), topic("Done", { status: "completed" })], deadlines: [{ kind: "exam", id: "e", title: "OS exam", subjectId: "os", daysLeft: 1 }] });
    const { candidates } = candidatesOf(p);
    expect(validatePlan([{ ref: "topic:Deadlocks", minutes: 25 }], p, candidates)).toEqual({ ok: true });
    for (const bad of [[{ ref: "topic:Done", minutes: 25 }], [{ ref: "topic:Nope", minutes: 25 }], [{ ref: "topic:Deadlocks", minutes: 90 }], [{ ref: "topic:Deadlocks", minutes: 20 }, { ref: "topic:Deadlocks", minutes: 20 }], []]) {
      expect(validatePlan(bad, p, candidates).ok).toBe(false);
    }
  });
  test("a long task that does not fit is left out, not cut", () => {
    const { draft } = plan(base({ budget: 40, tasks: [{ id: "t", title: "Big", priority: null, estimate: 90, dueInDays: 1, subject: null }] }));
    expect(draft.items).toHaveLength(0);
  });
});
