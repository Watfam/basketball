import test from "node:test";
import assert from "node:assert/strict";
import {
  categoryTotals,
  cleanBlocks,
  clockStarts,
  endClock,
  formatClock,
  generateSkeleton,
  isEmptyMeta,
  parseClock,
  parsePracticeMeta,
  shapeSegments,
  shuffleSplit,
  type PracticeBlock,
} from "./practice";

const plan: PracticeBlock[] = [
  { label: "Warmup", isSection: true, category: "warmup" },
  { label: "Dynamic", minutes: 10 },
  { label: "Defense", isSection: true, category: "defense" },
  { label: "Shell", minutes: 15 },
  { label: "Closeouts", minutes: 10 },
  { label: "Free throws", minutes: 5, category: "skill" },
];

test("a drill takes its group's category unless it sets its own", () => {
  assert.deepEqual(shapeSegments(plan), [
    { category: "warmup", minutes: 10 },
    { category: "defense", minutes: 25 },
    { category: "skill", minutes: 5 },
  ]);
});

test("category totals are largest first", () => {
  assert.deepEqual(categoryTotals(plan).map((t) => t.category), ["defense", "warmup", "skill"]);
});

test("clock times follow the start time and skip group headers", () => {
  assert.deepEqual(clockStarts(plan, "19:00"), [null, "7:00 PM", null, "7:10 PM", "7:25 PM", "7:35 PM"]);
  assert.equal(endClock(plan, "19:00"), "7:40 PM");
  assert.deepEqual(clockStarts(plan, undefined), plan.map(() => null));
});

test("clocks parse and format, including noon, midnight and a wrap past midnight", () => {
  assert.equal(parseClock("07:05"), 425);
  assert.equal(parseClock("25:00"), null);
  assert.equal(parseClock("noon"), null);
  assert.equal(formatClock(0), "12:00 AM");
  assert.equal(formatClock(12 * 60), "12:00 PM");
  assert.equal(formatClock(23 * 60 + 50 + 20), "12:10 AM");
});

test("a generated skeleton tags every group with a category and still fills the time", () => {
  const blocks = generateSkeleton("standard", 90);
  assert.ok(blocks.filter((b) => b.isSection).every((b) => b.category));
  assert.equal(blocks.reduce((n, b) => n + (b.minutes ?? 0), 0), 90);
});

test("cleaning keeps a real category and drops an unknown one", () => {
  const cleaned = cleanBlocks([
    { label: "A", category: "defense" },
    { label: "B", category: "nonsense" as never },
  ]);
  assert.equal(cleaned[0].category, "defense");
  assert.equal(cleaned[1].category, undefined);
});

test("meta parsing tolerates junk and drops blanks", () => {
  assert.deepEqual(parsePracticeMeta(null), {});
  assert.deepEqual(parsePracticeMeta({ startTime: "soon", offenseFocus: "  ", splits: [{ teamA: [], teamB: [] }] }), {});
  const meta = parsePracticeMeta({
    startTime: "19:00",
    offenseFocus: "spacing",
    teamNames: ["Black", "White"],
    splits: [{ id: "x", teamA: ["Matt", 4], teamB: ["Sam"] }],
  });
  assert.equal(meta.startTime, "19:00");
  assert.deepEqual(meta.splits, [{ id: "x", teamA: ["Matt"], teamB: ["Sam"] }]);
  assert.equal(isEmptyMeta({}), true);
  assert.equal(isEmptyMeta({ defenseFocus: "talk" }), false);
});

test("shuffle deals everyone exactly once and keeps the teams within one player of even", () => {
  const players = ["a", "b", "c", "d", "e", "f", "g"];
  let n = 0;
  const { teamA, teamB } = shuffleSplit(players, () => ((n = (n * 7 + 3) % 10) / 10));
  assert.deepEqual([...teamA, ...teamB].sort(), players);
  assert.ok(Math.abs(teamA.length - teamB.length) <= 1);
});
