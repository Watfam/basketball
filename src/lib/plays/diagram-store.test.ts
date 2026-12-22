import test from "node:test";
import assert from "node:assert/strict";
import { blankDrillFrames, clean, parseTags, saveDiagram, type DiagramInput } from "./diagram-store";

const base = (over: Partial<DiagramInput> = {}): DiagramInput => ({ kind: "drill", name: " Shell ", about: "", keys: [" a ", ""], tags: ["x"], minutes: 10, court: "half", frames: blankDrillFrames(), ...over });

test("tags are trimmed, de-duplicated and stripped of hashes", () => {
  assert.deepEqual(parseTags("Warm-up, #3 on 3,  warm-up ,,"), ["Warm-up", "3 on 3"]);
});

test("a drill needs a name and a step, and minutes stay sensible", () => {
  assert.equal(clean(base({ name: "  " })).ok, false);
  assert.equal(clean(base({ frames: [] })).ok, false);
  assert.equal(clean(base({ minutes: 0 })).ok, false);
  assert.equal(clean(base({ minutes: 500 })).ok, false);
  const ok = clean(base());
  assert.ok(ok.ok && ok.value.name === "Shell" && ok.value.keys.length === 1);
});

test("a fresh drill is five players and no defenders", () => {
  const f = blankDrillFrames();
  assert.equal(f.length, 1);
  assert.equal(f[0].offense.length, 5);
  assert.equal(f[0].defense.length, 0);
});

test("a missing table reads as the migration message, and a new row reports its id", async () => {
  const failing = { from: () => ({ insert: () => ({ select: () => ({ single: async () => ({ data: null, error: { message: 'relation "hoops.team_diagrams" does not exist' } }) }) }) }) };
  const r = await saveDiagram(failing, "t", null, base(), "u");
  assert.match(r.error ?? "", /migration 0042/);
  const working = { from: () => ({ insert: () => ({ select: () => ({ single: async () => ({ data: { id: "abc" }, error: null }) }) }) }) };
  assert.deepEqual(await saveDiagram(working, "t", null, base(), "u"), { error: null, id: "abc" });
});
