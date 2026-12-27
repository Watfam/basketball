import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { parsePlayByPlay } from "../stats/parse";
import { highlightMoments } from "./clips";
import { applyAutoAnchors, locate, shotTimes, splitPeriods, syncFromClock, videoSecond, type ClockReading } from "./autosync";
import { shotMoments } from "./clips";

const log = parsePlayByPlay(readFileSync(path.join(process.cwd(), "src/lib/stats/fixtures/dec2-pbp.csv"), "utf8"));
const moments = highlightMoments(log);

// A game whose clock never stops: period k starts START[k] seconds into the video.
const START = [60, 800, 1500, 2300, 3000];
const lenOf = (q: number) => log.periodLen[q - 1] ?? log.periodLen[log.periodLen.length - 1];
const truth = (q: number, c: number) => START[q - 1] + (lenOf(q) - c);

function readingsFor(noise: ClockReading[] = []): ClockReading[] {
  const out: ClockReading[] = [];
  for (let q = 1; q <= log.periods; q++) {
    for (let c = lenOf(q) - 5; c >= 65; c -= 7) out.push({ t: truth(q, c), c });
  }
  return [...out, ...noise].sort((a, b) => a.t - b.t);
}

test("the fixture game has a clock to line up with", () => {
  assert.equal(log.hasClock, true);
});

test("a clean run of readings places the highlight plays within a couple of seconds", () => {
  const res = syncFromClock(readingsFor(), log, moments);
  assert.ok(!("error" in res));
  if ("error" in res) return;
  assert.ok(res.placed > moments.length / 2, `placed ${res.placed} of ${moments.length}`);
  const byN = new Map(log.events.map((e) => [e.n, e]));
  for (const a of res.anchors) {
    const e = byN.get(a.n!)!;
    assert.ok(Math.abs(a.at - truth(e.q, e.c!)) <= 2, `n ${a.n} off by ${a.at - truth(e.q, e.c!)}`);
    assert.equal(a.auto, true);
  }
});

test("readings that are plainly wrong are thrown out", () => {
  const bad: ClockReading[] = [
    { t: 130, c: 20 },
    { t: 300, c: 999 },
    { t: 900, c: 17 },
    { t: 1600, c: 410 },
  ];
  const clean = syncFromClock(readingsFor(), log, moments);
  const noisy = syncFromClock(readingsFor(bad), log, moments);
  assert.ok(!("error" in clean) && !("error" in noisy));
  if ("error" in clean || "error" in noisy) return;
  assert.equal(noisy.placed, clean.placed);
  assert.ok(noisy.kept <= noisy.given - 1);
  const want = new Map(clean.anchors.map((a) => [a.n, a.at]));
  for (const a of noisy.anchors) assert.ok(Math.abs(a.at - want.get(a.n)!) <= 2);
});

test("confirmed anchors are left alone and not offered again", () => {
  const first = syncFromClock(readingsFor(), log, moments);
  assert.ok(!("error" in first));
  if ("error" in first) return;
  const mine = first.anchors[0];
  const again = syncFromClock(readingsFor(), log, moments, [{ sec: mine.sec, at: mine.at + 40, n: mine.n }]);
  assert.ok(!("error" in again));
  if ("error" in again) return;
  assert.ok(!again.anchors.some((a) => a.n === mine.n));
  assert.equal(again.anchors.length, first.anchors.length - 1);
});

test("too few readings, or a game without a clock, say so", () => {
  const few = syncFromClock([{ t: 10, c: 400 }], log, moments);
  assert.ok("error" in few);
  const none = syncFromClock(readingsFor(), { ...log, hasClock: false }, moments);
  assert.ok("error" in none);
});

test("periods split at the clock resetting, and a stopped clock places a play at the start of the stretch", () => {
  const split = splitPeriods(
    [
      { t: 0, c: 400 }, { t: 20, c: 380 }, { t: 40, c: 360 },
      { t: 100, c: 470 }, { t: 120, c: 450 }, { t: 140, c: 430 },
    ],
    2,
    [480, 480],
  );
  assert.equal(split[0].length, 3);
  assert.equal(split[1].length, 3);
  const stopped: ClockReading[] = [{ t: 0, c: 100 }, { t: 10, c: 90 }, { t: 20, c: 90 }, { t: 30, c: 90 }, { t: 40, c: 80 }];
  assert.equal(videoSecond(stopped, 90), 10);
  assert.equal(videoSecond(stopped, 85), 35);
});

test("applying keeps pinned anchors, replaces earlier automatic ones, and stays in game order", () => {
  const existing = [
    { sec: 10, at: 100, n: 1 },
    { sec: 20, at: 200, n: 2, auto: true as const },
    { sec: 5, at: 50, n: null },
  ];
  const proposed = [
    { sec: 10, at: 111, n: 1, auto: true as const },
    { sec: 20, at: 222, n: 2, auto: true as const },
    { sec: 30, at: 333, n: 3, auto: true as const },
  ];
  const out = applyAutoAnchors(existing, proposed);
  assert.deepEqual(out.map((a) => [a.n, a.at]), [[null, 50], [1, 100], [2, 222], [3, 333]]);
});

test("when the clock stops between two readings, the play sits where the clock ran to, and the stop is the spread", () => {
  // 4:58 at video 305, then 4:55 at 315: the clock ran 3 seconds and sat still for the other 7 (a whistle).
  const r: ClockReading[] = [{ t: 295, c: 308 }, { t: 305, c: 298 }, { t: 315, c: 295 }, { t: 320, c: 295 }];
  assert.deepEqual(locate(r, 296), { at: 307, spread: 7 });
  assert.equal(videoSecond(r, 296), 307);
  // A clock that ran the whole way has nothing to spread.
  assert.deepEqual(locate(r, 303), { at: 300, spread: 0 });
});

test("shotTimes places misses as well as makes, straight from the clock", () => {
  const shots = shotMoments(log);
  const times = shotTimes(readingsFor(), log, shots);
  assert.ok(shots.some((s) => !s.made));
  const placedMisses = shots.filter((s) => !s.made && times.has(s.n)).length;
  assert.ok(placedMisses > 0, "misses get a position");
  const s = shots.find((x) => times.has(x.n))!;
  const e = log.events.find((x) => x.n === s.n)!;
  assert.ok(Math.abs(times.get(s.n)!.at - truth(e.q, e.c as number)) < 2);
  assert.equal(shotTimes([], log, shots).size, 0);
  assert.equal(shotTimes(readingsFor(), { ...log, hasClock: false }, shots).size, 0);
});
