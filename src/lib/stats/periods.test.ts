import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { addLine, analyzeGame, emptyLine, type StatLine } from "./game";
import { parseBoxCsv, parsePlayByPlay } from "./parse";
import { chancePoints, periodPlayers, periodTeam, playersByPeriod, teamByPeriod, type PeriodId } from "./periods";

const dir = path.join(__dirname, "fixtures");
const games = (["nov17", "nov30", "dec2", "dec4"] as const).map((k) => {
  const log = parsePlayByPlay(readFileSync(path.join(dir, `${k}-pbp.csv`), "utf8"));
  return analyzeGame(log, { key: k, box: parseBoxCsv(readFileSync(path.join(dir, `${k}-box.csv`), "utf8")) });
});

const COUNTS: (keyof StatLine)[] = ["pts", "fgm", "fga", "tpm", "tpa", "ftm", "fta", "oreb", "dreb", "ast", "stl", "tov", "blk", "pf", "pa"];
const sumOf = (ls: StatLine[]) => ls.reduce(addLine, emptyLine());
const same = (a: StatLine, b: StatLine, msg: string) => {
  for (const k of COUNTS) assert.equal(a[k], b[k], `${msg} ${k}`);
};

test("team quarters add up to halves and the full game", () => {
  for (const g of games) {
    const q = (["q1", "q2", "q3", "q4", "ot"] as PeriodId[]).map((id) => periodTeam(g, id));
    const h = (["h1", "h2", "ot"] as PeriodId[]).map((id) => periodTeam(g, id));
    const all = periodTeam(g, "all");
    same(sumOf(q.map((t) => t.us)), all.us, `${g.key} us quarters`);
    same(sumOf(q.map((t) => t.opp)), all.opp, `${g.key} opp quarters`);
    same(sumOf(h.map((t) => t.us)), all.us, `${g.key} us halves`);
    same(sumOf(h.map((t) => t.opp)), all.opp, `${g.key} opp halves`);
  }
});

test("period points match the line score", () => {
  for (const g of games) {
    for (let i = 0; i < 4; i++) {
      const t = periodTeam(g, `q${i + 1}` as PeriodId);
      assert.equal(t.us.pts, g.quarters.us[i], `${g.key} q${i + 1} us`);
      assert.equal(t.opp.pts, g.quarters.opp[i], `${g.key} q${i + 1} opp`);
      assert.equal(t.us.pf, t.us.pts);
      assert.equal(t.us.pa, t.opp.pts);
    }
    const h1 = periodTeam(g, "h1");
    assert.equal(h1.us.pts, g.quarters.us[0] + g.quarters.us[1]);
    assert.equal(periodTeam(g, "h2").opp.pts, g.quarters.opp[2] + g.quarters.opp[3]);
  }
});

test("player period lines add up to the player's game line", () => {
  for (const g of games) {
    for (const id of Object.keys(g.lines)) {
      const parts = (["q1", "q2", "q3", "q4", "ot"] as PeriodId[]).map((p) => periodPlayers(g, p)[id] ?? emptyLine());
      const whole = g.lines[id];
      same(sumOf(parts), whole, `${g.key} ${id}`);
      if (g.log.hasClock) assert.ok(Math.abs(sumOf(parts).sec - whole.sec) < 1, `${g.key} ${id} minutes`);
    }
  }
});

test("a half is the sum of its two quarters for every player", () => {
  for (const g of games) {
    for (const id of Object.keys(g.lines)) {
      const h1 = periodPlayers(g, "h1")[id] ?? emptyLine();
      const parts = [periodPlayers(g, "q1")[id] ?? emptyLine(), periodPlayers(g, "q2")[id] ?? emptyLine()];
      same(h1, sumOf(parts), `${g.key} ${id} h1`);
    }
  }
});

test("season columns count the games that reached each period", () => {
  const cols = teamByPeriod(games);
  const byId = Object.fromEntries(cols.map((c) => [c.id, c]));
  assert.equal(byId.all.games, games.length);
  assert.equal(byId.q1.games, games.length);
  assert.equal(byId.all.us.pts, games.reduce((a, g) => a + g.us, 0));
  assert.equal(byId.h1.us.pts + byId.h2.us.pts + (byId.ot?.us.pts ?? 0), byId.all.us.pts);
  const box = playersByPeriod(games, "q2");
  assert.ok(box.length > 5);
  assert.equal(
    box.reduce((a, r) => a + r.line.pts, 0),
    byId.q2.us.pts,
  );
});

test("second-chance and turnover points are bounded by the score and add up across periods", () => {
  for (const g of games) {
    const all = chancePoints(g);
    assert.ok(all.us.second + all.us.offTov <= g.us, `${g.key} us`);
    assert.ok(all.opp.second + all.opp.offTov <= g.opp, `${g.key} opp`);
    const parts = (["q1", "q2", "q3", "q4", "ot"] as PeriodId[]).map((p) => chancePoints(g, p));
    assert.equal(parts.reduce((a, c) => a + c.us.second, 0), all.us.second, `${g.key} second`);
    assert.equal(parts.reduce((a, c) => a + c.opp.offTov, 0), all.opp.offTov, `${g.key} offTov`);
  }
  const dec4 = games[3];
  assert.ok(chancePoints(dec4).us.second > 0);
});

test("a player's possessions on the floor add up across quarters to the game figure", () => {
  for (const g of games) {
    const qs = (["q1", "q2", "q3", "q4", "ot"] as PeriodId[]).map((id) => periodPlayers(g, id));
    for (const [pid, line] of Object.entries(g.lines)) {
      const sum = qs.reduce((a, q) => a + (q[pid]?.tp ?? 0), 0);
      assert.ok(Math.abs(sum - line.tp) < 1e-9, `${pid} tp`);
    }
    const team = (["q1", "q2", "q3", "q4", "ot"] as PeriodId[]).reduce((a, id) => a + periodTeam(g, id).us.tp, 0);
    assert.ok(Math.abs(team - g.team.tp) < 1e-9, "team tp");
  }
});

test("rebound chances add up across quarters, and every board we take came off a miss", () => {
  for (const g of games) {
    const qs = (["q1", "q2", "q3", "q4", "ot"] as PeriodId[]).map((id) => periodPlayers(g, id));
    for (const [pid, line] of Object.entries(g.lines)) {
      for (const k of ["ro", "rd", "tb"] as const) assert.equal(qs.reduce((a, q) => a + (q[pid]?.[k] ?? 0), 0), line[k], `${pid} ${k}`);
      assert.ok(line.oreb <= line.ro && line.dreb <= line.rd, `${pid} cannot rebound more than the misses there were`);
    }
    const qt = (["q1", "q2", "q3", "q4", "ot"] as PeriodId[]).map((id) => periodTeam(g, id).us);
    for (const k of ["ro", "rd", "tb"] as const) assert.equal(qt.reduce((a, l) => a + l[k], 0), g.team[k], `team ${k}`);
    assert.equal(g.team.tb, g.team.oreb + g.team.dreb);
  }
});
