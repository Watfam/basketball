import test from "node:test";
import assert from "node:assert/strict";
import { applyTokens, resolveTokenLabels, spokenToken, type RosterChoice } from "./tokens.ts";

const roster: RosterChoice[] = [
  { id: "a", jersey: "12", first: "Marcus" },
  { id: "b", jersey: "", first: "Eli" },
];

test("numbers mode changes nothing", () => {
  assert.deepEqual(resolveTokenLabels("numbers", { O1: "a" }, roster), {});
});

test("jersey mode puts the jersey in the circle, and skips a player with no number", () => {
  assert.deepEqual(resolveTokenLabels("jersey", { O1: "a", O2: "b" }, roster), { O1: { inside: "12" } });
});

test("names mode keeps the spot number and captions the first name", () => {
  assert.deepEqual(resolveTokenLabels("names", { O3: "a" }, roster), { O3: { inside: "3", below: "Marcus" } });
});

test("a spot assigned to someone no longer on the roster falls back to its number", () => {
  assert.deepEqual(resolveTokenLabels("names", { O1: "gone" }, roster), {});
});

test("written text follows the chosen mode and leaves defenders alone", () => {
  const say = (mode: "numbers" | "jersey" | "names") => (spot: "O1" | "O2" | "O3" | "O4" | "O5") => spokenToken(spot, mode, { O1: "a" }, roster);
  assert.equal(applyTokens("O1 screens for O2. X1 trails O1.", say("names")), "Marcus screens for O2. X1 trails Marcus.");
  assert.equal(applyTokens("O1 passes to O2.", say("jersey")), "#12 passes to O2.");
  assert.equal(applyTokens("O1 passes to O2.", say("numbers")), "O1 passes to O2.");
});
