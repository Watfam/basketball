import test from "node:test";
import assert from "node:assert/strict";
import { derive, possessions, tovRate, teamRates } from "./derive";
import { emptyLine, type StatLine } from "./game";

const line = (o: Partial<StatLine>): StatLine => ({ ...emptyLine(), ...o });

test("team turnover rate is turnovers per possession, with offensive rebounds removed", () => {
  const l = line({ fga: 34, fta: 6, oreb: 9, tov: 29 });
  assert.ok(Math.abs(possessions(l) - (34 - 9 + 29 + 2.64)) < 1e-9);
  assert.ok(Math.abs(tovRate(l)! - 29 / 56.64) < 1e-9);
  assert.equal(teamRates(l, emptyLine()).us.tovPct, tovRate(l));
});

test("a player's rate is his turnovers per team possession while he was on the floor", () => {
  const l = line({ fga: 1, fta: 1, tov: 4, tp: 20 });
  assert.equal(derive(l).tovPct, 0.2);
  assert.equal(derive(emptyLine()).tovPct, null);
});

test("rebound share is his boards over every miss that happened while he was on", () => {
  const l = line({ oreb: 2, dreb: 6, ro: 10, rd: 30 });
  assert.equal(derive(l).rebPct, 0.2);
  assert.equal(derive(l).orbPctOn, 0.2);
  assert.equal(derive(l).drbPctOn, 0.2);
  assert.equal(derive(emptyLine()).rebPct, null);
});
