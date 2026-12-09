import { checkOnboardingV4, goalWords, isOnboardingV4, ONBOARDING_V4, signupDeadlineIn } from "../product/onboarding-answers";
import { profileFromAnswersV4 } from "../product/onboarding-completion";


// As the v3 test: the schedule payload comes from a module the test need not load.
jest.mock("../../services/mentorIntake.service", () => ({ buildOnboardingSchedulePayload: () => ({ nextMessageTime: null }) }));

const TODAY = "2026-12-08";

describe("onboarding v4: one page, two questions", () => {
  it("accepts their words, a chip, or both, and a deadline or none", () => {
    expect(checkOnboardingV4({ version: 4, goal: { text: "  OS and DBMS  for sem 5 " }, deadline: null }, TODAY))
      .toEqual({ ok: true, answers: { goal: { text: "OS and DBMS for sem 5", kind: null }, deadline: null } });
    expect(checkOnboardingV4({ version: 4, goal: { kind: "exam" }, deadline: "2027-01-20" }, TODAY))
      .toEqual({ ok: true, answers: { goal: { text: null, kind: "exam" }, deadline: "2027-01-20" } });
    expect(isOnboardingV4({ version: ONBOARDING_V4 })).toBe(true);
  });

  it("needs a goal unless they start from a roadmap or a template", () => {
    expect(checkOnboardingV4({ goal: {}, deadline: null }, TODAY)).toMatchObject({ ok: false, field: "goal" });
    expect(checkOnboardingV4({ start: "import", goal: {}, deadline: null }, TODAY)).toMatchObject({ ok: true });
    expect(checkOnboardingV4({ goal: { kind: "astrology" } }, TODAY)).toMatchObject({ ok: false, field: "goal" });
    expect(checkOnboardingV4({ goal: { text: "x".repeat(301) } }, TODAY)).toMatchObject({ ok: false, field: "goal" });
  });

  it("refuses a deadline that is not a day, has passed, or is too far", () => {
    expect(checkOnboardingV4({ goal: { kind: "exam" }, deadline: "2026-02-30" }, TODAY)).toMatchObject({ ok: false, field: "deadline" });
    expect(checkOnboardingV4({ goal: { kind: "exam" }, deadline: "2026-12-07" }, TODAY)).toMatchObject({ ok: false, field: "deadline" });
    expect(checkOnboardingV4({ goal: { kind: "exam" }, deadline: "2030-01-01" }, TODAY)).toMatchObject({ ok: false, field: "deadline" });
    expect(checkOnboardingV4({ goal: { kind: "exam" }, deadline: TODAY }, TODAY)).toMatchObject({ ok: true });
  });

  it("writes the goal as Nova's first goal and leaves the creature to be named", () => {
    const { profileData } = profileFromAnswersV4({ goal: { text: null, kind: "certification" }, deadline: "2027-03-01" }, "Asia/Kolkata");
    expect(profileData).toMatchObject({
      onboardingComplete: true, primaryGoal30d: "A certification", creatureName: "Kio", timezone: "Asia/Kolkata",
      onboardingAnswers: { version: 4, learningContexts: ["working"], deadline: "2027-03-01", creatureNamed: false },
    });
    expect(profileFromAnswersV4({ goal: { text: null, kind: null }, deadline: null }, undefined).profileData.primaryGoal30d).toBeNull();
    expect(goalWords({ goal: { text: "DSA", kind: "exam" }, deadline: null })).toBe("DSA");
  });

  it("reads the deadline back for the planner, with the chip's kind of date", () => {
    expect(signupDeadlineIn({ version: 4, goal: { text: "GATE CS", kind: "exam" }, deadline: "2027-02-07" }))
      .toEqual({ title: "GATE CS", date: "2027-02-07", kind: "exam" });
    expect(signupDeadlineIn({ version: 4, goal: { kind: "interview_prep" }, deadline: "2027-01-05" })?.kind).toBe("interview");
    expect(signupDeadlineIn({ version: 4, goal: { kind: "exam" }, deadline: null })).toBeNull();
    expect(signupDeadlineIn({ version: 3, deadline: "2027-01-05" })).toBeNull();
  });
});
