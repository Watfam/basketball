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

test("a player's rate is turnovers per play used", () => {
  const l = line({ fga: 10, fta: 5, tov: 4 });
  assert.ok(Math.abs(derive(l).tovPct! - 4 / (10 + 2.2 + 4)) < 1e-9);
  assert.equal(derive(emptyLine()).tovPct, null);
});
