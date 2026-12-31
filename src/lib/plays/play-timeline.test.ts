import test from "node:test";
import assert from "node:assert/strict";
import { buildSegments, rowTops, segmentOffsets, totalUnits, tracksForKey, unionKeys } from "./play-timeline";
import { EXAMPLE_PLAY } from "./types";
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

test("one segment per transition, each carrying its own frame index and span", () => {
  const frames = [frame([line("a", "cut", 10, 30)]), frame([line("b", "cut", 10, 30)]), frame([])];
  const segments = buildSegments(frames);
  assert.equal(segments.length, frames.length - 1);
  assert.deepEqual(segments.map((s) => s.frameIndex), [0, 1]);
  for (const s of segments) assert.ok(s.span >= 2.5);
});

test("segment offsets are a running total of the spans before them", () => {
  const frames = [frame([line("a", "cut", 10, 30)]), frame([line("b", "cut", 10, 30)]), frame([])];
  const segments = buildSegments(frames);
  const offsets = segmentOffsets(segments);
  assert.equal(offsets[0], 0);
  assert.equal(offsets[1], segments[0].span);
  assert.equal(totalUnits(segments), segments[0].span + segments[1].span);
});

test("unionKeys includes a player present in only one segment, excludes one present in none, and keeps fixed order", () => {
  const frames = [frame([line("a", "cut", 10, 30)]), frame([line("b", "pass", 25, 40)]), frame([])];
  const segments = buildSegments(frames);
  const keys = unionKeys(segments);
  assert.ok(keys.includes("O2"));
  assert.ok(keys.includes("ball"));
  assert.ok(!keys.includes("O4"));
  assert.deepEqual(keys, keys.slice().sort((a, b) => keys.indexOf(a) - keys.indexOf(b)));
});

test("tracksForKey takes the max overlap across every segment, not just one", () => {
  const busy = frame([line("a", "cut", 10, 30), line("b", "cut", 10, 30, { lag: 0.25 })]);
  const quiet = frame([line("c", "cut", 10, 30)]);
  const segments = buildSegments([busy, quiet, frame([])]);
  assert.equal(tracksForKey(segments, "O2"), 2);
});

test("rowTops lays out rows top to bottom with no gaps or overlaps", () => {
  const frames = [frame([line("a", "cut", 10, 30), line("b", "pass", 25, 40)]), frame([])];
  const segments = buildSegments(frames);
  const keys = unionKeys(segments);
  const tops = rowTops(keys, segments, 30);
  let expected = 0;
  for (const k of keys) {
    assert.equal(tops.get(k), expected);
    expected += 30 * tracksForKey(segments, k);
  }
});

test("holds up against the real example play fixture", () => {
  const segments = buildSegments(EXAMPLE_PLAY);
  assert.equal(segments.length, EXAMPLE_PLAY.length - 1);
  for (const s of segments) assert.ok(s.span >= 2.5);
});
