import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { analyzeGame } from "./game";
import { parseBoxCsv, parsePlayByPlay } from "./parse";
import { quarterSegments, segmentDetails } from "./quarters";

const dir = path.join(__dirname, "fixtures");
const games = (["nov17", "nov30", "dec2", "dec4"] as const).map((k) => {
  const log = parsePlayByPlay(readFileSync(path.join(dir, `${k}-pbp.csv`), "utf8"));
  return analyzeGame(log, { key: k, box: parseBoxCsv(readFileSync(path.join(dir, `${k}-box.csv`), "utf8")) });
});

test("tile detail matches the grid and its lineups add up", () => {
  const grid = quarterSegments(games);
  const det = segmentDetails(games);
  const out: string[] = [];
  for (let q = 0; q < 4; q++)
    for (let s = 0; s < 3; s++) {
      const d = det[q][s];
      const c = grid.cells[q][s];
      assert.equal(d.games, grid.games);
      assert.equal(d.us.pts, c.pf, `pf q${q + 1}s${s}`);
      assert.equal(d.opp.pts, c.pa, `pa q${q + 1}s${s}`);
      assert.equal(d.lineups.reduce((a, l) => a + l.pf, 0), c.pf);
      assert.equal(d.lineups.reduce((a, l) => a + l.pa, 0), c.pa);
      assert.equal(d.perGame.reduce((a, g) => a + g.pf, 0), c.pf);
      const sec = d.lineups.reduce((a, l) => a + l.sec, 0);
      assert.ok(sec <= grid.games * 120 + 1, `sec ${sec}`);
      out.push(`q${q + 1}s${s} sec=${Math.round(sec)} lineups=${d.lineups.length} players=${d.players.length} net=${c.net}`);
    }
  writeFileSync("/tmp/zz.txt", out.join("\n"));
});
