import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { parsePlayByPlay } from "../stats/parse";
import { buildClips, clipWindow, dropAnchor, highlightMoments, highlightsText, nextToCheck, setAnchor, videoTime, watchUrl, youtubeId, type Anchor } from "./clips";

const log = parsePlayByPlay(readFileSync(path.join(process.cwd(), "src/lib/stats/fixtures/dec2-pbp.csv"), "utf8"));

test("YouTube links in any common shape give the id", () => {
  assert.equal(youtubeId("https://youtu.be/_T5Y3IiAqqY?is=zPzt-c0cRBZj4O9F"), "_T5Y3IiAqqY");
  assert.equal(youtubeId("https://www.youtube.com/watch?v=_T5Y3IiAqqY&t=40s"), "_T5Y3IiAqqY");
  assert.equal(youtubeId("youtube.com/live/_T5Y3IiAqqY?feature=share"), "_T5Y3IiAqqY");
  assert.equal(youtubeId("https://m.youtube.com/shorts/_T5Y3IiAqqY"), "_T5Y3IiAqqY");
  assert.equal(youtubeId("_T5Y3IiAqqY"), "_T5Y3IiAqqY");
  assert.equal(youtubeId("https://vimeo.com/12345"), null);
  assert.equal(youtubeId("https://youtu.be/short"), null);
  assert.equal(youtubeId(""), null);
  assert.equal(watchUrl("abc", 61.9), "https://youtu.be/abc?t=61");
});

test("moments are only our highlight plays, in game order, and match the box score", () => {
  const ms = highlightMoments(log);
  assert.ok(ms.length > 10);
  for (let i = 1; i < ms.length; i++) assert.ok(ms[i].sec >= ms[i - 1].sec);
  const ids = new Set(log.players.map((p) => p.id));
  assert.ok(ms.every((m) => ids.has(m.playerId)));
  const count = (k: string) => ms.filter((m) => m.kind === k).length;
  const mine = log.events.filter((e) => e.s === 0);
  assert.equal(count("three"), mine.filter((e) => e.k === "fg3" && e.m).length);
  assert.equal(count("assist"), mine.filter((e) => e.k === "ast").length);
  assert.equal(count("steal"), mine.filter((e) => e.k === "stl").length);
  assert.equal(count("block"), mine.filter((e) => e.k === "blk").length);
  assert.equal(count("bucket") + count("putback"), mine.filter((e) => e.k === "fg2" && e.m).length);
  assert.ok(ms.some((m) => m.withId), "some buckets know who assisted");
  for (const m of ms.filter((x) => x.withId)) assert.notEqual(m.withId, m.playerId);
});

test("with no anchors nothing is placed; one anchor shifts everything, later moments run slower than the clock", () => {
  assert.equal(videoTime([], 100), null);
  const tip: Anchor = { sec: 0, at: 120, n: null };
  assert.equal(videoTime([tip], 0), 120);
  assert.ok((videoTime([tip], 600) as number) > 720);
  assert.equal(videoTime([tip], -5) !== null, true);
});

test("between anchors time is a straight line, and a confirmed moment lands exactly", () => {
  const a: Anchor[] = [{ sec: 0, at: 100, n: null }, { sec: 600, at: 1000, n: 7 }];
  assert.equal(videoTime(a, 300), 550);
  assert.equal(videoTime(a, 600), 1000);
  const b = setAnchor(a, { sec: 300, at: 700, n: 3 });
  assert.equal(videoTime(b, 300), 700);
  assert.equal(videoTime(b, 150), 400);
  assert.equal(videoTime(b, 450), 850);
});

test("past the last anchor it follows the overall pace, kept in a sane range", () => {
  const a: Anchor[] = [{ sec: 0, at: 0, n: null }, { sec: 600, at: 1200, n: 1 }];
  assert.equal(videoTime(a, 900), 1800);
  const wild: Anchor[] = [{ sec: 0, at: 0, n: null }, { sec: 600, at: 6000, n: 1 }];
  assert.equal(videoTime(wild, 700), 6000 + 100 * 3);
  const never = videoTime([{ sec: 500, at: 20, n: 1 }], 0) as number;
  assert.equal(never, 0);
});

test("re-confirming replaces, tip-off is its own slot, dropping works", () => {
  let a: Anchor[] = [];
  a = setAnchor(a, { sec: 0, at: 50, n: null });
  a = setAnchor(a, { sec: 0, at: 60, n: null });
  a = setAnchor(a, { sec: 200, at: 400, n: 9 });
  a = setAnchor(a, { sec: 200, at: 410, n: 9 });
  assert.deepEqual(a.map((x) => [x.n, x.at]), [[null, 60], [9, 410]]);
  assert.deepEqual(dropAnchor(a, 9).map((x) => x.n), [null]);
});

test("clips: estimated ones are flagged, confirmed ones are exact, marks always appear", () => {
  const ms = highlightMoments(log);
  const first = ms[0];
  const anchors: Anchor[] = [{ sec: 0, at: 90, n: null }, { sec: first.sec, at: 200, n: first.n }];
  const clips = buildClips(ms, anchors, [{ id: "m1", at: 30, playerId: null, label: "Great ball movement" }]);
  assert.equal(clips.length, ms.length + 1);
  const c = clips.find((x) => x.id === `e${first.n}`)!;
  assert.ok(c.confirmed && c.at === 200);
  assert.equal(clips.filter((x) => x.confirmed).length, 2);
  for (let i = 1; i < clips.length; i++) assert.ok(clips[i].at >= clips[i - 1].at);
  assert.deepEqual(clipWindow(200), { start: 194, end: 204 });
  assert.deepEqual(clipWindow(2), { start: 0, end: 6 });
  assert.equal(buildClips(ms, [], []).length, 0);
});

test("the next one to check is the moment furthest from any anchor", () => {
  const ms = highlightMoments(log);
  const tip: Anchor = { sec: 0, at: 0, n: null };
  const next = nextToCheck(ms, [tip])!;
  assert.equal(next.sec, Math.max(...ms.map((m) => m.sec)));
  const after = nextToCheck(ms, [tip, { sec: next.sec, at: 100, n: next.n }])!;
  assert.notEqual(after.n, next.n);
  assert.equal(nextToCheck([], [tip]), null);
});

test("the text for a family has one link per clip", () => {
  const txt = highlightsText("#2 C. Watford", "vs Central", "VID", [
    { id: "e1", playerId: "x", kind: "three", label: "Three", when: "Q1 4:12", at: 100, confirmed: true, start: 94, end: 104 },
  ]);
  assert.equal(txt, "#2 C. Watford - vs Central\nQ1 4:12 Three https://youtu.be/VID?t=94");
});
