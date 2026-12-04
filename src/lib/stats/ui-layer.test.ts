import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { analyzeGame } from "./game";
import { analyzeSeason, seasonLineups } from "./season";
import { parseBoxCsv, parsePlayByPlay } from "./parse";
import { checkAgainstBox } from "./validate";
import { seasonInsights } from "./insights";
import { KILL_SHOT, killShots, killShotsOf, teamProfile } from "./team-stats";
import { lineupRatings, pairRatings, quarterDiagnosis, quarterSegments, rotationByQuarter } from "./quarters";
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

test("kill shots are 10+ unanswered points and match the run list", () => {
  const s = analyzeSeason(games);
  const k = killShots(s.games);
  const expected = s.games.flatMap((g) => g.runs).filter((r) => r.pts >= KILL_SHOT).length;
  assert.equal(k.list.length, expected);
  assert.equal(k.for + k.against, expected);
  for (const g of games) {
    for (const x of killShotsOf(g)) {
      assert.ok(x.pts >= KILL_SHOT);
      const gain = x.side === 0 ? x.to[0] - x.from[0] : x.to[1] - x.from[1];
      const other = x.side === 0 ? x.to[1] - x.from[1] : x.to[0] - x.from[0];
      assert.equal(gain, x.pts);
      assert.equal(other, 0);
    }
  }
});

test("team profile agrees with the season totals", () => {
  const s = analyzeSeason(games);
  const p = teamProfile(s);
  assert.ok(p.pace !== null && p.pace > 30 && p.pace < 120);
  assert.ok(p.pythag !== null && p.pythag > 0.5);
  const efg = p.rows.find((r) => r.key === "efg")!;
  assert.equal(Math.round((efg.us ?? 0) * 1000), Math.round(((s.team.fgm + 0.5 * s.team.tpm) / s.team.fga) * 1000));
  const p3 = p.rows.find((r) => r.key === "p3")!;
  assert.equal(p3.us, s.team.tpm / s.team.tpa);
});

test("quarter diagnosis adds up to the real gap and agrees with the quarter scores", () => {
  const s = analyzeSeason(games);
  for (const q of [1, 2, 3, 4]) {
    const d = quarterDiagnosis(s.games, q)!;
    const sum = d.causes.reduce((a, c) => a + c.pts, 0);
    assert.ok(Math.abs(sum - d.gap) < 1e-9, `Q${q} causes sum ${sum} vs gap ${d.gap}`);
    const net = s.quarterAvg.us[q - 1] - s.quarterAvg.opp[q - 1];
    assert.ok(Math.abs(d.net - net) < 0.06);
  }
});

test("lineup, segment and rotation numbers are consistent", () => {
  const s = analyzeSeason(games);
  const lu = lineupRatings(s.games);
  const pointsFor = lu.reduce((a, l) => a + l.pf, 0);
  assert.equal(pointsFor, s.pf);
  assert.equal(lu.reduce((a, l) => a + l.pa, 0), s.pa);
  assert.ok(pairRatings(s.games).length > lu.length);
  const seg = quarterSegments(s.games);
  assert.equal(seg.games, 2);
  const segPts = seg.cells.flat().reduce((a, c) => a + c.pf, 0);
  const timedPf = s.games.filter((g) => g.log.hasClock).reduce((a, g) => a + g.quarters.us.slice(0, 4).reduce((x, y) => x + y, 0), 0);
  assert.equal(segPts, timedPf);
  const rot = rotationByQuarter(s.games);
  for (const row of rot.tiers) assert.ok(Math.abs(row.reduce((a, t) => a + t.share, 0) - 1) < 1e-9);
});

test("Dec 4 Banks Academy game matches its EasyStats box score", () => {
  const box = parseBoxCsv(readFileSync(path.join(dir, "dec4-box.csv"), "utf8"));
  const g = analyzeGame(parsePlayByPlay(readFileSync(path.join(dir, "dec4-pbp.csv"), "utf8")), { key: "dec4", box });
  assert.equal(`${g.us}-${g.opp}`, "52-29");
  assert.deepEqual(checkAgainstBox(g, box).problems, []);
});
