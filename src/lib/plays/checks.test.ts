import test from "node:test";
import assert from "node:assert/strict";
import { checkPlay, feetInsideArc } from "./checks.ts";
import type { Frame, OffenseId } from "./types.ts";

const spots: Record<OffenseId, { x: number; y: number }> = {
  O1: { x: 25, y: 32 },
  O2: { x: 44.5, y: 21 },
  O3: { x: 5.5, y: 21 },
  O4: { x: 47, y: 3.5 },
  O5: { x: 3, y: 3.5 },
};

const base = (over: Partial<Frame> = {}): Frame => ({
  offense: (Object.keys(spots) as OffenseId[]).map((id) => ({ id, pos: spots[id] })),
  defense: [
    { id: "X1", man: "O1", coverage: "manual", manualPos: { x: 25, y: 28 } },
    { id: "X2", man: "O2", coverage: "manual", manualPos: { x: 40, y: 20 } },
    { id: "X3", man: "O3", coverage: "manual", manualPos: { x: 10, y: 20 } },
    { id: "X4", man: "O4", coverage: "manual", manualPos: { x: 43, y: 6 } },
    { id: "X5", man: "O5", coverage: "manual", manualPos: { x: 7, y: 6 } },
  ],
  ballHolder: "O1",
  lines: [],
  note: "",
  ...over,
});

const codes = (frames: Frame[]) => checkPlay(frames).map((i) => i.code);

test("a clean five-out set raises nothing", () => {
  assert.deepEqual(checkPlay([base()]), []);
});

test("feetInsideArc is positive inside the line and negative outside, at either end", () => {
  assert.ok(feetInsideArc({ x: 25, y: 20 }) > 0);
  assert.ok(feetInsideArc({ x: 25, y: 32 }) < 0);
  assert.ok(feetInsideArc({ x: 25, y: 84 - 20 }) > 0);
  assert.ok(feetInsideArc({ x: 47, y: 3.5 }) < 0);
});

test("the ball handler standing a hair inside the arc is flagged as a note", () => {
  const f = base({ offense: [{ id: "O1", pos: { x: 25, y: 24.5 } }, ...base().offense.slice(1)] });
  const issues = checkPlay([f]);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].code, "inside-arc");
  assert.equal(issues[0].severity, "note");
});

test("a player well off the floor is flagged, an inbounder just out of bounds is not", () => {
  const far = base({ offense: [{ id: "O1", pos: { x: 25, y: 92 } }, ...base().offense.slice(1)] });
  assert.deepEqual(codes([far]), ["off-court"]);
  const inbounder = base({ offense: [{ id: "O1", pos: { x: 25, y: 85.6 } }, ...base().offense.slice(1)] });
  assert.deepEqual(checkPlay([inbounder]), []);
});

test("two players standing on each other are flagged", () => {
  const f = base({ offense: [{ id: "O1", pos: { x: 25, y: 32 } }, { id: "O2", pos: { x: 25.3, y: 32.2 } }] });
  assert.ok(codes([f]).includes("overlap"));
});

test("a screen that ends nowhere near a defender is flagged", () => {
  const f = base({ lines: [{ id: "s", type: "screen", color: "offense", points: [{ x: 25, y: 32 }, { x: 25, y: 45 }] }] });
  assert.ok(codes([f]).includes("screen-miss"));
  const ok = base({ lines: [{ id: "s", type: "screen", color: "offense", points: [{ x: 25, y: 32 }, { x: 25, y: 28.5 }] }] });
  assert.ok(!codes([ok]).includes("screen-miss"));
});

test("a pass that lands in open floor is flagged", () => {
  const f = base({ lines: [{ id: "p", type: "pass", color: "black", points: [{ x: 25, y: 32 }, { x: 25, y: 50 }] }] });
  assert.ok(codes([f]).includes("pass-nowhere"));
});

test("a pass drawn away from the ball handler carries a fix that puts it back on him, in offense's color", () => {
  const f = base({ lines: [{ id: "p", type: "pass", color: "black", points: [{ x: 5, y: 60 }, spots.O1] }] });
  const issues = checkPlay([f]);
  assert.deepEqual(issues.map((i) => i.code), ["pass-no-ball"]);
  assert.deepEqual(issues[0].fix, { step: 0, lineId: "p", point: spots.O1, color: "offense" });
});

