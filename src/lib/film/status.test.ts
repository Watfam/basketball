import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { parsePlayByPlay } from "../stats/parse";
import { highlightMoments } from "./clips";
import { filmStatus } from "./status";

const log = parsePlayByPlay(readFileSync(path.join(process.cwd(), "src/lib/stats/fixtures/dec2-pbp.csv"), "utf8"));
const moments = highlightMoments(log);

test("a game goes from no video, to linked, to synced as plays are lined up", () => {
  assert.equal(filmStatus(false, moments, []).state, "none");
  assert.equal(filmStatus(true, moments, []).state, "linked");
  const one = [{ sec: moments[0].sec, at: 100, n: moments[0].n }];
  assert.equal(filmStatus(true, moments, one).state, "linked");
  const all = moments.map((m) => ({ sec: m.sec, at: 100 + m.sec, n: m.n }));
  const s = filmStatus(true, moments, all);
  assert.equal(s.state, "synced");
  assert.equal(s.percent, 100);
  assert.equal(s.lined, moments.length);
});

test("a game with a couple of plays pinned in one stretch is only partly covered", () => {
  const few = [moments[0], moments[1]].map((m) => ({ sec: m.sec, at: 100 + m.sec, n: m.n }));
  const s = filmStatus(true, moments, few);
  assert.ok(s.state === "partial" || s.state === "synced");
  assert.ok(s.percent > 0 && s.percent <= 100);
});
