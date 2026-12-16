import test from "node:test";
import assert from "node:assert/strict";
import { emptyLine, type GameAnalysis, type StatLine } from "./game";
import { teamTrends } from "./team-trends";

const game = (i: number, u: Partial<StatLine>, o: Partial<StatLine> = {}, us = 40, opp = 30): GameAnalysis =>
  ({
    key: `g${i}`,
    opponent: `Opp ${i}`,
    date: `2026-12-${String(10 + i).padStart(2, "0")}`,
    location: "home",
    us,
    opp,
    result: us > opp ? "W" : "L",
    team: { ...emptyLine(), ...u },
    oppTeam: { ...emptyLine(), ...o },
  }) as unknown as GameAnalysis;

const get = (t: ReturnType<typeof teamTrends>, k: string) => t.metrics.find((m) => m.key === k)!;

test("season percentages are weighted by attempts, not averaged", () => {
  const t = teamTrends([game(1, { fgm: 2, fga: 2 }), game(2, { fgm: 8, fga: 20 })]);
  const fg = get(t, "fg");
  assert.equal(fg.values[0], 1);
  assert.equal(fg.values[1], 0.4);
  assert.ok(Math.abs((fg.season ?? 0) - 10 / 22) < 1e-9);
});

test("a game with no attempts has no value and does not drag the season", () => {
  const t = teamTrends([game(1, { tpm: 3, tpa: 6 }), game(2, {})]);
  const tp = get(t, "tp");
  assert.equal(tp.values[1], null);
  assert.equal(tp.season, 0.5);
});

test("rolling starts at the third game and spans three games", () => {
  const t = teamTrends([1, 2, 3, 4].map((i) => game(i, { fgm: i, fga: 10 })));
  const r = get(t, "fg").rolling;
  assert.deepEqual(r.slice(0, 2), [null, null]);
  assert.ok(Math.abs((r[2] ?? 0) - 0.2) < 1e-9);
  assert.ok(Math.abs((r[3] ?? 0) - 0.3) < 1e-9);
});

test("rebound share uses both teams, and defense metrics read the opponent", () => {
  const t = teamTrends([game(1, { oreb: 4, dreb: 16 }, { oreb: 6, dreb: 14, fgm: 9, fga: 36 })]);
  assert.equal(get(t, "reb").season, 20 / 40);
  assert.equal(get(t, "orb").season, 4 / 18);
  assert.equal(get(t, "drb").season, 16 / 22);
  assert.equal(get(t, "ofg").season, 0.25);
});

test("direction needs five games and ignores wobble inside the normal swing", () => {
  const few = teamTrends([1, 2, 3, 4].map((i) => game(i, { fgm: 4, fga: 10 })));
  assert.equal(get(few, "fg").move, null);
  const flat = teamTrends([4, 5, 4, 5, 4, 5].map((m, i) => game(i, { fgm: m, fga: 10 })));
  assert.equal(get(flat, "fg").move, "steady");
  const up = teamTrends([3, 3, 3, 3, 6, 6, 6].map((m, i) => game(i, { fgm: m, fga: 10 })));
  assert.equal(get(up, "fg").move, "up");
  assert.equal(get(up, "fg").better, true);
  const worse = teamTrends([3, 3, 3, 3, 6, 6, 6].map((m, i) => game(i, {}, { fgm: m, fga: 10 })));
  assert.equal(get(worse, "ofg").move, "up");
  assert.equal(get(worse, "ofg").better, false);
});
