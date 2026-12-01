// Likely duplicate maps (1 Dec): the dry run's rules (duplicate-maps.ts).
import { baseMapName, duplicatePairs, topicShare } from "../product/duplicate-maps";

describe("likely duplicate maps", () => {
  it("names are the same once (imported), (restored), (copy) or (2) are set aside", () => {
    expect(baseMapName("IMD (imported 2)")).toBe("imd");
    expect(baseMapName("IMD (restored)")).toBe("imd");
    expect(baseMapName("IMD (2)")).toBe("imd");
    expect(baseMapName("IMD (imported) (imported)")).toBe("imd");
    expect(baseMapName("Compiler Design")).toBe("compiler design");
  });

  it("over 80% of the smaller map's topics, with at least 3, is the same map", () => {
    expect(topicShare(["A", "B", "C", "D", "E"], ["a", "b", "c", "d", "x", "y"])).toBe(0.8);
    expect(topicShare(["A", "B"], ["A", "B"])).toBe(0);
    const maps = [
      { id: "1", name: "IMD", createdAt: "2026-11-01", topics: ["A", "B", "C"] },
      { id: "2", name: "IMD (imported)", createdAt: "2026-11-20", topics: [] },
      { id: "3", name: "Weather", createdAt: "2026-11-05", topics: ["a", "b", "c", "d"] },
      { id: "4", name: "Finance", createdAt: "2026-11-05", topics: ["WACC", "NPV", "IRR"] },
    ];
    expect(duplicatePairs(maps)).toEqual([
      { a: "1", b: "2", reason: "same_name", share: 0, older: "1" },
      { a: "1", b: "3", reason: "same_topics", share: 1, older: "1" },
    ]);
  });
});
