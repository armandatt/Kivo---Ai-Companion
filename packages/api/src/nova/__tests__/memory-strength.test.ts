import { memoryStrength, memoryWorking, memoryLine } from "../engines/memory-strength";

const DAY = 86_400_000;
const T0 = new Date("2026-11-01T10:00:00Z");
const at = (days: number) => new Date(T0.getTime() + days * DAY);
const s = (days: number, outcome: string | null, minutes = 25) => ({ at: at(days), minutes, outcome, timed: true });

describe("memory strength (MASTERY_V2)", () => {
  test("no sessions: New, no bar", () => {
    const m = memoryStrength([], at(0));
    expect([m.label, m.percent]).toEqual(["new", null]);
    expect(memoryWorking(m)).toBeNull();
  });
  test("sessions under 10 minutes, or self-reported, do not count", () => {
    expect(memoryStrength([s(0, "good", 9), { ...s(0, "good"), timed: false }], at(1)).label).toBe("new");
  });
  test("one Struggled session today: early estimate, about 100%, fading fast", () => {
    const now = memoryStrength([s(0, "struggled")], at(0));
    expect(now.early).toBe(true);
    expect(now.percent).toBe(100);
    expect(now.label).toBe("solid"); // never Strong on one session
    const twoDays = memoryStrength([s(0, "struggled")], at(2));
    expect(twoDays.percent).toBe(14); // e^(-2/1)
    expect(twoDays.label).toBe("shaky");
  });
  test("three Good sessions then 30 days idle: Shaky", () => {
    const m = memoryStrength([s(0, "good"), s(2, "good"), s(6, "good")], at(36));
    expect(m.stabilityDays).toBe(25); // 4 × 2.5 × 2.5
    expect(m.label).toBe("shaky");
  });
  test("Crushed it after a long gap raises stability; cramming counts half", () => {
    const before = memoryStrength([s(0, "good")], at(40));
    const after = memoryStrength([s(0, "good"), s(40, "crushed_it")], at(40));
    expect(after.stabilityDays!).toBeGreaterThan(before.stabilityDays!);
    expect(after.stabilityDays).toBe(12);
    const crammed = memoryStrength([s(0, "good"), s(0.2, "crushed_it")], at(1));
    expect(crammed.stabilityDays).toBe(8); // ×2 (half of the ×3 gain)
    expect(crammed.steps[1]!.halved).toBe(true);
  });
  test("stability is capped at 180 days", () => {
    const many = Array.from({ length: 12 }, (_, i) => s(i * 30, "crushed_it"));
    expect(memoryStrength(many, at(400)).stabilityDays).toBe(180);
  });

  // Properties, over many seeded histories.
  const rand = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const R = ["struggled", "okay", "good", "crushed_it", null];
  const histories = Array.from({ length: 200 }, (_, k) => {
    const r = rand(k + 1); let d = 0;
    return Array.from({ length: 1 + Math.floor(r() * 7) }, () => { d += r() * 20; return s(d, R[Math.floor(r() * R.length)]!); });
  });
  test("idle, strength only goes down", () => {
    for (const h of histories) {
      const last = h[h.length - 1]!.at.getTime();
      let prev = 101;
      for (let d = 0; d < 60; d += 3) { const p = memoryStrength(h, new Date(last + d * DAY)).percent!; expect(p).toBeLessThanOrEqual(prev); prev = p; }
    }
  });
  test("a session never lowers stability", () => {
    for (const h of histories) for (let i = 1; i < h.length; i++) {
      const end = new Date(h[h.length - 1]!.at.getTime() + DAY);
      expect(memoryStrength(h.slice(0, i + 1), end).stabilityDays!).toBeGreaterThanOrEqual(memoryStrength(h.slice(0, i), end).stabilityDays!);
    }
  });
  test("the shown working recomputes exactly to the bar's number", () => {
    for (const h of histories) {
      const m = memoryStrength(h, new Date(h[h.length - 1]!.at.getTime() + 5.37 * DAY));
      const w = memoryWorking(m)!;
      const [, d, st] = w.mine.match(/e\^\(−([\d.]+) ÷ ([\d.]+)\)/)!;
      expect(Math.round(Math.exp(-Number(d) / Number(st)) * 100)).toBe(m.percent);
      expect(w.mine).toContain(`= ${m.percent}%`);
    }
  });
  test("the hover line", () => {
    expect(memoryLine(memoryStrength([s(0, "good"), s(3, "good"), s(8, "good")], at(10)))).toBe("3 sessions · last 2 days ago · rated Good · review in 7 days");
  });
});
