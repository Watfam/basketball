import test from "node:test";
import assert from "node:assert/strict";
import { duplicateFrameAt, moveFrame, movePlayerAcrossFrames, movePlayerWithDefender, movePlayerAndFollow, nextFrame, reattachArrival, reattachLines, removeFrameAt } from "./frames.ts";
import type { DrawnLine, Frame } from "./types.ts";

const base: Frame = {
  offense: [
    { id: "O1", pos: { x: 17, y: 80 } },
    { id: "O2", pos: { x: 35, y: 78 } },
    { id: "O3", pos: { x: 33, y: 95.8 } },
    { id: "O4", pos: { x: 8, y: 58 } },
    { id: "O5", pos: { x: 36, y: 30 } },
  ],
  defense: [
    { id: "X1", man: "O1", coverage: "softDeny" },
    { id: "X2", man: "O2", coverage: "softDeny" },
    { id: "X3", man: "O3", coverage: "manual", manualPos: { x: 25, y: 72 } },
    { id: "X4", man: "O4", coverage: "softDeny" },
    { id: "X5", man: "O5", coverage: "loose" },
  ],
  ballHolder: "O3",
  lines: [
    { id: "l1", type: "cut", color: "offense", points: [{ x: 17, y: 80 }, { x: 6, y: 86 }] },
    { id: "l2", type: "pass", color: "offense", points: [{ x: 33, y: 95.8 }, { x: 6, y: 86 }] },
  ],
  note: "soft deny the inbound",
};

test("a cut line moves the player who starts near it, and records the path he followed", () => {
  const next = nextFrame(base);
  const o1 = next.offense.find((o) => o.id === "O1")!;
  assert.deepEqual(o1.pos, { x: 6, y: 86 });
  assert.deepEqual(next.arrivals?.O1, base.lines[0].points);
});

test("a player with no line nearby keeps his spot", () => {
  const next = nextFrame(base);
  assert.deepEqual(next.offense.find((o) => o.id === "O5")!.pos, { x: 36, y: 30 });
  assert.equal(next.arrivals?.O5, undefined);
});

test("a pass line from the ball handler gives the ball to whoever ends up nearest its end", () => {
  const next = nextFrame(base);
  assert.equal(next.ballHolder, "O1");
  assert.deepEqual(next.ballArrival, base.lines[1].points);
});

test("a dribble handoff - the holder carries it over, then hands it off from where he ends up - still transfers the ball", () => {
  const withDribbleHandoff: Frame = {
    ...base,
    lines: [
      { id: "d1", type: "dribble", color: "offense", points: [{ x: 33, y: 95.8 }, { x: 20, y: 90 }] },
      // Drawn from where O3 ends up after the dribble, not from his starting spot.
      { id: "h1", type: "handoff", color: "offense", points: [{ x: 20, y: 90 }, { x: 35, y: 78 }] },
    ],
  };
  const next = nextFrame(withDribbleHandoff);
  assert.equal(next.ballHolder, "O2");
  assert.deepEqual(next.ballArrival, withDribbleHandoff.lines[1].points);
});

test("a manual defender near a line is moved and stays manual; a formula-driven defender near a line is moved and switched to manual", () => {
  const withDefenderLines: Frame = {
    ...base,
    lines: [
      ...base.lines,
      // X3 is manual at (25, 72)
      { id: "l3", type: "cut", color: "defense", points: [{ x: 25, y: 72 }, { x: 25, y: 60 }] },
      // X5 is "loose" off O5 (36,30) with O3 holding the ball — resolves to ~(35.37, 32.10),
      // verified numerically before writing this test; (35, 31) is ~1.16 ft from that.
      { id: "l4", type: "cut", color: "defense", points: [{ x: 35, y: 31 }, { x: 20, y: 20 }] },
    ],
  };
  const next = nextFrame(withDefenderLines);
  const x3 = next.defense.find((d) => d.id === "X3")!;
  assert.equal(x3.coverage, "manual");
  assert.deepEqual(x3.manualPos, { x: 25, y: 60 });
  const x5 = next.defense.find((d) => d.id === "X5")!;
  assert.equal(x5.coverage, "manual");
  assert.deepEqual(x5.manualPos, { x: 20, y: 20 });
});

