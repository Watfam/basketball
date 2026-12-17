import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { analyzeGame } from "./game";
import { chancePoints } from "./periods";
import { parseBoxCsv, parsePlayByPlay } from "./parse";
import { buildTimeline, explainWindow, findLineup, floorAt, momentCode, parseMoment, runTags, spanByEvents, spanBySeconds, windowStats } from "./timeline";

const dir = path.join(__dirname, "fixtures");
const games = (["nov17", "nov30", "dec2", "dec4"] as const).map((k) => {
  const log = parsePlayByPlay(readFileSync(path.join(dir, `${k}-pbp.csv`), "utf8"));
  return analyzeGame(log, { key: k, box: parseBoxCsv(readFileSync(path.join(dir, `${k}-box.csv`), "utf8")) });
});
const out: string[] = [];

test("the whole game as a window equals the game analysis", () => {
  for (const g of games) {
    const tl = buildTimeline(g.log);
    g.flow.slice(1).forEach((f) => assert.ok(Math.abs(tl.secs[f.i] - f.sec) < 1e-9, `${g.key} flow sec`));
    const ws = windowStats(tl, [spanBySeconds(tl, 0, tl.total)]);
    assert.equal(ws.us.pts, g.us);
    assert.equal(ws.opp.pts, g.opp);
    for (const k of ["tp", "ro", "rd", "tb"] as const) assert.equal(ws.us[k], g.team[k], `${g.key} team ${k}`);
    for (const [id, l] of Object.entries(g.lines)) {
      const w = ws.players[id];
      if (!w) {
        assert.equal(l.fga + l.fta + l.tov + l.oreb + l.dreb + l.ast + l.stl + l.blk, 0, `${g.key} ${id}`);
        continue;
      }
      for (const k of ["pts", "fgm", "fga", "tpm", "tpa", "ftm", "fta", "oreb", "dreb", "ast", "stl", "tov", "blk", "tp", "ro", "rd", "tb"] as const) assert.equal(w[k], l[k], `${g.key} ${id} ${k}`);
      if (g.log.hasClock) {
        assert.equal(w.pf, l.pf, `${g.key} ${id} pf`);
        assert.equal(w.pa, l.pa, `${g.key} ${id} pa`);
        assert.ok(Math.abs(w.sec - l.sec) < 1e-6, `${g.key} ${id} sec ${w.sec} ${l.sec}`);
      }
    }
    const ch = chancePoints(g);
    assert.equal(ws.mix[0].offTov, ch.us.offTov);
    assert.equal(ws.mix[0].second, ch.us.second);
    assert.equal(ws.mix[1].offTov, ch.opp.offTov);
    assert.equal(ws.mix[1].second, ch.opp.second);
    assert.equal(ws.mix[0].two + ws.mix[0].three + ws.mix[0].ft, g.us);
  }
});

test("a run window holds only the run's points, and each side's explanation is sane", () => {
  let n = 0;
  for (const g of games) {
    const tl = buildTimeline(g.log);
    for (const r of g.runs) {
      const sp = spanByEvents(tl, g.flow[r.from - 1].i + 1, g.flow[r.to].i + 1);
      const ws = windowStats(tl, [sp]);
      const mine = r.side === 0 ? ws.us : ws.opp;
      const theirs = r.side === 0 ? ws.opp : ws.us;
      assert.equal(mine.pts, r.pts, `${g.key} run pts`);
      assert.equal(theirs.pts, 0);
      const lines = explainWindow(ws, r.side, "Evangel", g.opponent);
      assert.ok(lines.length >= 3);
      if (n++ < 6) out.push(`${g.key} ${r.side ? "OPP" : "US"} ${r.pts}-0 :: ${lines.join(" | ")} :: ${runTags(ws, r.side, "Evangel", g.opponent).join("; ")}`);
    }
  }
});

test("lineup finder returns the same minutes and net as the lineup table", () => {
  for (const g of games) {
    if (!g.log.hasClock) continue;
    const tl = buildTimeline(g.log);
    for (const l of g.lineups) {
      if (l.players.length !== 5) continue;
      const spans = findLineup(tl, l.players);
      const ws = windowStats(tl, spans);
      assert.ok(Math.abs(ws.sec - l.sec) < 1e-6, `${g.key} ${l.key} sec`);
      assert.equal(ws.us.pts, l.pf, `${g.key} ${l.key} pf`);
      assert.equal(ws.opp.pts, l.pa, `${g.key} ${l.key} pa`);
    }
    // a single player's spans cover his minutes
    const id = g.log.players[0].id;
    const ws = windowStats(tl, findLineup(tl, [id]));
    assert.ok(Math.abs(ws.sec - (g.lines[id]?.sec ?? 0)) < 1e-6);
    for (let s = 0; s <= tl.total; s += 37) assert.equal(floorAt(tl, s).length, 5, `${g.key} floor at ${s}`);
  }
});

test("moment codes round trip", () => {
  for (const g of games) {
    const tl = buildTimeline(g.log);
    for (const s of [0, 1, 59, 360, 361, 719, 1000, tl.total]) {
      const code = momentCode(tl, s);
      const back = parseMoment(tl, code);
      assert.ok(back !== null, `${g.key} ${code}`);
      if (g.log.hasClock && s > 0) assert.ok(Math.abs(back! - s) < 1, `${g.key} ${code} ${back} ${s}`);
    }
    assert.equal(parseMoment(tl, "nonsense"), null);
  }
  out.push(games.map((g) => `${g.key} clock=${g.log.hasClock}`).join(" "));
  writeFileSync("/tmp/zz.txt", out.join("\n"));
});
