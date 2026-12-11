import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { analyzeGame } from "./game";
import { parseBoxCsv, parsePlayByPlay } from "./parse";
import { CLOSE_WITHIN, closingOf, closingSeason } from "./closing";
import { LUCK_ZONES, ftSplit, luckCounts, luckDelta, luckZoneOf, rematches, turnoverLedger, usageMap, usageNotes } from "./extras";

const dir = path.join(__dirname, "fixtures");
const games = (["nov17", "nov30", "dec2", "dec4"] as const).map((k) => {
  const log = parsePlayByPlay(readFileSync(path.join(dir, `${k}-pbp.csv`), "utf8"));
  return analyzeGame(log, { key: k, box: parseBoxCsv(readFileSync(path.join(dir, `${k}-box.csv`), "utf8")) });
});

test("closing: the last five minutes add up to the game's own score", () => {
  for (const g of games) {
    const c = closingOf(g);
    if (!c) {
      assert.ok(!g.log.hasClock || g.log.periods < 4);
      continue;
    }
    const final = g.quarters.us.slice(0, 4).reduce((a, b) => a + b, 0) - g.quarters.opp.slice(0, 4).reduce((a, b) => a + b, 0);
    assert.equal(c.leadEnd, final);
    assert.equal(c.leadStart + c.us.pts - c.opp.pts, c.leadEnd);
    assert.equal(c.close, Math.abs(c.leadStart) <= CLOSE_WITHIN);
    assert.equal(c.tovAt.length, c.us.tov + c.opp.tov);
    assert.ok(c.us.ftm <= c.us.fta);
    const mine = c.players.reduce((a, p) => a + p.tov, 0);
    assert.ok(mine <= c.us.tov);
  }
  const s = closingSeason(games);
  assert.equal(s.close.length, s.all.filter((c) => c.close).length);
  assert.equal(s.total.us.pts, s.close.reduce((a, c) => a + c.us.pts, 0));
});

test("free throws: quarters and shooters both add up to the team line", () => {
  const f = ftSplit(games);
  assert.equal(f.total.a, games.reduce((a, g) => a + g.team.fta, 0));
  assert.equal(f.total.m, games.reduce((a, g) => a + g.team.ftm, 0));
  assert.equal(f.byQuarter.reduce((a, c) => a + c.a, 0), f.total.a);
  assert.equal(f.byPlayer.reduce((a, p) => a + p.a, 0), f.total.a);
});

test("turnover ledger: both columns are the same chance points the periods tab reports", () => {
  const l = turnoverLedger(games);
  assert.equal(l.rows.length, games.length);
  assert.equal(l.ours, l.rows.reduce((a, r) => a + r.ours, 0));
  assert.equal(l.theirs, l.rows.reduce((a, r) => a + r.theirs, 0));
  assert.ok(l.rows.every((r) => r.ours <= r.margin + games.find((g) => g.key === r.key)!.opp));
  assert.ok(l.share === null || (l.share >= 0 && l.share <= 1));
});

test("shot luck: every field goal lands in exactly one bucket and deltas are zero at the actual rate", () => {
  const shots = games.flatMap((g) => g.shots);
  const c = luckCounts(shots);
  const sum = (side: "us" | "opp") => Object.values(c[side]).reduce((a, z) => a + z.a, 0);
  assert.equal(sum("us") + sum("opp"), shots.length);
  for (const s of shots) assert.ok(LUCK_ZONES.some((z) => z.id === luckZoneOf(s)));
  const z = c.us.three;
  assert.ok(Math.abs(luckDelta(z, z.a ? (z.m / z.a) * 100 : 0, 3)) < 1e-9);
  assert.equal(luckDelta({ m: 5, a: 10 }, 40, 3), 3);
});

test("who should shoot: dots reproduce points per shot and the notes only name real players", () => {
  const players = Object.entries(games[3].lines).map(([id, line]) => {
    const p = games[3].log.players.find((x) => x.id === id)!;
    return { id, jersey: p.jersey, name: p.name, line };
  });
  const map = usageMap(players, games[3].team);
  if (!map) return;
  for (const d of map.dots) assert.ok(Math.abs(d.pps * d.shots - d.pts) < 1e-9);
  const names = new Set(map.dots.map((d) => d.name));
  for (const n of usageNotes(map)) assert.ok([...names].some((x) => n.text.includes(x)));
});

test("rematches pair only opponents played more than once, oldest first", () => {
  for (const r of rematches(games)) {
    assert.ok(r.meetings.length > 1);
    const dates = r.meetings.map((m) => m.date ?? "");
    assert.deepEqual(dates, [...dates].sort());
  }
  const before = rematches(games).find((r) => r.meetings.some((m) => m.key === games[0].key))?.meetings.length ?? 1;
  const doubled = rematches([...games, { ...games[0], key: "again", date: "2099-01-01" }]).find((r) => r.meetings.some((m) => m.key === "again"));
  assert.ok(doubled);
  assert.equal(doubled.meetings.length, before + 1);
  assert.equal(doubled.meetings[doubled.meetings.length - 1].key, "again");
});
