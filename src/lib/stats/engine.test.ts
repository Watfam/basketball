import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseBoxCsv, parsePlayByPlay } from "./parse";
import { analyzeGame } from "./game";
import { winProbability } from "./winprob";
import { matchRoster } from "./roster-match";

const fx = (n: string) => readFileSync(join(__dirname, "fixtures", n), "utf8");
const games = ["nov17", "nov30", "dec2"].map((k) => {
  const log = parsePlayByPlay(fx(`${k}-pbp.csv`));
  const box = parseBoxCsv(fx(`${k}-box.csv`));
  return { k, log, box, a: analyzeGame(log, { key: k, box }) };
});

for (const g of games) {
  test(`${g.k}: final score matches the box score`, () => {
    assert.equal(g.a.us, g.box.us.pts);
    assert.equal(g.a.opp, g.box.opp.pts);
  });

  test(`${g.k}: every player's line matches the box score`, () => {
    for (const row of g.box.players) {
      const p = g.log.players.find((x) => x.jersey === row.jersey);
      if (!p) {
        assert.equal(row.fga + row.fta + row.oreb + row.dreb + row.ast + row.tov + row.stl + row.blk, 0, `#${row.jersey} has stats but isn't in the log`);
        continue;
      }
      const l = g.a.lines[p.id];
      const got = {
        fg: `${l.fgm}-${l.fga}`,
        tp: `${l.tpm}-${l.tpa}`,
        ft: `${l.ftm}-${l.fta}`,
        oreb: l.oreb,
        dreb: l.dreb,
        stl: l.stl,
        tov: l.tov,
        blk: l.blk,
        ast: l.ast,
        pts: l.pts,
      };
      const want = {
        fg: `${row.fgm}-${row.fga}`,
        tp: `${row.tpm}-${row.tpa}`,
        ft: `${row.ftm}-${row.fta}`,
        oreb: row.oreb,
        dreb: row.dreb,
        stl: row.stl,
        tov: row.tov,
        blk: row.blk,
        ast: row.ast,
        pts: row.pts,
      };
      assert.deepEqual(got, want, `#${row.jersey} ${row.name}`);
    }
  });

  test(`${g.k}: plus/minus matches the box score`, () => {
    for (const row of g.box.players) {
      const p = g.log.players.find((x) => x.jersey === row.jersey);
      if (!p || row.pm === null) continue;
      const l = g.a.lines[p.id];
      assert.equal(l.pf - l.pa, row.pm, `#${row.jersey} ${row.name} +/-`);
    }
  });

  test(`${g.k}: opponent totals match the box score`, () => {
    const o = g.a.oppTeam;
    assert.equal(`${o.fgm}-${o.fga}`, `${g.box.opp.fgm}-${g.box.opp.fga}`);
    assert.equal(`${o.tpm}-${o.tpa}`, `${g.box.opp.tpm}-${g.box.opp.tpa}`);
    assert.equal(`${o.ftm}-${o.fta}`, `${g.box.opp.ftm}-${g.box.opp.fta}`);
    assert.equal(o.tov, g.box.opp.tov);
  });
}

test("minutes line up with the box score where there is a clock", () => {
  for (const g of games.filter((x) => x.log.hasClock)) {
    for (const row of g.box.players) {
      if (row.min === null) continue;
      const p = g.log.players.find((x) => x.jersey === row.jersey);
      if (!p) continue;
      const min = g.a.lines[p.id].sec / 60;
      assert.ok(Math.abs(min - row.min) <= 1.01, `${g.k} #${row.jersey}: computed ${min.toFixed(1)} vs box ${row.min}`);
    }
  }
});

test("quarter scores add up to the final", () => {
  for (const g of games) {
    assert.equal(g.a.quarters.us.reduce((a, b) => a + b, 0), g.a.us);
    assert.equal(g.a.quarters.opp.reduce((a, b) => a + b, 0), g.a.opp);
  }
});

test("every assist is tied to a made basket where the log allows it", () => {
  for (const g of games.filter((x) => x.k !== "nov17")) {
    const linked = g.a.shots.filter((s) => s.side === 0 && s.ast).length;
    assert.equal(linked, g.a.team.ast, g.k);
  }
});

test("shots land on the half court and threes sit outside the arc", () => {
  for (const g of games) {
    for (const s of g.a.shots) {
      assert.ok(s.x >= 0 && s.x <= 50 && s.y >= 0 && s.y <= 47, `${g.k} #${s.n}`);
      if (s.three) assert.ok(s.dist >= 19, `${g.k} three at ${s.dist.toFixed(1)}ft`);
    }
  }
});

test("win probability starts even, ends at the result, and moves the right way", () => {
  for (const g of games) {
    assert.equal(g.a.flow[0].wp, 0.5);
    assert.equal(g.a.flow[g.a.flow.length - 1].wp, g.a.result === "W" ? 1 : 0);
  }
  assert.ok(winProbability(10, 600) > winProbability(5, 600));
  assert.ok(winProbability(5, 60) > winProbability(5, 600));
  assert.ok(winProbability(-8, 300) < 0.5);
  assert.equal(winProbability(0, 0), 0.5);
});

test("roster matching: jersey and last name, then jersey, then name", () => {
  const players = [
    { id: "a", jersey: "3", name: "L. Sparks" },
    { id: "b", jersey: "40", name: "B. Reynolds" },
    { id: "c", jersey: "5", name: "V. Aymin" },
    { id: "d", jersey: "12", name: "A. Susic" },
  ];
  const roster = [
    { id: "r1", name: "Landon Sparks", jersey: "3" },
    { id: "r2", name: "Brayden Reynolds", jersey: "4" },
    { id: "r3", name: "Aiden Susic", jersey: null },
  ];
  const m = matchRoster(players, roster);
  assert.deepEqual(m.map((x) => [x.player.id, x.member?.id ?? null, x.how]), [
    ["a", "r1", "jersey+name"],
    ["b", "r2", "name"],
    ["c", null, null],
    ["d", "r3", "name"],
  ]);
});
