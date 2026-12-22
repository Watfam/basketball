import test from "node:test";
import assert from "node:assert/strict";
import { laneOf, laneRows, setLineSlot, slotFromUnits } from "./lanes";
import { effectiveStep } from "./sequence";
import type { DrawnLine, Frame } from "./types";

const line = (id: string, type: DrawnLine["type"], x: number, y: number, extra: Partial<DrawnLine> = {}): DrawnLine => ({
  id,
  type,
  color: "offense",
  points: [{ x, y }, { x: x + 5, y: y - 5 }],
  ...extra,
});

const frame = (lines: DrawnLine[]): Frame => ({
  offense: [
    { id: "O1", pos: { x: 25, y: 40 } },
    { id: "O2", pos: { x: 10, y: 30 } },
    { id: "O3", pos: { x: 40, y: 30 } },
    { id: "O4", pos: { x: 15, y: 15 } },
    { id: "O5", pos: { x: 35, y: 15 } },
  ],
  defense: [],
  ballHolder: "O1",
  lines,
  note: "",
});

test("a line belongs to whoever stands where it starts, and passes belong to the ball", () => {
  const f = frame([line("a", "cut", 10, 30), line("b", "pass", 25, 40)]);
  assert.equal(laneOf(f, f.lines[0]), "O2");
  assert.equal(laneOf(f, f.lines[1]), "ball");
  assert.equal(laneOf(f, line("c", "cut", 1, 1)), "other");
});

test("an arriving line is its player's too, judged from the step before", () => {
  const prev = frame([]);
  const here: Frame = { ...frame([line("a", "cut", 10, 30)]), offense: prev.offense.map((o) => (o.id === "O2" ? { ...o, pos: { x: 15, y: 25 } } : o)) };
  assert.equal(laneOf(here, here.lines[0], prev), "O2");
});

test("two overlapping moves by one player stack in the row", () => {
  const f = frame([line("a", "cut", 10, 30, { beat: 1 }), line("b", "dribble", 10, 30, { beat: 1, lag: 0.25 })]);
  const row = laneRows(f)[0];
  assert.equal(row.tracks, 2);
});

test("rows come out in a fixed order with bars placed by step and lag", () => {
  const f = frame([line("a", "cut", 10, 30, { beat: 2, lag: 0.5 }), line("b", "cut", 40, 30, { beat: 1 }), line("c", "pass", 25, 40, { beat: 3 })]);
  const rows = laneRows(f);
  assert.deepEqual(rows.map((r) => r.key), ["ball", "O2", "O3"]);
  const o2 = rows[1].bars[0];
  assert.deepEqual([o2.start, o2.end], [1.5, 3]);
});

test("dropping a bar snaps to a quarter, and three quarters rolls to the next step", () => {
  const lines = [line("a", "cut", 10, 30, { beat: 1 }), line("b", "cut", 40, 30, { beat: 2 })];
  assert.deepEqual(slotFromUnits(0.1, lines), { step: 1, lag: 0 });
  assert.deepEqual(slotFromUnits(1.3, lines), { step: 2, lag: 0.25 });
  assert.deepEqual(slotFromUnits(1.5, lines), { step: 2, lag: 0.5 });
  assert.deepEqual(slotFromUnits(1.8, lines), { step: "new", lag: 0 });
  assert.deepEqual(slotFromUnits(-2, lines), { step: 1, lag: 0 });
});

test("moving a bar changes only that line's timing", () => {
  const lines = [line("a", "cut", 10, 30, { beat: 1 }), line("b", "cut", 40, 30, { beat: 1 }), line("c", "cut", 15, 15, { beat: 2 })];
  const moved = setLineSlot(lines, "a", 2, 0.25);
  assert.equal(effectiveStep(moved, moved[0]), 2);
  assert.equal(moved[0].lag, 0.25);
  assert.equal(effectiveStep(moved, moved[1]), 1);
  assert.equal(effectiveStep(moved, moved[2]), 2);
});

test("sending the only line on a step to a new one closes the gap it leaves", () => {
  const lines = [line("a", "cut", 10, 30, { beat: 1 }), line("b", "cut", 40, 30, { beat: 2 })];
  const moved = setLineSlot(lines, "a", "new", 0);
  assert.equal(effectiveStep(moved, moved[0]), 2);
  assert.equal(effectiveStep(moved, moved[1]), 1);
});
