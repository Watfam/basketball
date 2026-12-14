import test from "node:test";
import assert from "node:assert/strict";
import { addTimedLine, effectiveStep, inTappedOrder, removeTimedLine, runTogether, setLineLag, setLineStep, stepsOf, timeWindow } from "./sequence.ts";
import { interpolateFrame } from "./playback.ts";
import type { DrawnLine, Frame } from "./types.ts";

const line = (id: string, type: DrawnLine["type"], extra: Partial<DrawnLine> = {}): DrawnLine => ({
  id,
  type,
  color: "offense",
  points: [{ x: 0, y: 0 }, { x: 10, y: 0 }],
  ...extra,
});

test("a pass nobody timed plays after the movement, and a movement nobody timed plays first", () => {
  const lines = [line("a", "cut"), line("b", "pass")];
  assert.equal(effectiveStep(lines, lines[0]), 1);
  assert.equal(effectiveStep(lines, lines[1]), 2);
});

test("making one line explicit freezes the others where they were", () => {
  const lines = [line("a", "cut"), line("b", "pass"), line("c", "dribble")];
  const out = setLineStep(lines, "c", "new");
  assert.deepEqual(
    out.map((l) => l.beat),
    [1, 2, 3]
  );
});

test("run together puts every selected line on the earliest step they had", () => {
  const lines = [line("a", "cut", { beat: 1 }), line("b", "screen", { beat: 2 }), line("c", "pass", { beat: 3 })];
  const out = runTogether(lines, ["b", "c"]);
  assert.deepEqual(
    out.map((l) => l.beat),
    [1, 2, 2]
  );
});

test("in the order tapped numbers the selection one after another, leaving the rest in place", () => {
  const lines = [line("a", "cut", { beat: 1 }), line("b", "cut", { beat: 1 }), line("c", "cut", { beat: 1 }), line("d", "pass", { beat: 2 })];
  const out = inTappedOrder(lines, ["c", "a"]);
  const step = (id: string) => out.find((l) => l.id === id)!.beat;
  assert.ok(step("c")! < step("a")!);
  assert.equal(step("b"), step("c"), "b was never tapped so it stays with the first step");
  assert.ok(step("d")! > step("a")!);
  assert.deepEqual(stepsOf(out), [1, 2, 3]);
});

test("deleting a line closes the gap it leaves", () => {
  const lines = [line("a", "cut", { beat: 1 }), line("b", "cut", { beat: 2 }), line("c", "pass", { beat: 3 })];
  assert.deepEqual(
    removeTimedLine(lines, "b").map((l) => l.beat),
    [1, 2]
  );
});

test("a frame with no timing at all is left untimed when a line is removed", () => {
  const out = removeTimedLine([line("a", "cut"), line("b", "pass")], "b");
  assert.equal(out[0].beat, undefined);
});

test("new-line modes: auto leaves it untimed, same joins the last line's step, next starts a new one", () => {
  const base = [line("a", "cut", { beat: 1 }), line("b", "cut", { beat: 2 })];
  assert.equal(addTimedLine(base, line("n", "cut"), "auto")[2].beat, undefined);
  assert.equal(addTimedLine(base, line("n", "cut"), "same")[2].beat, 2);
  assert.equal(addTimedLine(base, line("n", "cut"), "next")[2].beat, 3);
  assert.equal(addTimedLine([], line("n", "cut"), "next")[0].beat, 1);
});

test("a shot has no timing and never gets a step", () => {
  const out = addTimedLine([line("a", "cut", { beat: 1 })], line("s", "shot"), "next");
  assert.equal(out[1].beat, undefined);
});

test("lag is set and cleared on one line", () => {
  const lines = [line("a", "cut", { beat: 1 }), line("b", "cut", { beat: 1 })];
  const lagged = setLineLag(lines, "b", 0.5);
  assert.equal(lagged[1].lag, 0.5);
  assert.equal(lagged[0].lag, undefined);
  assert.equal("lag" in setLineLag(lagged, "b", 0)[1], false);
});

test("with no lag the time windows are the original even split with half-step overlap", () => {
  const two = [{ step: 1, lag: 0 }, { step: 2, lag: 0 }];
  assert.deepEqual(timeWindow(1, 0, two), [0, 1.5 / 2.5]);
  assert.deepEqual(timeWindow(2, 0, two), [1 / 2.5, 1]);
  assert.deepEqual(timeWindow(1, 0, [{ step: 1, lag: 0 }]), [0, 1]);
});

test("a lag pushes the start back and never past the end of the transition", () => {
  const all = [{ step: 1, lag: 0 }, { step: 1, lag: 0.5 }];
  const [s0] = timeWindow(1, 0, all);
  const [s1, e1] = timeWindow(1, 0.5, all);
  assert.equal(s0, 0);
  assert.ok(s1 > s0);
  assert.ok(e1 <= 1);
});

const frame = (x1: number, x2: number, lines: DrawnLine[]): Frame => ({
  offense: [
    { id: "O1", pos: { x: x1, y: 20 } },
    { id: "O2", pos: { x: x2, y: 30 } },
    { id: "O3", pos: { x: 40, y: 40 } },
    { id: "O4", pos: { x: 45, y: 40 } },
    { id: "O5", pos: { x: 5, y: 40 } },
  ],
  defense: [],
  ballHolder: "O3",
  lines,
  note: "",
});

test("a lagged cut starts later than its partner in the same step", () => {
  const cutA: DrawnLine = { id: "a", type: "cut", color: "offense", points: [{ x: 10, y: 20 }, { x: 20, y: 20 }], beat: 1 };
  const cutB: DrawnLine = { id: "b", type: "cut", color: "offense", points: [{ x: 10, y: 30 }, { x: 20, y: 30 }], beat: 1, lag: 0.5 };
  const from = frame(10, 10, [cutA, cutB]);
  const to = frame(20, 20, []);
  const { frame: mid } = interpolateFrame(from, to, 0.25);
  const o1 = mid.offense.find((o) => o.id === "O1")!.pos.x;
  const o2 = mid.offense.find((o) => o.id === "O2")!.pos.x;
  assert.ok(o1 > o2, `O1 ${o1} should be further along than O2 ${o2}`);
});

test("a defender's slide plays on its step alongside the offense's", () => {
  const cut: DrawnLine = { id: "a", type: "cut", color: "offense", points: [{ x: 10, y: 20 }, { x: 20, y: 20 }], beat: 1 };
  const slide: DrawnLine = { id: "d", type: "slide", color: "defense", points: [{ x: 12, y: 22 }, { x: 22, y: 22 }], beat: 2 };
  const from: Frame = { ...frame(10, 10, [cut, slide]), defense: [{ id: "X1", man: "O1", coverage: "manual", manualPos: { x: 12, y: 22 } }] };
  const to: Frame = { ...frame(20, 10, []), defense: [{ id: "X1", man: "O1", coverage: "manual", manualPos: { x: 22, y: 22 } }] };
  const early = interpolateFrame(from, to, 0.3).frame.defense[0].manualPos!.x;
  const late = interpolateFrame(from, to, 0.95).frame.defense[0].manualPos!.x;
  assert.ok(early < 14, "the slide has barely started while the cut is under way");
  assert.ok(late > 20, "and is nearly home by the end");
});
