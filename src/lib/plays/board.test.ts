import assert from "node:assert/strict";
import { test } from "node:test";
import { applyBoardEdit, addInk, addItem, addShade, equipmentSummary, inkAt, itemAt, moveItem, removeItem, removeShade, shadeAt, shadeFromDrag } from "./board";
import { duplicateFrameAt, nextFrame } from "./frames";
import { mirrorFrame } from "./mirror";
import { computeContentBounds } from "./bounds";
import { EXAMPLE_PLAY } from "./types";

const base = EXAMPLE_PLAY[0];

test("items add, hit, move and remove", () => {
  let f = addItem(base, "cone", { x: 10, y: 20 });
  f = addItem(f, "chair", { x: 30, y: 40 });
  assert.equal(f.items?.length, 2);
  const cone = itemAt(f, { x: 10.5, y: 20.5 });
  assert.equal(cone?.kind, "cone");
  assert.equal(itemAt(f, { x: 20, y: 20 }), undefined);
  f = moveItem(f, cone!.id, { x: 12, y: 22 });
  assert.deepEqual(itemAt(f, { x: 12, y: 22 })?.pos, { x: 12, y: 22 });
  f = removeItem(f, cone!.id);
  f = removeItem(f, f.items![0].id);
  assert.equal(f.items, undefined);
});

test("items and shades carry into the next step, ink does not", () => {
  let f = addItem(base, "cone", { x: 10, y: 20 });
  f = addShade(f, shadeFromDrag("rect", { x: 5, y: 5 }, { x: 15, y: 15 })!);
  f = addInk(f, "black", [{ x: 1, y: 1 }, { x: 5, y: 5 }]);
  const n = nextFrame(f);
  assert.equal(n.items?.length, 1);
  assert.equal(n.shades?.length, 1);
  assert.equal(n.ink, undefined);
  assert.notEqual(n.items![0], f.items![0]);
  const frames = duplicateFrameAt([f], 0);
  assert.equal(frames[1].ink?.length, 1);
});

test("shade needs a real drag and the smaller zone wins a hit", () => {
  assert.equal(shadeFromDrag("rect", { x: 5, y: 5 }, { x: 6, y: 20 }), undefined);
  const big = shadeFromDrag("rect", { x: 0, y: 0 }, { x: 20, y: 20 })!;
  const small = shadeFromDrag("circle", { x: 8, y: 8 }, { x: 12, y: 12 })!;
  let f = addShade(addShade(base, big), small);
  assert.equal(shadeAt(f, { x: 10, y: 10 })?.id, small.id);
  assert.equal(shadeAt(f, { x: 2, y: 2 })?.id, big.id);
  assert.equal(shadeAt(f, { x: 40, y: 40 }), undefined);
  f = removeShade(removeShade(f, big.id), small.id);
  assert.equal(f.shades, undefined);
});

test("ink hit tests by stroke", () => {
  const f = addInk(base, "offense", [{ x: 10, y: 10 }, { x: 20, y: 10 }]);
  assert.ok(inkAt(f, { x: 10.5, y: 10.5 }));
  assert.equal(inkAt(f, { x: 30, y: 30 }), undefined);
  assert.equal(addInk(base, "black", [{ x: 1, y: 1 }]), base);
});

test("equipment summary counts the most at any step", () => {
  let a = addItem(addItem(base, "cone", { x: 1, y: 1 }), "cone", { x: 2, y: 2 });
  a = addItem(a, "coach", { x: 3, y: 3 });
  const b = addItem(base, "cone", { x: 1, y: 1 });
  assert.equal(equipmentSummary([a, b]), "2 cones, 1 coach");
  assert.equal(equipmentSummary([base]), "");
});

test("mirror and bounds see the new pieces", () => {
  let f = addItem(base, "cone", { x: 10, y: 20 });
  f = addShade(f, shadeFromDrag("rect", { x: 0, y: 70 }, { x: 10, y: 80 })!);
  const m = mirrorFrame(f);
  assert.equal(m.items![0].pos.x, 40);
  assert.equal(m.shades![0].pos.x, 45);
  const r = computeContentBounds([{ ...base, offense: base.offense.map((o) => ({ ...o, pos: { x: 25, y: 10 } })), defense: [] , items: [{ id: "a", kind: "cone", pos: { x: 25, y: 60 } }] }]);
  assert.ok(r.y + r.height >= 60);
});

test("an equipment edit carries forward until a step that was set up differently", () => {
  const a = addItem(base, "cone", { x: 10, y: 10 });
  const b = nextFrame(a);
  const c = addItem(nextFrame(b), "chair", { x: 20, y: 20 });
  const d = nextFrame(c);
  const frames = [a, b, c, d];
  const out = applyBoardEdit(frames, 0, (f) => moveItem(f, f.items![0].id, { x: 12, y: 12 }));
  assert.deepEqual(out[1].items![0].pos, { x: 12, y: 12 });
  assert.equal(out[2].items![0].pos.x, 10);
  assert.equal(out[3].items![0].pos.x, 10);
  const ink = applyBoardEdit(frames, 0, (f) => addInk(f, "black", [{ x: 1, y: 1 }, { x: 4, y: 4 }]));
  assert.equal(ink[0].ink?.length, 1);
  assert.equal(ink[1].ink, undefined);
});
