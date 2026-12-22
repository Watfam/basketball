import test from "node:test";
import assert from "node:assert/strict";
import { suggestGamePlan } from "./gameplan";
import { parseScoutingNotes } from "./report";

const doc = parseScoutingNotes({
  defense_half: "2-3 zone, packs the lane",
  defense_full: "1-2-1-1 press after made free throws",
  ball_screen: "They hedge hard and switch late",
  players: [
    { number: "4", name: "Jay", label: "Best player", plan: "Deny the wing, no help off him", hand: "L", stats: "16.0 PPG (1 GP)" },
    { number: "9", name: "Cam", plan: "", stats: "4 PPG" },
  ],
});

test("the best player gets a plan line, and zone, press and hedge show up", () => {
  const out = suggestGamePlan(doc);
  assert.match(out[0], /^#4 Jay \(best player\): Deny the wing/);
  assert.ok(out.some((l) => l.startsWith("They play zone")));
  assert.ok(out.some((l) => l.startsWith("They press")));
  assert.ok(out.some((l) => l.startsWith("They hedge")));
  assert.ok(out.some((l) => l.startsWith("They switch")));
});

test("an unwritten plan falls back to the shooting hand", () => {
  const d = parseScoutingNotes({ players: [{ number: "2", name: "Lee", label: "Top scorer", hand: "L" }] });
  assert.match(suggestGamePlan(d)[0], /force him right/);
});

test("nothing written means nothing suggested, and lines already in the plan are not repeated", () => {
  assert.deepEqual(suggestGamePlan(parseScoutingNotes({})), []);
  const d = parseScoutingNotes({ defense_half: "zone", game_plan: "They play zone: reverse the ball" });
  assert.deepEqual(suggestGamePlan(d), []);
});
