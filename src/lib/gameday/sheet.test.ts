import test from "node:test";
import assert from "node:assert/strict";
import { actionFrameIndex, keyPlayers } from "./sheet.ts";
import type { Frame } from "@/lib/plays/types";

const f = (n: number): Frame => ({
  offense: [],
  defense: [],
  ballHolder: "O1",
  note: "",
  lines: Array.from({ length: n }, (_, i) => ({ id: `l${i}`, type: "cut" as const, color: "offense" as const, points: [] })),
});

test("the printed step is the busiest one, earliest on a tie", () => {
  assert.equal(actionFrameIndex([f(0), f(3), f(3), f(1)]), 1);
  assert.equal(actionFrameIndex([f(2)]), 0);
});

test("key players: guarding plan first, nameless blanks dropped, capped", () => {
  const p = (number: string, plan: string, tendencies: string) => ({ number, name: "", plan, tendencies });
  const out = keyPlayers([p("1", "", "drives left"), p("2", "deny him", ""), p("", "", ""), p("3", "", ""), p("4", "trap", "shoots"), p("5", "x", "y")], 3);
  assert.deepEqual(out.map((x) => x.number), ["4", "5", "2"]);
});

import { clip } from "./sheet.ts";
test("clip: short text untouched, long text ends on a word with an ellipsis", () => {
  assert.equal(clip("Deny the wing", 40), "Deny the wing");
  const out = clip("Make him go left and force the baseline help every time", 30);
  assert.ok(out.endsWith("…") && out.length <= 30, out);
  assert.ok(!out.includes("  "));
});