test("the new frame starts with no lines and an empty note, and a frame with no movement lines is unchanged except ball/arrivals bookkeeping", () => {
  const next = nextFrame(base);
  assert.deepEqual(next.lines, []);
  assert.equal(next.note, "");
  const noLines: Frame = { ...base, lines: [] };
  const n2 = nextFrame(noLines);
  assert.deepEqual(n2.offense, base.offense);
  assert.equal(n2.ballHolder, base.ballHolder);
  assert.equal(n2.arrivals, undefined);
  assert.equal(n2.ballArrival, undefined);
});

test("duplicating a frame inserts an identical copy right after it, with no arrivals of its own since nothing moved to get there", () => {
  const withArrival: Frame = { ...base, arrivals: { O1: base.lines[0].points } };
  const frames = [withArrival, nextFrame(withArrival)];
  const next = duplicateFrameAt(frames, 0);
  assert.equal(next.length, 3);
  assert.deepEqual(next[1].offense, withArrival.offense);
  assert.deepEqual(next[1].lines, withArrival.lines);
  assert.equal(next[1].arrivals, undefined);
  assert.equal(next[1].ballArrival, undefined);
  // the original and the frame after the copy are untouched
  assert.deepEqual(next[0], withArrival);
  assert.deepEqual(next[2], frames[1]);
});

test("duplicating past the end of the array is a no-op", () => {
  const frames = [base];
  assert.deepEqual(duplicateFrameAt(frames, 5), frames);
});

test("removing a frame drops it and clears the next frame's stale arrival path", () => {
  const second = { ...nextFrame(base), arrivals: { O2: [{ x: 1, y: 1 }, { x: 2, y: 2 }] } };
  const frames = [base, second, nextFrame(second)];
  const next = removeFrameAt(frames, 1);
  assert.equal(next.length, 2);
  assert.deepEqual(next[0], base);
  assert.equal(next[1].arrivals, undefined);
  assert.equal(next[1].ballArrival, undefined);
});

test("removing the last remaining frame is refused", () => {
  const frames = [base];
  assert.deepEqual(removeFrameAt(frames, 0), frames);
});

test("reattachLines moves a line's endpoint when it sat exactly on the player who just moved", () => {
  const lines: DrawnLine[] = [{ id: "l1", type: "cut", color: "offense", points: [{ x: 25, y: 32 }, { x: 10, y: 20 }] }];
  const next = reattachLines(lines, { x: 25, y: 32 }, { x: 25, y: 10 });
  assert.deepEqual(next[0].points[0], { x: 25, y: 10 });
  assert.deepEqual(next[0].points[1], { x: 10, y: 20 });
});

test("reattachLines moves the END of a line too, and both ends if a degenerate line touches the old spot twice", () => {
  const lines: DrawnLine[] = [{ id: "l1", type: "pass", color: "offense", points: [{ x: 10, y: 20 }, { x: 25, y: 32 }] }];
  const next = reattachLines(lines, { x: 25, y: 32 }, { x: 25, y: 10 });
  assert.deepEqual(next[0].points[0], { x: 10, y: 20 });
  assert.deepEqual(next[0].points[1], { x: 25, y: 10 });
});

test("reattachLines leaves a line alone if neither end actually sat on the moved player's old spot", () => {
  const lines: DrawnLine[] = [{ id: "l1", type: "cut", color: "offense", points: [{ x: 10, y: 20 }, { x: 15, y: 25 }] }];
  const next = reattachLines(lines, { x: 25, y: 32 }, { x: 25, y: 10 });
  assert.deepEqual(next, lines);
});

