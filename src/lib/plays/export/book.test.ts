import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_BOOK_OPTIONS, bookOrder, bookQuery, moveWithinCategory, parseBookOptions, planPages } from "./book";

const o = DEFAULT_BOOK_OPTIONS;

test("one per page: a long play continues, short ones take one page each", () => {
  const pages = planPages([5, 7, 6], { ...o, cover: false, philosophy: false });
  assert.deepEqual(pages.map((p) => p.kind), ["play", "play", "play", "play"]);
  const second = pages[1] as { from: number; to: number; part: number; parts: number };
  assert.deepEqual([second.from, second.to, second.part, second.parts], [0, 6, 1, 2]);
  const third = pages[2] as { from: number; to: number };
  assert.deepEqual([third.from, third.to], [6, 7]);
});

test("cover and philosophy lead the book when on", () => {
  assert.deepEqual(planPages([3], o).map((p) => p.kind), ["cover", "philosophy", "play"]);
  assert.deepEqual(planPages([3], { ...o, cover: false, philosophy: false }).map((p) => p.kind), ["play"]);
});

test("two per page: pairs, an odd one out, and a long play on its own page", () => {
  const pages = planPages([4, 5, 9, 3], { ...o, layout: "two", cover: false, philosophy: false });
  assert.deepEqual(pages[0], { kind: "pair", plays: [0, 1] });
  assert.equal(pages[1].kind, "play");
  assert.equal((pages[1] as { play: number }).play, 2);
  assert.deepEqual(pages[pages.length - 1], { kind: "pair", plays: [3] });
});

test("two per page: a long play flushes the play waiting for a partner", () => {
  const pages = planPages([4, 9], { ...o, layout: "two", cover: false, philosophy: false });
  assert.deepEqual(pages[0], { kind: "pair", plays: [0] });
  assert.equal(pages[1].kind, "play");
});

test("call sheet: twelve to a page, numbered in order", () => {
  const pages = planPages(Array(14).fill(4), { ...o, layout: "sheet", cover: false, philosophy: false });
  assert.equal(pages.length, 2);
  assert.deepEqual((pages[0] as { plays: number[] }).plays, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual((pages[1] as { plays: number[] }).plays, [12, 13]);
});

test("no plays means no play pages", () => {
  assert.deepEqual(planPages([], { ...o, cover: false, philosophy: false }), []);
});

test("book order follows section order, keeping the coach's order inside a category", () => {
  const plays = [
    { id: "d1", category: "defense" as const },
    { id: "b1", category: "blob" as const },
    { id: "m1", category: "man" as const },
    { id: "b2", category: "blob" as const },
  ];
  assert.deepEqual(bookOrder(plays).map((p) => p.id), ["m1", "b1", "b2", "d1"]);
});

test("moving swaps only inside a category", () => {
  const byId = new Map([
    ["m1", { id: "m1", category: "man" as const }],
    ["b1", { id: "b1", category: "blob" as const }],
    ["m2", { id: "m2", category: "man" as const }],
  ]);
  assert.deepEqual(moveWithinCategory(["m1", "b1", "m2"], byId, "m2", -1), ["m2", "b1", "m1"]);
  assert.deepEqual(moveWithinCategory(["m1", "b1", "m2"], byId, "b1", 1), ["m1", "b1", "m2"]);
  assert.deepEqual(moveWithinCategory(["m1", "b1", "m2"], byId, "m1", -1), ["m1", "b1", "m2"]);
});

test("options round-trip through the query string, defaults stay out of it", () => {
  assert.equal(bookQuery(o), "");
  const custom = { ...o, layout: "sheet" as const, notes: false, cover: false };
  const q = bookQuery(custom);
  const sp = new URLSearchParams(q.slice(1));
  assert.deepEqual(parseBookOptions((k) => sp.get(k)), custom);
  assert.deepEqual(parseBookOptions(() => null), o);
  assert.equal(parseBookOptions((k) => (k === "layout" ? "junk" : null)).layout, "full");
});
