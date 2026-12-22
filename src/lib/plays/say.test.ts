import test from "node:test";
import assert from "node:assert/strict";
import { sayItToDraw } from "./say";
import type { Frame } from "./types";

const base: Frame = {
  offense: [
    { id: "O1", pos: { x: 25, y: 32 } },
    { id: "O2", pos: { x: 44.5, y: 21 } },
    { id: "O3", pos: { x: 5.5, y: 21 } },
    { id: "O4", pos: { x: 47, y: 3.5 } },
    { id: "O5", pos: { x: 3, y: 3.5 } },
  ],
  defense: [],
  ballHolder: "O1",
  lines: [],
  note: "",
};
const pos = (f: Frame, id: string) => f.offense.find((o) => o.id === id)!.pos;

test("a formation phrase alone just sets the spots", () => {
  const r = sayItToDraw("Start in 4 out 1 in", base);
  assert.equal(r.frames.length, 1);
  assert.deepEqual(pos(r.frames[0], "O5"), { x: 19.5, y: 7 });
  assert.deepEqual(r.missed, []);
});

test("a pass and a cut in one sentence are one step, and the ball ends with the receiver", () => {
  const r = sayItToDraw("1 passes to 2 and 3 cuts to the basket", base);
  assert.deepEqual(r.frames[0].lines.map((l) => l.type).sort(), ["cut", "pass"]);
  assert.equal(r.frames[1].ballHolder, "O2");
  assert.deepEqual(pos(r.frames[1], "O3"), { x: 25, y: 9 });
  assert.equal(r.frames.length, 2);
});

test("a pass to a player who is cutting lands where he is going", () => {
  const r = sayItToDraw("2 cuts to the right elbow and 1 passes to 2", base);
  const pass = r.frames[0].lines.find((l) => l.type === "pass")!;
  assert.deepEqual(pass.points[1], { x: 31, y: 19 });
  assert.equal(r.frames[1].ballHolder, "O2");
});

test("sentences and 'then' make steps", () => {
  const r = sayItToDraw("1 passes to 2. 2 passes to 3 then 3 shoots", base);
  assert.equal(r.frames.length, 3);
  assert.equal(r.frames[2].ballHolder, "O3");
  assert.equal(r.frames[2].lines[0].type, "shot");
  assert.deepEqual(r.missed, []);
});

test("a clause with no subject keeps the one before it", () => {
  const r = sayItToDraw("1 passes to 2 and cuts to the left wing", base);
  const cut = r.frames[0].lines.find((l) => l.type === "cut")!;
  assert.deepEqual(cut.points[0], { x: 25, y: 32 });
  assert.deepEqual(cut.points[1], { x: 5.5, y: 21 });
});

test("a screen is set next to the player being screened for", () => {
  const r = sayItToDraw("5 screens for 4, 4 cuts to the top", base);
  const screen = r.frames[0].lines.find((l) => l.type === "screen")!;
  assert.ok(Math.hypot(screen.points[1].x - 47, screen.points[1].y - 3.5) < 2.1);
  assert.equal(r.frames[0].lines.length, 2);
});

test("a wing with no side is the one the player is already on", () => {
  const r = sayItToDraw("4 lifts to the wing", base);
  assert.deepEqual(r.frames[0].lines[0].points[1], { x: 44.5, y: 21 });
});

test("what can't be read is handed back, and nobody passes a ball they don't have", () => {
  const r = sayItToDraw("3 passes to 4. 1 dances wildly", base);
  assert.equal(r.missed.length, 2);
  assert.match(r.missed[0], /doesn't have the ball/);
});

test("number words work", () => {
  const r = sayItToDraw("one passes to two", base);
  assert.equal(r.frames[1].ballHolder, "O2");
});
