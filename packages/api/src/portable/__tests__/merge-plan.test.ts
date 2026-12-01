// Updating a map imported before (1 Dec): planMerge adds only what the map
// lacks and never changes what the learner has.
import { planMerge } from "../import";
import type { MapPackage } from "../map-package";
import type { StudyStructure } from "../../nova/product/setup-edit.types";

const pkg = {
  format: "kivo-map-2", title: "IMD", description: null, license: "cc-by-4.0",
  attribution: { creator: null, source: null, packageId: null, exportedAt: null },
  subjects: [{ ref: "s1", name: "IMD", parentRef: null }, { ref: "s2", name: "Monsoon", parentRef: "s1" }, { ref: "s3", name: "Cyclones", parentRef: "s1" }],
  topics: [
    { ref: "t1", subjectRef: "s2", name: "Onset", parentRef: null, kind: null, position: 0, details: { explanation: "New words" } },
    { ref: "t2", subjectRef: "s2", name: "Break spells", parentRef: null, kind: null, position: 1 },
    { ref: "t3", subjectRef: "s3", name: "Naming", parentRef: null, kind: null, position: 0 },
  ],
  notes: [
    { ref: "n1", title: "Onset dates", body: "Theirs.", subjectRef: "s2", topicName: "Onset" },
    { ref: "n2", title: "Break spells", body: "New.", subjectRef: "s2", topicName: null },
  ],
  resources: [], assets: [],
  tasks: [{ ref: "k1", title: "Revise onset", subjectRef: "s2", topicName: null, parentRef: null, priority: null, estimatedMinutes: null, waitsOn: [] }, { ref: "k2", title: "Step", subjectRef: "s2", topicName: null, parentRef: "k1", priority: null, estimatedMinutes: null, waitsOn: [] }],
  excluded: { noteImages: 0, privateNotes: 0, learningState: true },
} as unknown as MapPackage;

const structure = {
  version: "v", subjects: [
    { id: "R", name: "IMD (imported)", parentId: null, dates: 0, topics: [] },
    { id: "M", name: "Monsoon", parentId: "R", dates: 0, topics: [{ id: "o", name: "Onset", hasHistory: true, parentId: null }] },
  ],
} as unknown as StudyStructure;

test("matches the map by name, adds only what is missing, keeps the learner's notes, tasks and topic details", () => {
  const p = planMerge(pkg, structure, ["R"], { notes: [{ title: "Onset dates", subjectId: "M" }], tasks: [{ title: "Revise onset", subjectId: "M" }] });
  expect(p.names).toEqual({ s1: "IMD (imported)", s2: "Monsoon", s3: "Cyclones" });
  expect(p.adds).toEqual({ subjects: 1, topics: 2, notes: 1, links: 0, tasks: 0 });
  expect(p.kept).toEqual({ notes: 1, tasks: 2 });
  expect(p.pkg.notes.map(n => n.ref)).toEqual(["n2"]);
  expect(p.pkg.topics.find(t => t.ref === "t1")!.details).toBeUndefined();
  expect(p.loose.sort()).toEqual(["s1", "s2", "t1"]);
});
