import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parsePlayByPlay } from "../stats/parse";
import { highlightMoments, shotMoments } from "./clips";
import { ACTIONS, accuracy, byDefense, cleanResults, cleanTags, cleanWindows, confirmTag, DEFENSES, editTag, report, upsertTag, verdict, withGuesses, type Tag } from "./tags";

const ai = (n: number, action: string, defense: string | null = null): Tag => ({ n, action, defense, ai: { action }, reviewed: false });

test("the defense list has the zones the team actually sees", () => {
  const ids = DEFENSES.map((d) => d.id);
  for (const z of ["3-2 zone", "1-2-2 zone", "2-3 zone", "1-3-1 zone", "2-1-2 zone"]) assert.ok(ids.includes(z), z);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(ACTIONS).size, ACTIONS.length);
});

test("verdicts: right when confirmed as guessed, fixed when changed, coach for a hand tag", () => {
  const t = ai(1, "Ball screen");
  assert.equal(verdict(t), "open");
  assert.equal(verdict(confirmTag(t)), "right");
  assert.equal(verdict(editTag(t, "action", "Isolation")), "fixed");
  assert.equal(verdict(editTag(t, "defense", "1-2-2 zone")), "right", "picking the defense is not a correction of the AI");
  assert.equal(verdict({ n: 2, action: "Isolation", defense: null, ai: null, reviewed: true }), "coach");
});

test("changing a field back to the AI's guess counts as right", () => {
  const t = editTag(editTag(ai(1, "Isolation", "Man to man"), "action", "Post up"), "action", "Isolation");
  assert.equal(verdict(t), "right");
});

test("accuracy is right over right plus fixed, and null before any review", () => {
  assert.equal(accuracy([ai(1, "Isolation", "Man to man")]).pct, null);
  const tags = [confirmTag(ai(1, "Isolation", "Man to man")), confirmTag(ai(2, "Isolation", "Man to man")), confirmTag(ai(3, "Isolation", "Man to man")), editTag(ai(4, "Isolation", "Man to man"), "action", "Post up"), ai(5, "Isolation", "Man to man")];
  assert.deepEqual(accuracy(tags), { right: 3, fixed: 1, open: 1, pct: 75 });
});

test("cleanTags drops junk, unknown labels and repeats", () => {
  const out = cleanTags([{ n: 1, action: "Ball screen", defense: "Made up zone", reviewed: true, ai: { action: "Ball screen", defense: "3-2 zone" } }, { n: 1 }, null, { n: "x" }, { n: 2 }]);
  assert.equal(out.length, 2);
  assert.equal(out[0].defense, null);
  assert.deepEqual(out[0].ai, { action: "Ball screen" });
  assert.equal(out[1].reviewed, false);
  assert.deepEqual(cleanTags("nope"), []);
});

test("withGuesses adds the AI guess only where the coach has no tag", () => {
  const stored = [editTag(ai(1, "Isolation", "Man to man"), "defense", "3-2 zone")];
  const results = cleanResults([{ n: 1, action: "Isolation", defense: "Man to man" }, { n: 2, action: "Transition", defense: "None (fast break)" }, { n: 3, action: "bogus", defense: "bogus" }]);
  const out = withGuesses(stored, results);
  assert.equal(out.length, 2);
  assert.equal(out.find((t) => t.n === 1)?.defense, "3-2 zone");
  assert.equal(out.find((t) => t.n === 2)?.reviewed, false);
  assert.equal(out.find((t) => t.n === 2)?.defense, null, "the AI never fills in a defense");
});

test("upsertTag replaces by shot number", () => {
  const a = ai(1, "Isolation", "Man to man");
  assert.equal(upsertTag([a], confirmTag(a)).length, 1);
  assert.equal(upsertTag([a], ai(2, "Isolation", "Man to man")).length, 2);
});

test("report: defense mix, zone against man, and a best and weakest look", () => {
  const s: { n: number; made: boolean; three: boolean }[] = [];
  const tags: Tag[] = [];
  let n = 0;
  const add = (made: boolean, action: string, defense: string) => {
    n++;
    s.push({ n, made, three: false });
    tags.push(ai(n, action, defense));
  };
  for (let i = 0; i < 6; i++) add(i < 4, "Ball screen", "Man to man");
  for (let i = 0; i < 5; i++) add(i < 1, "Isolation", "3-2 zone");
  for (let i = 0; i < 4; i++) add(i < 1, "Isolation", "1-2-2 zone");
  const d = byDefense(s, tags);
  assert.deepEqual(d.map((x) => [x.label, x.made, x.att]), [["Man to man", 4, 6], ["3-2 zone", 1, 5], ["1-2-2 zone", 1, 4]]);
  const r = report(s, tags);
  assert.match(r[0].text, /Man to man: 6 of 15/);
  assert.ok(r.some((f) => /any zone we shot 2 for 9 \(22%\).*worse.*67%/.test(f.text)));
  assert.ok(r.some((f) => /Best look: Ball screen/.test(f.text)));
  assert.ok(r.some((f) => /Weakest look: Isolation/.test(f.text)));
});

test("report stays quiet about a thin sample and with no tags", () => {
  assert.deepEqual(report([], []), []);
  const r = report([{ n: 1, made: true, three: false }], [ai(1, "Isolation", "3-2 zone")]);
  assert.equal(r.length, 1);
});

test("cleanWindows keeps sane clip windows only", () => {
  assert.deepEqual(cleanWindows([{ n: 1, start: 10.4, end: 20.2 }, { n: 2, start: 5, end: 5 }, { n: 3, start: 0, end: 600 }, { n: "x", start: 1, end: 2 }]), [{ n: 1, start: 10, end: 21 }]);
  assert.deepEqual(cleanWindows([{ n: 1, start: 10, end: 20, hint: "  #12 Sam, a made three in Q2 " }]), [{ n: 1, start: 10, end: 20, hint: "#12 Sam, a made three in Q2" }]);
});

test("shotMoments lists every attempt, and each made one is also a highlight moment", () => {
  const log = parsePlayByPlay(readFileSync(path.join(process.cwd(), "src/lib/stats/fixtures/dec2-pbp.csv"), "utf8"));
  const shots = shotMoments(log);
  const ours = log.events.filter((e) => e.s === 0 && e.p && (e.k === "fg2" || e.k === "fg3"));
  assert.equal(shots.length, ours.length);
  assert.ok(shots.some((s) => !s.made));
  assert.ok(shots.every((s, i) => i === 0 || shots[i - 1].sec <= s.sec));
  const ns = new Set(shots.filter((s) => s.made).map((s) => s.n));
  for (const m of highlightMoments(log).filter((m) => m.kind === "three" || m.kind === "bucket" || m.kind === "putback")) assert.ok(ns.has(m.n), `highlight ${m.n}`);
  assert.ok(shots.filter((s) => s.x !== null).length > 0);
});