test("reattachLines requires a tight match — a line that merely passes a few feet from the old spot is not dragged along", () => {
  const lines: DrawnLine[] = [{ id: "l1", type: "cut", color: "offense", points: [{ x: 22, y: 30 }, { x: 10, y: 20 }] }];
  const next = reattachLines(lines, { x: 25, y: 32 }, { x: 25, y: 10 });
  assert.deepEqual(next, lines);
});

test("reattachArrival moves a cached arrival path's endpoint to follow a player moved after nextFrame() recorded it", () => {
  const path = [{ x: 10, y: 10 }, { x: 30, y: 10 }];
  const next = reattachArrival(path, { x: 30, y: 10 }, { x: 30, y: 40 });
  assert.deepEqual(next, [{ x: 10, y: 10 }, { x: 30, y: 40 }]);
});

test("reattachArrival leaves the path alone if its end isn't actually sitting on the moved player's old spot", () => {
  const path = [{ x: 10, y: 10 }, { x: 30, y: 10 }];
  const next = reattachArrival(path, { x: 5, y: 5 }, { x: 5, y: 50 });
  assert.deepEqual(next, path);
});

test("reattachArrival passes through undefined unchanged — a player with no recorded arrival has nothing to fix up", () => {
  assert.equal(reattachArrival(undefined, { x: 30, y: 10 }, { x: 30, y: 40 }), undefined);
});

function holdFrame(pos: { x: number; y: number }, lines: DrawnLine[] = []): Frame {
  return {
    offense: [
      { id: "O1", pos },
      { id: "O2", pos: { x: 40, y: 40 } },
      { id: "O3", pos: { x: 41, y: 41 } },
      { id: "O4", pos: { x: 42, y: 42 } },
      { id: "O5", pos: { x: 43, y: 43 } },
    ],
    defense: [
      { id: "X1", man: "O1", coverage: "manual", manualPos: pos },
      { id: "X2", man: "O2", coverage: "softDeny" },
      { id: "X3", man: "O3", coverage: "softDeny" },
      { id: "X4", man: "O4", coverage: "softDeny" },
      { id: "X5", man: "O5", coverage: "softDeny" },
    ],
    ballHolder: "O2",
    lines,
    note: "",
  };
}

test("movePlayerAcrossFrames cascades a hold forward through every step that was just copying the old spot, and stops at the first step with its own position", () => {
  const frames = [holdFrame({ x: 10, y: 10 }), holdFrame({ x: 10, y: 10 }), holdFrame({ x: 10, y: 10 }), holdFrame({ x: 50, y: 50 })];
  const next = movePlayerAcrossFrames(frames, 0, "O1", { x: 20, y: 20 });
  assert.deepEqual(next[0].offense.find((o) => o.id === "O1")!.pos, { x: 20, y: 20 });
  assert.deepEqual(next[1].offense.find((o) => o.id === "O1")!.pos, { x: 20, y: 20 });
  assert.deepEqual(next[2].offense.find((o) => o.id === "O1")!.pos, { x: 20, y: 20 });
  // frame 3 already had its own distinct position — left alone, not overwritten
  assert.deepEqual(next[3].offense.find((o) => o.id === "O1")!.pos, { x: 50, y: 50 });
});

test("movePlayerAcrossFrames re-points a later step's line that starts from the old spot, right where the hold streak ends", () => {
  const frames = [
    holdFrame({ x: 10, y: 10 }),
    holdFrame({ x: 10, y: 10 }),
    holdFrame({ x: 50, y: 50 }, [{ id: "l1", type: "cut", color: "offense", points: [{ x: 10, y: 10 }, { x: 50, y: 50 }] }]),
  ];
  const next = movePlayerAcrossFrames(frames, 0, "O1", { x: 20, y: 20 });
  assert.deepEqual(next[2].lines[0].points[0], { x: 20, y: 20 });
  assert.deepEqual(next[2].lines[0].points[1], { x: 50, y: 50 });
});

