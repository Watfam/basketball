import test from "node:test";
import assert from "node:assert/strict";
import { captionFrame, spotName } from "./caption.ts";
import type { Frame } from "./types.ts";

const frame = (over: Partial<Frame> = {}): Frame => ({
  offense: [
    { id: "O1", pos: { x: 25, y: 32 } },
    { id: "O2", pos: { x: 44.5, y: 21 } },
    { id: "O3", pos: { x: 5.5, y: 21 } },
    { id: "O4", pos: { x: 19, y: 19 } },
    { id: "O5", pos: { x: 31, y: 19 } },
  ],
  defense: [
    { id: "X1", man: "O1", coverage: "manual", manualPos: { x: 25, y: 28 } },
    { id: "X2", man: "O2", coverage: "manual", manualPos: { x: 41, y: 20 } },
    { id: "X3", man: "O3", coverage: "manual", manualPos: { x: 10, y: 20 } },
    { id: "X4", man: "O4", coverage: "manual", manualPos: { x: 19, y: 16 } },
    { id: "X5", man: "O5", coverage: "manual", manualPos: { x: 31, y: 16 } },
  ],
  ballHolder: "O1",
  lines: [],
  note: "",
  ...over,
});

test("spots are named facing the hoop, at either end", () => {
  assert.equal(spotName({ x: 5.5, y: 21 }), "the left wing");
  assert.equal(spotName({ x: 44.5, y: 21 }), "the right wing");
  assert.equal(spotName({ x: 44.5, y: 84 - 21 }), "the left wing");
  assert.equal(spotName({ x: 25, y: 5 }), "the rim");
  assert.equal(spotName({ x: 25, y: 60 }), null);
});

test("an empty step has no caption", () => {
  assert.equal(captionFrame(frame()), "");
});

test("a pass names who throws and who catches", () => {
  const f = frame({ lines: [{ id: "a", type: "pass", color: "black", points: [{ x: 25, y: 32 }, { x: 44.5, y: 21 }] }] });
  assert.equal(captionFrame(f), "O1 passes to O2.");
});

test("a screen is written for the defender's man, not the screened defender", () => {
  const f = frame({ lines: [{ id: "a", type: "screen", color: "offense", points: [{ x: 31, y: 19 }, { x: 25, y: 28.5 }] }] });
  assert.equal(captionFrame(f), "O5 screens for O1.");
});

test("a cut ends at a named spot", () => {
  const f = frame({ lines: [{ id: "a", type: "cut", color: "offense", points: [{ x: 19, y: 19 }, { x: 5.5, y: 21 }] }] });
  assert.equal(captionFrame(f), "O4 cuts to the left wing.");
});

test("later steps read as 'Then', and a player's two moves in one step merge", () => {
  const f = frame({
    lines: [
      { id: "a", type: "cut", color: "offense", points: [{ x: 19, y: 19 }, { x: 5.5, y: 21 }], beat: 1 },
      { id: "b", type: "cut", color: "offense", points: [{ x: 19, y: 19 }, { x: 3, y: 3.5 }], beat: 1 },
      { id: "c", type: "pass", color: "black", points: [{ x: 25, y: 32 }, { x: 31, y: 19 }], beat: 2 },
    ],
  });
  assert.equal(captionFrame(f), "O4 cuts to the left wing, then the left corner. Then O1 passes to O5.");
});

test("defender moves come last, as 'Meanwhile'", () => {
  const f = frame({
    lines: [
      { id: "a", type: "pass", color: "black", points: [{ x: 25, y: 32 }, { x: 44.5, y: 21 }] },
      { id: "b", type: "slide", color: "defense", points: [{ x: 25, y: 28 }, { x: 31, y: 26 }] },
    ],
  });
  assert.equal(captionFrame(f), "O1 passes to O2. Meanwhile X1 slides.");
});
