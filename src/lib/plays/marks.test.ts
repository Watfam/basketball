import test from "node:test";
import assert from "node:assert/strict";
import { addLabel, HOOPS, labelAt, labelBox, labelCaption, lineTag, lineTrimFor, removeLabel, snapToHoop, updateLabel } from "./marks.ts";
import { duplicateFrameAt, nextFrame } from "./frames.ts";
import { computeContentBounds } from "./bounds.ts";
import { mirrorFrame } from "./mirror.ts";
import { interpolateFrame } from "./playback.ts";
import type { Frame, FrameLabel } from "./types.ts";

const frame: Frame = {
  offense: [
    { id: "O1", pos: { x: 25, y: 60 } },
    { id: "O2", pos: { x: 40, y: 56 } },
    { id: "O3", pos: { x: 10, y: 56 } },
    { id: "O4", pos: { x: 40, y: 40 } },
    { id: "O5", pos: { x: 10, y: 40 } },
  ],
  defense: [],
  ballHolder: "O1",
  lines: [],
  note: "",
};

const text: FrameLabel = { id: "a", kind: "text", text: "Weak side", pos: { x: 20, y: 30 } };
const sub: FrameLabel = { id: "b", kind: "sub", text: "12", forId: "O3", pos: { x: 30, y: 30 } };

test("a shot dragged near a rim lands on it, and far from both stays put", () => {
  assert.deepEqual(snapToHoop({ x: 27, y: 9 }), HOOPS[0]);
  assert.deepEqual(snapToHoop({ x: 22, y: 84 }), HOOPS[1]);
  assert.deepEqual(snapToHoop({ x: 25, y: 47 }), { x: 25, y: 47 });
});

test("only handoffs and shots wear a tag", () => {
  const pts = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
  assert.equal(lineTag({ id: "l", type: "pass", color: "black", points: pts }), null);
  assert.deepEqual(lineTag({ id: "l", type: "handoff", color: "black", points: pts }), { text: "H", pos: { x: 5, y: 0 } });
  const shot = lineTag({ id: "l", type: "shot", color: "black", points: pts });
  assert.equal(shot?.text, "SHOT");
  assert.notEqual(shot?.pos.y, 0);
});

test("shot lines stop closer to the rim than arrows do", () => {
  assert.ok(lineTrimFor("shot") < lineTrimFor("cut"));
});

test("captions: a sub reads 'N in for M', text is itself", () => {
  assert.equal(labelCaption(sub), "12 in for 3");
  assert.equal(labelCaption(text), "Weak side");
  assert.ok(labelBox({ ...text, text: "A much longer label" }).w > labelBox(text).w);
});

test("labelAt returns the topmost label under the touch", () => {
  const overlap: FrameLabel = { ...text, id: "c", pos: { x: 20.5, y: 30 } };
  assert.equal(labelAt([text, overlap], { x: 20.2, y: 30 })?.id, "c");
  assert.equal(labelAt([text], { x: 5, y: 5 }), undefined);
  assert.equal(labelAt(undefined, { x: 20, y: 30 }), undefined);
});

test("add, update and remove leave the rest of the frame alone", () => {
  const added = addLabel(frame, text);
  assert.equal(added.labels?.length, 1);
  assert.equal(frame.labels, undefined);
  const edited = updateLabel(added, "a", { text: "Screen" });
  assert.equal(edited.labels?.[0].text, "Screen");
  assert.equal(removeLabel(edited, "a").labels, undefined);
});

test("labels do not carry into the next step", () => {
  assert.equal(nextFrame(addLabel(frame, text)).labels, undefined);
});

test("a duplicated step gets its own copy of the labels", () => {
  const [a, b] = duplicateFrameAt([addLabel(frame, text)], 0);
  b.labels![0].pos.x = 99;
  assert.equal(a.labels![0].pos.x, 20);
});

test("a handoff carries the ball to the receiver, like a pass", () => {
  const f: Frame = { ...frame, lines: [{ id: "h", type: "handoff", color: "offense", points: [{ x: 25, y: 60 }, { x: 40, y: 56 }] }] };
  const next = nextFrame(f);
  assert.equal(next.ballHolder, "O2");
});

test("a shot line moves nobody and passes the ball to nobody", () => {
  const f: Frame = { ...frame, lines: [{ id: "s", type: "shot", color: "offense", points: [{ x: 25, y: 60 }, { x: 25, y: 5.25 }] }] };
  const next = nextFrame(f);
  assert.equal(next.ballHolder, "O1");
  assert.deepEqual(next.offense[0].pos, { x: 25, y: 60 });
});

test("flipping the court flips label positions too", () => {
  const flipped = mirrorFrame(addLabel(frame, text));
  assert.equal(flipped.labels?.[0].pos.x, 30);
  assert.equal(flipped.labels?.[0].pos.y, 30);
});

test("content bounds include a label placed outside the players", () => {
  const far = addLabel(frame, { ...text, pos: { x: 25, y: 10 } });
  assert.ok(computeContentBounds([far]).y < computeContentBounds([frame]).y);
});

test("a label shows from the step before it until its own step is reached", () => {
  const from = addLabel(frame, text);
  const to = { ...frame };
  assert.equal(interpolateFrame(from, to, 0.5).frame.labels?.length, 1);
  assert.equal(interpolateFrame(from, to, 1).frame.labels?.length, 1);
});