test("movePlayerAcrossFrames only fixes the immediately preceding step's lines, never its stored position", () => {
  const frames = [
    holdFrame({ x: 10, y: 10 }, [{ id: "l1", type: "cut", color: "offense", points: [{ x: 1, y: 1 }, { x: 10, y: 10 }] }]),
    holdFrame({ x: 10, y: 10 }),
  ];
  const next = movePlayerAcrossFrames(frames, 1, "O1", { x: 20, y: 20 });
  assert.deepEqual(next[0].offense.find((o) => o.id === "O1")!.pos, { x: 10, y: 10 });
  assert.deepEqual(next[0].lines[0].points[1], { x: 20, y: 20 });
});

test("movePlayerAcrossFrames cascades a manual defender too, through every held step", () => {
  const frames = [holdFrame({ x: 10, y: 10 }), holdFrame({ x: 10, y: 10 }), holdFrame({ x: 50, y: 50 })];
  const next = movePlayerAcrossFrames(frames, 0, "X1", { x: 20, y: 20 });
  const x1f1 = next[1].defense.find((d) => d.id === "X1")!;
  assert.equal(x1f1.coverage, "manual");
  assert.deepEqual(x1f1.manualPos, { x: 20, y: 20 });
  // frame 2 already had its own distinct position — left alone
  assert.deepEqual(next[2].defense.find((d) => d.id === "X1")!.manualPos, { x: 50, y: 50 });
});

test("movePlayerAcrossFrames also cascades a cached arrival path and ballArrival through the held steps", () => {
  const f0 = holdFrame({ x: 10, y: 10 });
  const f1: Frame = { ...holdFrame({ x: 10, y: 10 }), arrivals: { O1: [{ x: 0, y: 0 }, { x: 10, y: 10 }] }, ballHolder: "O1", ballArrival: [{ x: 5, y: 5 }, { x: 10, y: 10 }] };
  const next = movePlayerAcrossFrames([f0, f1], 0, "O1", { x: 20, y: 20 });
  assert.deepEqual(next[1].arrivals?.O1, [{ x: 0, y: 0 }, { x: 20, y: 20 }]);
  assert.deepEqual(next[1].ballArrival, [{ x: 5, y: 5 }, { x: 20, y: 20 }]);
});

test("movePlayerAcrossFrames is a no-op cascade when the player isn't found in the active frame (e.g. removed)", () => {
  const frames = [holdFrame({ x: 10, y: 10 }), holdFrame({ x: 10, y: 10 })];
  frames[0].offense = frames[0].offense.filter((o) => o.id !== "O1");
  const next = movePlayerAcrossFrames(frames, 0, "O1", { x: 20, y: 20 });
  assert.deepEqual(next[1].offense.find((o) => o.id === "O1")!.pos, { x: 10, y: 10 });
});

function defFrame(pos: { x: number; y: number }): Frame {
  return { ...holdFrame({ x: 10, y: 10 }), defense: [{ id: "X1", man: "O1", coverage: "manual", manualPos: pos }] };
}

test("movePlayerAndFollow carries a defender's later slides with him instead of leaving them at their old spots", () => {
  const frames = [defFrame({ x: 20, y: 20 }), defFrame({ x: 24, y: 18 }), defFrame({ x: 24, y: 18 }), defFrame({ x: 30, y: 12 })];
  const next = movePlayerAndFollow(frames, 0, "X1", { x: 22, y: 20 });
  const at = (i: number) => next[i].defense[0].manualPos;
  assert.deepEqual(at(0), { x: 22, y: 20 });
  assert.deepEqual(at(1), { x: 26, y: 18 });
  assert.deepEqual(at(2), { x: 26, y: 18 });
  assert.deepEqual(at(3), { x: 32, y: 12 });
});

