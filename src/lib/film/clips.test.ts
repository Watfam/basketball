import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { parsePlayByPlay } from "../stats/parse";
import { buildClips, clipWindow, dropAnchor, fitCheck, highlightMoments, highlightsText, nextToCheck, placeMoment, playClock, setAnchor, watchUrl, youtubeId, type Anchor, type Moment } from "./clips";

const fixture = (f: string) => parsePlayByPlay(readFileSync(path.join(process.cwd(), "src/lib/stats/fixtures", f), "utf8"));
const log = fixture("dec2-pbp.csv");
const mk = (n: number, sec: number, seg = 0, rate = 1): Moment => ({ n, kind: "bucket", playerId: "p", sec, seg, rate, when: "Q1", label: "Bucket", withId: null });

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

test("with no anchors nothing is placed; one anchor shifts everything at the default pace", () => {
  const ms = [mk(1, 0), mk(2, 600), mk(3, 600, 0, 1.5)];
  assert.equal(placeMoment(ms, [], ms[0]), null);
  const tip: Anchor = { sec: 0, at: 120, n: null };
  assert.equal(placeMoment(ms, [tip], ms[0]), 120);
  assert.equal(placeMoment(ms, [tip], ms[1]), 720);
  assert.equal(placeMoment(ms, [tip], ms[2]), 1020);
});

test("between anchors time is a straight line, and a confirmed moment lands exactly", () => {
  const ms = [mk(3, 300), mk(5, 150), mk(6, 450), mk(7, 600)];
  const a: Anchor[] = [{ sec: 0, at: 100, n: null }, { sec: 600, at: 1000, n: 7 }];
  assert.equal(placeMoment(ms, a, ms[0]), 550);
  assert.equal(placeMoment(ms, a, ms[3]), 1000);
  const b = setAnchor(a, { sec: 300, at: 700, n: 3 });
  assert.equal(placeMoment(ms, b, ms[0]), 700);
  assert.equal(placeMoment(ms, b, ms[1]), 400);
  assert.equal(placeMoment(ms, b, ms[2]), 850);
});

test("a break in the video shifts only its own stretch of play", () => {
  // Plays 1-2 are in the first stretch; the video skips 600s of halftime before the second.
  const ms = [mk(1, 100, 0), mk(2, 200, 0), mk(3, 320, 1), mk(4, 400, 1), mk(5, 500, 1)];
  const a: Anchor[] = [{ sec: 0, at: 50, n: null }, { sec: 320, at: 1000, n: 3 }];
  assert.equal(placeMoment(ms, a, ms[1]), 250);
  assert.equal(placeMoment(ms, a, ms[3]), 1080);
  assert.equal(placeMoment(ms, a, ms[4]), 1180);
});

test("a stretch with nothing confirmed leans on the nearest anchors overall", () => {
  const ms = [mk(1, 100, 0), mk(2, 400, 1)];
  const a: Anchor[] = [{ sec: 0, at: 50, n: null }, { sec: 100, at: 160, n: 1 }];
  assert.equal(placeMoment(ms, a, ms[1]), 160 + 300);
});

test("past the last anchor it follows the pace the anchors show, kept in a sane range", () => {
  const ms = [mk(1, 600), mk(2, 700)];
  const a: Anchor[] = [{ sec: 0, at: 0, n: null }, { sec: 600, at: 900, n: 1 }];
  assert.equal(placeMoment(ms, a, ms[1]), 900 + 100 * 1.5);
  const wild: Anchor[] = [{ sec: 0, at: 0, n: null }, { sec: 600, at: 6000, n: 1 }];
  assert.equal(placeMoment(ms, wild, ms[1]), 6000 + 100 * 2);
  assert.equal(placeMoment([mk(1, 0)], [{ sec: 500, at: 20, n: null }], mk(1, 0)), 20);
});