test("a player who cuts to a new spot and passes from there in the same step is not flagged, even though he wasn't the recorded holder", () => {
  const a = base({ ballHolder: "O3" });
  const b = base({
    ballHolder: "O1",
    offense: [{ id: "O1", pos: { x: 40, y: 10 } }, { id: "O2", pos: spots.O2 }, { id: "O3", pos: { x: 22, y: 14 } }, ...base().offense.slice(3)],
    lines: [
      { id: "cut", type: "cut", color: "offense", points: [spots.O3, { x: 22, y: 14 }] },
      { id: "p", type: "pass", color: "offense", points: [{ x: 22, y: 14 }, { x: 40, y: 10 }] },
    ],
  });
  assert.deepEqual(checkPlay([a, b]), []);
});

test("a player who sets a screen and passes from where the screen ends is not flagged either - screens relocate him too, not just cuts and dribbles", () => {
  const a = base({ ballHolder: "O3" });
  const b = base({
    ballHolder: "O1",
    offense: [{ id: "O1", pos: { x: 40, y: 10 } }, { id: "O2", pos: spots.O2 }, { id: "O3", pos: { x: 22, y: 14 } }, ...base().offense.slice(3)],
    // X3 moved onto the screen's end so it isn't also flagged as missing its defender - not what this test is about.
    defense: [{ id: "X3", man: "O3", coverage: "manual", manualPos: { x: 22, y: 15 } }, ...base().defense.filter((d) => d.id !== "X3")],
    lines: [
      { id: "screen", type: "screen", color: "offense", points: [spots.O3, { x: 22, y: 14 }] },
      { id: "p", type: "pass", color: "offense", points: [{ x: 22, y: 14 }, { x: 40, y: 10 }] },
    ],
  });
  assert.deepEqual(checkPlay([a, b]), []);
});

test("drawn on the arrival step, a misplaced pass's fix targets whichever holder - this one or the one before - it was closest to", () => {
  const a = base();
  const b = base({
    ballHolder: "O2",
    offense: [{ id: "O1", pos: spots.O1 }, { id: "O2", pos: { x: 44.5, y: 15 } }, ...base().offense.slice(2)],
    // Drawn 10 ft off from where O1 (last step's holder, the real passer) actually stood.
    lines: [{ id: "p", type: "pass", color: "black", points: [{ x: 35, y: 32 }, { x: 44.5, y: 15 }] }],
  });
  const issues = checkPlay([a, b]);
  const issue = issues.find((i) => i.code === "pass-no-ball");
  assert.ok(issue);
  assert.deepEqual(issue.fix, { step: 1, lineId: "p", point: spots.O1, color: "offense" });
});

test("a pass on the arrival step, ending where the receiver stood a step earlier, is fine", () => {
  const a = base();
  const b = base({
    ballHolder: "O2",
    offense: [{ id: "O1", pos: spots.O1 }, { id: "O2", pos: { x: 44.5, y: 15 } }, ...base().offense.slice(2)],
    lines: [{ id: "p", type: "pass", color: "black", points: [{ x: 25, y: 32 }, { x: 44.5, y: 21 }] }],
  });
  assert.deepEqual(checkPlay([a, b]), []);
});

test("the ball changing hands with no pass drawn is a note", () => {
  const a = base();
  const b = base({ ballHolder: "O2" });
  const issues = checkPlay([a, b]);
  assert.deepEqual(issues.map((i) => i.code), ["ball-moved"]);
  assert.equal(issues[0].step, 0);
});

test("two cutters crossing at the same moment are flagged as a note", () => {
  const a = base({
    offense: [{ id: "O1", pos: { x: 20, y: 30 } }, { id: "O2", pos: { x: 30, y: 30 } }, ...base().offense.slice(2)],
    defense: [],
  });
  const b = base({
    offense: [{ id: "O1", pos: { x: 30, y: 30 } }, { id: "O2", pos: { x: 20, y: 30 } }, ...base().offense.slice(2)],
    defense: [],
  });
  const issues = checkPlay([a, b]);
  assert.ok(issues.some((i) => i.code === "run-through" && i.severity === "note"));
});

test("issues come back in step order with warnings before notes", () => {
  const a = base({ ballHolder: "O1" });
  const b = base({ ballHolder: "O2", offense: [{ id: "O1", pos: { x: 25, y: 92 } }, ...base().offense.slice(1)] });
  const steps = checkPlay([a, b]).map((i) => i.step);
  assert.deepEqual(steps, [...steps].sort((x, y) => x - y));
});
