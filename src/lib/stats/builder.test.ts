import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { MIN_SEC, bestFit, builderData, focusScores, groupHistory, liteLineups, metricValue, project, typical, FOCUSES, type BuilderPlayer } from "./builder";
import { analyzeGame, emptyLine } from "./game";
import { parseBoxCsv, parsePlayByPlay } from "./parse";
import { lineupRatings } from "./quarters";
import { parseGameKeys, scopeGames } from "./scope";

const dir = path.join(__dirname, "fixtures");
const games = (["nov17", "nov30", "dec2", "dec4"] as const).map((k) => {
  const log = parsePlayByPlay(readFileSync(path.join(dir, `${k}-pbp.csv`), "utf8"));
  return analyzeGame(log, { key: k, box: parseBoxCsv(readFileSync(path.join(dir, `${k}-box.csv`), "utf8")) });
});
const data = builderData(games);
const timed = games.filter((g) => g.log.hasClock);

test("builder numbers come only from games with a clock", () => {
  assert.ok(timed.length > 0 && data.games === timed.length);
  for (const p of data.players) {
    const sec = timed.reduce((a, g) => a + (g.lines[p.id]?.sec ?? 0), 0);
    const pts = timed.reduce((a, g) => a + (g.lines[p.id]?.pts ?? 0), 0);
    assert.equal(p.sec, sec);
    assert.equal(p.line.pts, pts);
  }
  const total = timed.reduce((a, g) => a + g.us, 0);
  const secs = timed.reduce((a, g) => a + g.log.periodLen.reduce((x, y) => x + y, 0), 0);
  assert.ok(Math.abs(data.team.pts * secs - total) < 1e-6);
  assert.ok(data.gameSec >= 600 && data.gameSec <= 3600);
});

test("one player projected over his own minutes gives back his own totals", () => {
  const p = data.players[0];
  const out = project([p], p.sec);
  assert.ok(Math.abs(out.pts - p.line.pts) < 1e-9);
  assert.ok(Math.abs(out.pf - p.line.pts) < 1e-9);
  assert.ok(Math.abs(out.pa - p.line.pa) < 1e-9);
});

test("a projection scales with time; points allowed are averaged, points scored added", () => {
  const five = data.players.slice(0, 5);
  const a = project(five, 360);
  const b = project(five, 720);
  assert.ok(Math.abs(b.pts - 2 * a.pts) < 1e-9);
  assert.ok(Math.abs(b.pa - 2 * a.pa) < 1e-9);
  const alone = five.map((p) => project([p], 360));
  assert.ok(Math.abs(a.pa - alone.reduce((x, y) => x + y.pa, 0) / 5) < 1e-9);
  assert.ok(Math.abs(a.pf - a.pts) < 1e-9);
  assert.ok(Math.abs(a.pts - alone.reduce((x, y) => x + y.pts, 0)) < 1e-9);
});

test("percentages come from summed makes and attempts, and typical scales the team", () => {
  const five = data.players.slice(0, 5);
  const p = project(five, 1440);
  const fga = five.reduce((a, x) => a + x.line.fga * (1440 / x.sec), 0);
  const fgm = five.reduce((a, x) => a + x.line.fgm * (1440 / x.sec), 0);
  assert.ok(Math.abs((metricValue(p, "fg") ?? 0) - fgm / fga) < 1e-9);
  assert.equal(metricValue(project([], 100), "fg"), null);
  const t = typical(data.team, 1440);
  assert.ok(Math.abs(t.pts - data.team.pts * 1440) < 1e-9);
  assert.equal(t.sec, 1440);
});

test("best fit fills only the open spots, with qualified players, never repeating", () => {
  for (const f of FOCUSES) {
    const chosen = [data.players[0].id];
    const fill = bestFit(data.players, f.id, chosen, data.team);
    assert.ok(fill.length <= 4);
    assert.ok(!fill.includes(chosen[0]));
    assert.equal(new Set(fill).size, fill.length);
    for (const id of fill) assert.ok((data.players.find((p) => p.id === id)?.sec ?? 0) >= MIN_SEC);
    assert.deepEqual(bestFit(data.players, f.id, data.players.slice(0, 5).map((p) => p.id), data.team), []);
  }
});

test("focus scores favour the player with the best defensive numbers for a defense focus", () => {
  const scores = focusScores(data.players, "defense", data.team);
  assert.ok(scores.size >= 5);
  const rate = (id: string) => {
    const p = data.players.find((x) => x.id === id)!;
    return (p.line.dreb + p.line.stl + p.line.blk) / p.sec;
  };
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const mean = ranked.reduce((a, id) => a + rate(id), 0) / ranked.length;
  const top = ranked.slice(0, 3).reduce((a, id) => a + rate(id), 0) / 3;
  assert.ok(top > mean);
});

test("turnovers cost a player in every focus, and a sloppy player loses extra", () => {
  const mk = (id: string, tov: number): BuilderPlayer => ({
    id, jersey: id, name: id, sec: 1800, games: 4,
    line: { ...emptyLine(), sec: 1800, pts: 40, oreb: 8, dreb: 20, stl: 6, blk: 3, ast: 8, fgm: 16, fga: 36, tov },
  });
  const ps = [mk("a", 6), mk("b", 8), mk("c", 10), mk("d", 12), mk("careless", 40)];
  for (const f of FOCUSES) {
    const s = focusScores(ps, f.id, data.team);
    const order = ps.map((p) => p.id).sort((x, y) => (s.get(y) ?? 0) - (s.get(x) ?? 0));
    assert.equal(order[0], "a", f.id);
    assert.equal(order[order.length - 1], "careless", f.id);
  }
});

test("group history finds the exact five and the groups that share four of them", () => {
  const lite = liteLineups(lineupRatings(games));
  const most = [...lite].sort((a, b) => b.possUs - a.possUs)[0];
  const { exact, close } = groupHistory(lite, [...most.players].reverse());
  assert.equal(exact?.key, most.key);
  for (const c of close) {
    assert.notEqual(c.key, most.key);
    assert.ok(c.players.filter((p) => most.players.includes(p)).length >= 4);
  }
  assert.equal(groupHistory(lite, ["nobody", "x", "y", "z", "w"]).exact, null);
});

test("the games filter keeps real games in order, and picking every game means no filter", () => {
  assert.deepEqual(parseGameKeys(undefined, games), []);
  assert.deepEqual(parseGameKeys("dec2,nov17,bogus", games), ["nov17", "dec2"]);
  assert.deepEqual(parseGameKeys(games.map((g) => g.key).join(","), games), []);
  assert.deepEqual(scopeGames(games, ["dec2"]).map((g) => g.key), ["dec2"]);
  assert.equal(scopeGames(games, []).length, games.length);
});
