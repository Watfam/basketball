import assert from "node:assert/strict";
import test from "node:test";
import { duration, estimateMp4Bytes, fullness, hasRoom, MP4_MAX_BYTES, REEL_CAP_BYTES, reelSeconds, usedBytes } from "./storage";

test("only finished and in-progress MP4s count, unknown sizes count at the maximum", () => {
  const used = usedBytes([
    { mp4Status: "done", bytes: 10_000_000 },
    { mp4Status: "done", bytes: null },
    { mp4Status: "working", bytes: null },
    { mp4Status: "none", bytes: null },
    { mp4Status: "failed", bytes: 5_000_000 },
  ]);
  assert.equal(used, 10_000_000 + 2 * MP4_MAX_BYTES);
});

test("fullness flips to close at 80% and full when one more MP4 would not fit", () => {
  assert.equal(fullness(0), "ok");
  assert.equal(fullness(REEL_CAP_BYTES * 0.8), "close");
  assert.equal(fullness(REEL_CAP_BYTES - MP4_MAX_BYTES), "close");
  assert.equal(fullness(REEL_CAP_BYTES - MP4_MAX_BYTES + 1), "full");
  assert.equal(hasRoom(REEL_CAP_BYTES - MP4_MAX_BYTES), true);
  assert.equal(hasRoom(REEL_CAP_BYTES - MP4_MAX_BYTES + 1), false);
});

test("reel length adds the title card; size estimate stays under the target", () => {
  const clips = [
    { start: 10, end: 20, label: "a" },
    { start: 15, end: 25, label: "b" },
  ];
  assert.equal(reelSeconds(clips), Math.round(2.5 + 15));
  assert.ok(estimateMp4Bytes(10) < estimateMp4Bytes(40));
  assert.ok(estimateMp4Bytes(10_000) <= MP4_MAX_BYTES);
  assert.equal(duration(65), "1:05");
});