test("an anchor saved against an older clock is read again from its play", () => {
  const ms = [mk(4, 250)];
  const a: Anchor[] = [{ sec: 9999, at: 800, n: 4 }];
  assert.equal(placeMoment(ms, a, ms[0]), 800);
  assert.equal(placeMoment(ms, [{ sec: 1, at: 5, n: 77 }], ms[0]), null);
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

test("the next one to check: a stretch with nothing confirmed first, then the one furthest from a confirmed play", () => {
  const ms = [mk(1, 10, 0), mk(2, 200, 0), mk(3, 300, 1), mk(4, 380, 1), mk(5, 500, 1)];
  const tip: Anchor = { sec: 0, at: 0, n: null };
  assert.equal(nextToCheck(ms, [tip])!.n, 3);
  const both = [tip, { sec: 300, at: 400, n: 3 }];
  assert.equal(nextToCheck(ms, both)!.n, 2);
  assert.equal(nextToCheck(ms, [...both, { sec: 200, at: 300, n: 2 }])!.n, 5);
  assert.equal(nextToCheck([], [tip]), null);
});

test("the fit check takes each confirmed play out and sees how far off the rest would put it", () => {
  const ms = [mk(1, 100), mk(2, 200), mk(3, 300), mk(4, 400)];
  const tip: Anchor = { sec: 0, at: 10, n: null };
  assert.equal(fitCheck(ms, [tip]), null);
  const exact: Anchor[] = [tip, { sec: 0, at: 110, n: 1 }, { sec: 0, at: 310, n: 3 }];
  const f = fitCheck(ms, exact)!;
  assert.equal(f.tested, 2);
  assert.equal(f.worst, 0);
  const off: Anchor[] = [tip, { sec: 0, at: 110, n: 1 }, { sec: 0, at: 330, n: 3 }, { sec: 0, at: 405, n: 4 }];
  const g = fitCheck(ms, off)!;
  assert.equal(g.tested, 3);
  assert.ok(g.worst > 10 && g.typical <= g.worst);
});

test("the play clock keeps the stoppages the game clock hides, one stretch of play per period", () => {
  const c = fixture("dec10-pbp.csv");
  assert.ok(c.events.every((e) => typeof e.w === "number"));
  const pc = playClock(c);
  assert.ok(pc.wall);
  for (let i = 1; i < pc.secs.length; i++) assert.ok(pc.secs[i] >= pc.secs[i - 1]);
  assert.equal(new Set(pc.segs).size, 4);
  // Q1 is six minutes of game clock but about nine of real time.
  const q1 = c.events.map((e, i) => [e, pc.secs[i]] as const).filter(([e]) => e.q === 1);
  assert.ok(q1[q1.length - 1][1] - q1[0][1] > 480);
  const old = { ...c, events: c.events.map(({ w, ...e }) => (void w, e)) };
  const oc = playClock(old);
  assert.equal(oc.wall, false);
  assert.deepEqual([...new Set(oc.segs)], [0, 1, 2, 3]);
  assert.ok(highlightMoments(old).every((m) => m.rate === 1.5));
});

test("lined up once per period, plays land within seconds even though the game clock stopped", () => {
  const c = fixture("dec10-pbp.csv");
  const ms = highlightMoments(c);
  // A made-up video: the scorekeeper keyed each play 4s after it happened, and the recording has an extra 8 minutes at halftime.
  const truth = (m: Moment) => 60 + m.sec + 4 + (m.seg >= 2 ? 480 : 0) + (m.seg >= 1 ? 25 : 0);
  const anchors: Anchor[] = [{ sec: 0, at: 60, n: null }];
  for (let seg = 0; seg < 4; seg++) {
    const m = ms.find((x) => x.seg === seg)!;
    anchors.push({ sec: 0, at: truth(m), n: m.n });
  }
  let worst = 0;
  for (const m of ms) worst = Math.max(worst, Math.abs((placeMoment(ms, anchors, m) as number) - truth(m)));
  assert.ok(worst < 1, `worst miss ${worst}s`);
  assert.equal(nextToCheck(ms, [anchors[0]])!.seg, 1);
  // With only the tip-off, the same plays are off by minutes by the end of the game.
  const tipOnly = Math.abs((placeMoment(ms, [anchors[0]], ms[ms.length - 1]) as number) - truth(ms[ms.length - 1]));
  assert.ok(tipOnly > 300);
});

test("the text for a family has one link per clip", () => {
  const txt = highlightsText("#2 C. Watford", "vs Central", "VID", [
    { id: "e1", playerId: "x", kind: "three", label: "Three", when: "Q1 4:12", at: 100, confirmed: true, start: 94, end: 104 },
  ]);
  assert.equal(txt, "#2 C. Watford - vs Central\nQ1 4:12 Three https://youtu.be/VID?t=94");
});

test("re-uploading a game imported before entry times adds them without touching anything else", async () => {
  const { withEntryTimes } = await import("../stats/store");
  const fresh = fixture("dec10-pbp.csv");
  const stored = { ...fresh, events: fresh.events.map(({ w, ...e }) => (void w, e)) };
  const merged = withEntryTimes(stored, fresh)!;
  assert.ok(merged.events.every((e, i) => e.w === fresh.events[i].w));
  assert.deepEqual(merged.players, stored.players);
  assert.equal(withEntryTimes(merged, fresh), null);
  assert.equal(withEntryTimes(stored, fixture("dec2-pbp.csv")), null);
  assert.equal(withEntryTimes(null, fresh), null);
});
