import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { droughtsOf } from "./droughts";
import { analyzeGame } from "./game";
import { parseBoxCsv, parsePlayByPlay } from "./parse";

const dir = path.join(__dirname, "fixtures");
const games = (["nov17", "nov30", "dec2", "dec4"] as const).map((k) => {
  const log = parsePlayByPlay(readFileSync(path.join(dir, `${k}-pbp.csv`), "utf8"));
  return analyzeGame(log, { key: k, box: parseBoxCsv(readFileSync(path.join(dir, `${k}-box.csv`), "utf8")) });
});

test("droughts are scoreless for us, inside one period, and untimed games have none", () => {
  let total = 0;
  for (const g of games) {
    const ds = droughtsOf(g, 120);
    if (!g.log.hasClock) assert.equal(ds.length, 0);
    for (const d of ds) {
      total++;
      assert.ok(d.sec >= 120);
      assert.ok(d.fromClock > d.toClock);
      const scored = g.log.events.filter((e) => e.q === d.q && e.s === 0 && e.m && e.c !== null && e.c < d.fromClock && e.c > d.toClock);
      assert.equal(scored.length, 0, `${g.key} Q${d.q} scored inside a drought`);
      assert.ok(d.lineups.reduce((n, l) => n + l.sec, 0) <= d.sec * 1.0 + 1);
    }
  }
  assert.ok(total > 0);
});
