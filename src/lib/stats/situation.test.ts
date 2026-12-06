import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { analyzeGame } from "./game";
import { parseBoxCsv, parsePlayByPlay } from "./parse";
import { analyzeSeason } from "./season";
import { ALL_PLAY, coverage, inSituation, parseSituation, situationGame, situationGames, type Situation } from "./situation";
import { lineupRatings } from "./quarters";

const dir = path.join(__dirname, "fixtures");
const games = (["nov17", "nov30", "dec2", "dec4"] as const).map((k) => {
  const log = parsePlayByPlay(readFileSync(path.join(dir, `${k}-pbp.csv`), "utf8"));
  return analyzeGame(log, { key: k, box: parseBoxCsv(readFileSync(path.join(dir, `${k}-box.csv`), "utf8")) });
});
const sit = (importance: Situation["importance"], lead: Situation["lead"] = "all"): Situation => ({ importance, lead });

test("all play changes nothing", () => {
  assert.equal(situationGame(games[0], ALL_PLAY), games[0]);
  assert.deepEqual(parseSituation("bogus", undefined), ALL_PLAY);
  assert.deepEqual(parseSituation("clutch", "leading"), sit("clutch", "leading"));
});

test("meaningful and garbage time split every play, point and shot between them", () => {
  for (const g of games) {
    const a = situationGame(g, sit("meaningful"));
    const b = situationGame(g, sit("garbage"));
    assert.equal(a.log.events.length + b.log.events.length, g.log.events.length, g.key);
    assert.equal(a.team.pts + b.team.pts, g.team.pts, g.key);
    assert.equal(a.oppTeam.pts + b.oppTeam.pts, g.oppTeam.pts, g.key);
    assert.equal(a.shots.length + b.shots.length, g.shots.length, g.key);
    assert.equal(a.team.tov + b.team.tov, g.team.tov, g.key);
    if (g.log.hasClock) assert.equal((a.windowSec ?? 0) + (b.windowSec ?? 0), g.log.periodLen.reduce((x, y) => x + y, 0), g.key);
  }
});

test("leading, trailing and tied split floor time and player lines exactly", () => {
  for (const g of games.filter((x) => x.log.hasClock)) {
    const parts = (["leading", "trailing", "tied"] as const).map((l) => situationGame(g, sit("all", l)));
    assert.equal(parts.reduce((a, p) => a + p.log.events.length, 0), g.log.events.length);
    for (const [id, line] of Object.entries(g.lines)) {
      const sec = parts.reduce((a, p) => a + (p.lines[id]?.sec ?? 0), 0);
      const pts = parts.reduce((a, p) => a + (p.lines[id]?.pts ?? 0), 0);
      const pf = parts.reduce((a, p) => a + (p.lines[id]?.pf ?? 0), 0);
      const pa = parts.reduce((a, p) => a + (p.lines[id]?.pa ?? 0), 0);
      assert.equal(sec, line.sec, `${g.key} ${id} seconds`);
      assert.equal(pts, line.pts, `${g.key} ${id} points`);
      assert.equal(pf, line.pf, `${g.key} ${id} points while on`);
      assert.equal(pa, line.pa, `${g.key} ${id} points allowed while on`);
    }
  }
});

test("while leading we are ahead on every shot, and shots keep the real score going in", () => {
  for (const g of games) {
    const a = situationGame(g, sit("all", "leading"));
    assert.ok(a.shots.every((s) => s.margin > 0));
    const orig = new Map(g.shots.map((s) => [s.n, s.margin]));
    for (const s of a.shots) assert.equal(s.margin, orig.get(s.n));
  }
});

test("clutch plays are a subset of close plays, and are all late and within 5", () => {
  for (const g of games) {
    const clutch = situationGame(g, sit("clutch"));
    const close = situationGame(g, sit("close"));
    const closeN = new Set(close.log.events.map((e) => e.n));
    for (const e of clutch.log.events) {
      assert.ok(closeN.has(e.n));
      assert.ok(e.q >= 4);
      if (e.c !== null) assert.ok(e.c <= 180);
    }
    assert.ok((clutch.windowSec ?? 0) <= (close.windowSec ?? 0) + 1e-9);
  }
});

test("garbage time starts with a big lead, never in a one-possession game", () => {
  assert.equal(inSituation(sit("garbage"), { margin: 6, q: 4, left: 20 }), false);
  assert.equal(inSituation(sit("meaningful"), { margin: 6, q: 4, left: 20 }), true);
  assert.equal(inSituation(sit("garbage"), { margin: 18, q: 4, left: 150 }), true);
  assert.equal(inSituation(sit("garbage"), { margin: -18, q: 4, left: 150 }), true);
  assert.equal(inSituation(sit("meaningful"), { margin: 12, q: 1, left: 1300 }), true);
  assert.equal(inSituation(sit("clutch"), { margin: 3, q: 4, left: 100 }), true);
  assert.equal(inSituation(sit("clutch"), { margin: 3, q: 3, left: 100 }), false);
  assert.equal(inSituation(sit("clutch", "trailing"), { margin: 3, q: 4, left: 100 }), false);
});

test("filtered games feed the season, lineup and coverage code without special cases", () => {
  const f = situationGames(games, sit("meaningful"));
  const season = analyzeSeason(f);
  assert.ok(season.team.pts > 0 && season.team.pts <= analyzeSeason(games).team.pts);
  const full = lineupRatings(games);
  const part = lineupRatings(f);
  assert.ok(part.reduce((a, l) => a + l.sec, 0) <= full.reduce((a, l) => a + l.sec, 0));
  const c = coverage(games, f);
  assert.ok(c.share > 0 && c.share <= 1 && c.plays <= c.playsAll);
});
