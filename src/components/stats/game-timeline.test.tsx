import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { renderToString } from "react-dom/server";
import { analyzeGame } from "@/lib/stats/game";
import { parseBoxCsv, parsePlayByPlay } from "@/lib/stats/parse";
import { buildTimeline, findLineup, floorAt, spanByEvents, spanBySeconds, windowStats } from "@/lib/stats/timeline";
import { GameTimeline, Inspector } from "./game-timeline";

const dir = path.join(__dirname, "../../lib/stats/fixtures");
const games = (["nov17", "nov30", "dec2", "dec4"] as const).map((k) => {
  const log = parsePlayByPlay(readFileSync(path.join(dir, `${k}-pbp.csv`), "utf8"));
  return analyzeGame(log, { key: k, box: parseBoxCsv(readFileSync(path.join(dir, `${k}-box.csv`), "utf8")) });
});
const out: string[] = [];

test("the timeline renders for every game, with and without a clock", () => {
  for (const g of games) {
    const html = renderToString(<GameTimeline log={g.log} flow={g.flow} runs={g.runs} shots={g.shots} lineups={g.lineups} teamName="Evangel" opponent="Them" />);
    assert.ok(html.includes("Final"), g.key);
    assert.ok(html.includes("Find a moment"), g.key);
    assert.equal(html.includes("ON THE FLOOR"), g.log.hasClock, `${g.key} lane`);
    out.push(`${g.key} clock=${g.log.hasClock} bytes=${html.length}`);
  }
});

test("the inspector renders a moment, a run window and a lineup window", () => {
  for (const g of games) {
    const tl = buildTimeline(g.log);
    const props = { tl, teamName: "Evangel", opponent: "Them", shots: g.shots, shotSide: "us" as const, onShotSide: () => {}, fullName: (id: string) => id, tag: (id: string) => id, hasClock: g.log.hasClock };
    const mid = tl.total / 2;
    const moment = renderToString(<Inspector {...props} ws={windowStats(tl, [spanBySeconds(tl, 0, mid)])} sel={null} floor={g.log.hasClock ? floorAt(tl, mid) : []} sec={mid} />);
    assert.ok(moment.includes(g.log.hasClock ? "On the floor now" : "Player lines so far"));
    for (const r of g.runs) {
      const sp = spanByEvents(tl, g.flow[r.from - 1].i + 1, g.flow[r.to].i + 1);
      const html = renderToString(<Inspector {...props} ws={windowStats(tl, [sp])} sel={{ kind: "run", spans: [sp], label: "run", side: r.side }} floor={[]} sec={sp.s1} />);
      assert.ok(html.includes("How the points came"));
    }
    if (g.log.hasClock && g.lineups[0]) {
      const sp = findLineup(tl, g.lineups[0].players);
      assert.ok(sp.length > 0);
      const html = renderToString(<Inspector {...props} ws={windowStats(tl, sp)} sel={{ kind: "lineup", spans: sp, label: "five", side: null }} floor={[]} sec={sp[sp.length - 1].s1} />);
      assert.ok(html.includes("Who played in this window"));
    }
    out.push(`${g.key} inspector ok, runs=${g.runs.length}`);
  }
  writeFileSync("/tmp/zz.txt", out.join("\n"));
});
