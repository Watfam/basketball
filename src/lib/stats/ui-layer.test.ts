import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { analyzeGame } from "./game";
import { analyzeSeason, seasonLineups } from "./season";
import { parseBoxCsv, parsePlayByPlay } from "./parse";
import { checkAgainstBox } from "./validate";
import { seasonInsights } from "./insights";
import { momentLabel, periodLabel, pointAt } from "./describe";

const dir = path.join(__dirname, "fixtures");
const games = (["nov17", "nov30", "dec2"] as const).map((k) => {
  const log = parsePlayByPlay(readFileSync(path.join(dir, `${k}-pbp.csv`), "utf8"));
  return analyzeGame(log, { key: k, box: parseBoxCsv(readFileSync(path.join(dir, `${k}-box.csv`), "utf8")) });
});

test("every fixture game matches the EasyStats box score", () => {
  for (const g of games) {
    const box = parseBoxCsv(readFileSync(path.join(dir, `${g.key}-box.csv`), "utf8"));
    const c = checkAgainstBox(g, box);
    assert.ok(c.checked > 20, g.key);
    assert.deepEqual(c.problems, [], g.key);
  }
});

test("season insights and lineups are produced", () => {
  const s = analyzeSeason(games);
  assert.equal(`${s.record.w}-${s.record.l}`, "3-0");
  assert.ok(seasonInsights(s).length >= 5);
  const l = seasonLineups(s.games);
  assert.ok(l.length > 0);
  assert.ok(l.every((x) => x.sec >= 0));
});

test("replay helpers find the right moment", () => {
  const g = games[2];
  assert.equal(periodLabel(5), "OT");
  const last = g.flow.length - 1;
  assert.equal(pointAt(g.flow, 1), last);
  assert.equal(pointAt(g.flow, 0), 0);
  assert.ok(momentLabel(g.log, 0.5).length > 0);
});