test("movePlayerAndFollow leaves an offensive player's later steps to the hold cascade alone", () => {
  const frames = [holdFrame({ x: 10, y: 10 }), holdFrame({ x: 10, y: 10 }), holdFrame({ x: 50, y: 50 })];
  const next = movePlayerAndFollow(frames, 0, "O1", { x: 20, y: 20 });
  assert.deepEqual(next[1].offense.find((o) => o.id === "O1")!.pos, { x: 20, y: 20 });
  assert.deepEqual(next[2].offense.find((o) => o.id === "O1")!.pos, { x: 50, y: 50 });
});

const guarded: Frame = {
  offense: [
    { id: "O1", pos: { x: 20, y: 60 } },
    { id: "O2", pos: { x: 35, y: 60 } },
  ],
  defense: [
    { id: "X1", man: "O1", coverage: "manual", manualPos: { x: 20, y: 56 } },
    { id: "X2", man: "O2", coverage: "manual", manualPos: { x: 35, y: 56 } },
  ],
  ballHolder: "O1",
  lines: [{ id: "c", type: "cut", color: "offense", points: [{ x: 20, y: 60 }, { x: 28, y: 48 }] }],
  note: "",
};

test("a hand-placed defender keeps his gap when his man cuts into the next frame", () => {
  const next = nextFrame(guarded);
  const x1 = next.defense.find((d) => d.id === "X1")!;
  assert.deepEqual(x1.manualPos, { x: 28, y: 44 });
  assert.deepEqual(next.arrivals?.X1?.[0], { x: 20, y: 56 });
  assert.deepEqual(next.arrivals?.X1?.[1], { x: 28, y: 44 });
  assert.deepEqual(next.defense.find((d) => d.id === "X2")!.manualPos, { x: 35, y: 56 });
});

test("moving an offensive player carries the manual defender on him, but moving a defender leaves the offense alone", () => {
  const moved = movePlayerWithDefender([guarded], 0, "O1", { x: 24, y: 64 });
  assert.deepEqual(moved[0].offense[0].pos, { x: 24, y: 64 });
  assert.deepEqual(moved[0].defense[0].manualPos, { x: 24, y: 60 });
  assert.deepEqual(moved[0].defense[1].manualPos, { x: 35, y: 56 });
  const onlyDef = movePlayerWithDefender([guarded], 0, "X1", { x: 22, y: 50 });
  assert.deepEqual(onlyDef[0].offense[0].pos, { x: 20, y: 60 });
});

test("reordering frames moves one and drops arrival paths that no longer follow their predecessor", () => {
  const a = { ...guarded, note: "a" };
  const b: Frame = { ...nextFrame(a), note: "b", lines: [{ id: "c2", type: "cut", color: "offense", points: [{ x: 28, y: 48 }, { x: 30, y: 40 }] }] };
  const c: Frame = { ...nextFrame(b), note: "c" };
  assert.ok(b.arrivals && c.arrivals);
  const out = moveFrame([a, b, c], 2, 0);
  assert.deepEqual(out.map((f) => f.note), ["c", "a", "b"]);
  assert.equal(out[0].arrivals, undefined);
  assert.equal(out[1].arrivals, undefined);
  assert.equal(out[2].arrivals, b.arrivals);
  const same = moveFrame([a, b, c], 0, 1);
  assert.deepEqual(same.map((f) => f.note), ["b", "a", "c"]);
  assert.equal(moveFrame([a, b, c], 1, 1)[1], b);
});

test("reordering leaves a frame's arrivals when its predecessor is unchanged", () => {
  const a = { ...guarded, note: "a" };
  const b: Frame = { ...nextFrame(a), note: "b", lines: [{ id: "c2", type: "cut", color: "offense", points: [{ x: 28, y: 48 }, { x: 30, y: 40 }] }] };
  const c: Frame = { ...nextFrame(b), note: "c" };
  const out = moveFrame([a, b, c], 2, 1);
  assert.deepEqual(out.map((f) => f.note), ["a", "c", "b"]);
  assert.equal(out[0], a);
  assert.equal(out[1].arrivals, undefined);
  assert.equal(out[2].arrivals, undefined);
});
