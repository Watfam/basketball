import { distance, type Point } from "./geometry";
import { BALL_LINE_TYPES, DEFENSE_MOVE_LINE_TYPES, OFFENSE_MOVE_LINE_TYPES } from "./marks";
import { resolveDefense } from "./resolve";
import type { DefenseId, DrawnLine, Frame, OffenseId } from "./types";

/** "Starts within about 3 feet of him." */
export const NEAR = 3;

function linesOfType(lines: DrawnLine[], types: DrawnLine["type"][]): DrawnLine[] {
  return lines.filter((l) => types.includes(l.type));
}

/** The frame's movement lines of the given types that start near `pos`, closest first. */
function movementLinesNear(lines: DrawnLine[], pos: Point, types: DrawnLine["type"][]): DrawnLine[] {
  return linesOfType(lines, types)
    .filter((l) => distance(l.points[0], pos) <= NEAR)
    .sort((a, b) => distance(a.points[0], pos) - distance(b.points[0], pos));
}

/**
 * Candidate anchor positions for matching another line against `pos` this same step: `pos` itself (the
 * common case — thrown from where he started), then, if he also has his own movement line this step,
 * the end of that line too (a dribble handoff: he moves first, then hands it off from where he ends
 * up). Order matters — try the original position first. One shared rule so a new line type or movement
 * pattern gets this for free instead of needing its own one-off fallback.
 */
export function anchorPositions(lines: DrawnLine[], pos: Point, moveTypes: DrawnLine["type"][]): Point[] {
  const line = movementLinesNear(lines, pos, moveTypes)[0];
  return line ? [pos, line.points[line.points.length - 1]] : [pos];
}

/**
 * The drawn line — of the given type(s), from either frame — that explains a move from `fromPos` to
 * `toPos`: one whose two ends each land near one of those points, not just whichever happens to start
 * nearby. Two authoring styles both produce a line that matches this: the live designer's own
 * forward-looking one (a line drawn on the frame you're leaving, found in `fromLines`) and a
 * hand-authored, retroactive one (a line drawn on the frame you're arriving at, annotating how you got
 * there, found in `toLines`) — this doesn't care which frame it came from, only that both ends line up.
 */
export function findMovementLine(fromLines: DrawnLine[], toLines: DrawnLine[], types: DrawnLine["type"][], fromPos: Point, toPos: Point): DrawnLine | undefined {
  const candidates = linesOfType([...fromLines, ...toLines], types).filter(
    (l) => distance(l.points[0], fromPos) <= NEAR && distance(l.points[l.points.length - 1], toPos) <= NEAR
  );
  candidates.sort((a, b) => distance(a.points[0], fromPos) - distance(b.points[0], fromPos));
  return candidates[0];
}

/** How close a line's endpoint must sit to a player's spot to count as "drawn onto him" — tight, so a line that merely passes near him, or deliberately ends a couple feet short, doesn't get dragged along too when he moves. */
const LINE_FOLLOW_EPSILON = 0.3;

/**
 * Re-points any line whose end sat exactly on `fromPos` (a player about to move away from it) to
 * `toPos` instead. A line is never tagged to a player's id — "was it drawn onto him" is answered
 * purely by whether it's currently sitting on his spot — so this works the same for a brand new line
 * someone just drew and for hand-authored library content, with no migration needed either way.
 * Without this, dragging, nudging or swapping a player leaves every line that touched him pointing at
 * the empty space he used to stand in.
 */
export function reattachLines(lines: DrawnLine[], fromPos: Point, toPos: Point): DrawnLine[] {
  return lines.map((l) => {
    const start = l.points[0];
    const end = l.points[l.points.length - 1];
    const startHit = distance(start, fromPos) < LINE_FOLLOW_EPSILON;
    const endHit = distance(end, fromPos) < LINE_FOLLOW_EPSILON;
    if (!startHit && !endHit) return l;
    const points = [...l.points];
    if (startHit) points[0] = toPos;
    if (endHit) points[points.length - 1] = toPos;
    return { ...l, points };
  });
}

/**
 * The same re-pointing as reattachLines, but for a single cached arrival path (`Frame.arrivals[id]`
 * or `Frame.ballArrival`) rather than a visible, drawn `DrawnLine` — nextFrame() sets these when it
 * auto-advances a step, and until now nothing ever touched them again. Move a player on the frame he
 * just arrived at (fixing up exactly where he ends up) and the cached path keeps ending at his old
 * spot — invisible at rest, but playback follows it right up to the old point and only then snaps to
 * his real new one, which is the "jump back, then move" glitch this closes.
 */
export function reattachArrival(path: Point[] | undefined, fromPos: Point, toPos: Point): Point[] | undefined {
  if (!path || path.length === 0) return path;
  const end = path[path.length - 1];
  if (distance(end, fromPos) >= LINE_FOLLOW_EPSILON) return path;
  const next = [...path];
  next[next.length - 1] = toPos;
  return next;
}

/** "Literally the same spot" — much tighter than the line-follow epsilon, since this is only ever meant to catch an exact copy (a step that was just holding him), never a step that happens to leave him nearby for some other reason. */
const HOLD_EPSILON = 0.05;

function framePos(frame: Frame, id: OffenseId | DefenseId): Point | undefined {
  if (id.startsWith("O")) return frame.offense.find((o) => o.id === id)?.pos;
  return resolveDefense(frame).find((d) => d.id === id)?.pos;
}

function withPlayerAt(frame: Frame, id: OffenseId | DefenseId, fromPos: Point, toPos: Point): Frame {
  const lines = reattachLines(frame.lines, fromPos, toPos);
  const arrivals = frame.arrivals?.[id] ? { ...frame.arrivals, [id]: reattachArrival(frame.arrivals[id], fromPos, toPos) } : frame.arrivals;
  const ballArrival = id === frame.ballHolder ? reattachArrival(frame.ballArrival, fromPos, toPos) : frame.ballArrival;
  if (id.startsWith("O")) {
    return { ...frame, offense: frame.offense.map((o) => (o.id === id ? { ...o, pos: toPos } : o)), lines, arrivals, ballArrival };
  }
  return { ...frame, defense: frame.defense.map((d) => (d.id === (id as DefenseId) ? { ...d, coverage: "manual" as const, manualPos: toPos } : d)), lines };
}

/**
 * Moves a player in one step (`frames[index]`) to `toPos`, then keeps every other step honest about
 * it: the step right before gets its lines/arrivals re-pointed the same as `reattachLines` (a line
 * ending here may start from his old spot), and — the point of this function — every step AFTER this
 * one that was simply holding him at the SAME old spot (no independent position of its own) picks up
 * the new spot too, cascading forward until a step is reached where he's already somewhere else. That
 * step (an intentional, different placement) and everything beyond it are left untouched. Without
 * this, fixing an early step's position leaves every later step that was just copying it forward
 * pointing at the empty spot he used to stand in — the same staleness `reattachLines` already fixes
 * for drawn lines, generalized to the stored position itself.
 */
export function movePlayerAcrossFrames(frames: Frame[], index: number, id: OffenseId | DefenseId, toPos: Point): Frame[] {
  const fromPos = framePos(frames[index], id);
  if (!fromPos) {
    return frames.map((fr, i) => {
      if (i !== index) return fr;
      if (id.startsWith("O")) return { ...fr, offense: fr.offense.map((o) => (o.id === id ? { ...o, pos: toPos } : o)) };
      return { ...fr, defense: fr.defense.map((d) => (d.id === (id as DefenseId) ? { ...d, coverage: "manual" as const, manualPos: toPos } : d)) };
    });
  }

  const next = [...frames];
  next[index] = withPlayerAt(frames[index], id, fromPos, toPos);

  if (index - 1 >= 0) {
    const prev = frames[index - 1];
    next[index - 1] = { ...prev, lines: reattachLines(prev.lines, fromPos, toPos) };
  }

  for (let i = index + 1; i < frames.length; i++) {
    const fr = frames[i];
    const pos = framePos(fr, id);
    if (!pos || distance(pos, fromPos) >= HOLD_EPSILON) {
      next[i] = { ...fr, lines: reattachLines(fr.lines, fromPos, toPos) };
      break;
    }
    next[i] = withPlayerAt(fr, id, fromPos, toPos);
  }

  return next;
}

/**
 * movePlayerAcrossFrames, plus: a DEFENDER's later steps travel with him. Scouting diagrams are drawn
 * with the defense sliding a few feet every step (a zone shifting, a press rotating), so there is rarely
 * a later step that exactly repeats his spot for the hold-cascade to pick up. Instead every later step
 * he was NOT just holding moves by the same distance, so fixing where he starts keeps each slide intact
 * and the next step begins from the corrected spot. Offense is left alone: his later steps are where
 * his own cuts and passes end, and shifting those would pull the destination away from the drawn line.
 */
export function movePlayerAndFollow(frames: Frame[], index: number, id: OffenseId | DefenseId, toPos: Point): Frame[] {
  const fromPos = framePos(frames[index], id);
  const moved = movePlayerAcrossFrames(frames, index, id, toPos);
  if (!fromPos || id.startsWith("O")) return moved;
  const dx = toPos.x - fromPos.x;
  const dy = toPos.y - fromPos.y;
  if (dx === 0 && dy === 0) return moved;
  return moved.map((fr, i) => {
    if (i <= index) return fr;
    const before = framePos(frames[i], id);
    const after = framePos(fr, id);
    if (!before || !after || distance(before, after) > 1e-9) return fr;
    const shifted = { x: Math.min(49.5, Math.max(0.5, before.x + dx)), y: Math.min(86, Math.max(-2, before.y + dy)) };
    return withPlayerAt(fr, id, before, shifted);
  });
}

const clampToCourt = (p: Point): Point => ({ x: Math.min(49.5, Math.max(0.5, p.x)), y: Math.min(86, Math.max(-2, p.y)) });

/**
 * Moves an offensive player and carries any hand-placed (Manual) defender guarding him by the same
 * distance, so the gap between them stays what it was. A formula-driven defender needs nothing: his
 * spot is worked out from his man, so he already follows. A defender is never dragged by this.
 */
export function movePlayerWithDefender(frames: Frame[], index: number, id: OffenseId | DefenseId, toPos: Point): Frame[] {
  const fromPos = framePos(frames[index], id);
  let next = movePlayerAcrossFrames(frames, index, id, toPos);
  if (!fromPos || !id.startsWith("O")) return next;
  const dx = toPos.x - fromPos.x;
  const dy = toPos.y - fromPos.y;
  if (dx === 0 && dy === 0) return next;
  for (const d of frames[index].defense) {
    if (d.man !== id || d.coverage !== "manual" || !d.manualPos) continue;
    next = movePlayerAcrossFrames(next, index, d.id, clampToCourt({ x: d.manualPos.x + dx, y: d.manualPos.y + dy }));
  }
  return next;
}

/**
 * Copies the current frame and moves each player to the end of any cut, dribble or screen line (or, for a defender, slide, closeout, trap, help or recover line) that
 * starts within about 3 ft of him — including a formula-driven defender, checked against wherever his
 * coverage currently has him standing, not just a Manual one. A pass or handoff line starting at the ball handler
 * hands the ball to whichever offensive player ends up nearest its end. The new frame starts with no
 * lines and an empty note, ready for the next thing to be drawn.
 */
export function nextFrame(current: Frame): Frame {
  const arrivals: NonNullable<Frame["arrivals"]> = {};

  const offense = current.offense.map((o) => {
    const line = movementLinesNear(current.lines, o.pos, OFFENSE_MOVE_LINE_TYPES)[0];
    if (!line) return { ...o };
    arrivals[o.id] = line.points;
    return { ...o, pos: line.points[line.points.length - 1] };
  });

  const resolved = resolveDefense(current);
  const defense = current.defense.map((d) => {
    const rd = resolved.find((r) => r.id === d.id)!;
    const line = movementLinesNear(current.lines, rd.pos, DEFENSE_MOVE_LINE_TYPES)[0];
    if (!line) {
      const manFrom = current.offense.find((o) => o.id === d.man)?.pos;
      const manTo = offense.find((o) => o.id === d.man)?.pos;
      if (d.coverage !== "manual" || !d.manualPos || !manFrom || !manTo) return { ...d };
      const dx = manTo.x - manFrom.x;
      const dy = manTo.y - manFrom.y;
      if (dx === 0 && dy === 0) return { ...d };
      const manPath = arrivals[d.man];
      if (manPath) arrivals[d.id] = manPath.map((pt) => clampToCourt({ x: pt.x - manFrom.x + d.manualPos!.x, y: pt.y - manFrom.y + d.manualPos!.y }));
      return { ...d, manualPos: clampToCourt({ x: d.manualPos.x + dx, y: d.manualPos.y + dy }) };
    }
    arrivals[d.id] = line.points;
    return { ...d, coverage: "manual" as const, manualPos: line.points[line.points.length - 1] };
  });

  let ballHolder = current.ballHolder;
  let ballArrival: Point[] | undefined;
  const ballPos = current.offense.find((o) => o.id === current.ballHolder)?.pos;
  if (ballPos) {
    const passLine = anchorPositions(current.lines, ballPos, OFFENSE_MOVE_LINE_TYPES)
      .map((anchor) => linesOfType(current.lines, BALL_LINE_TYPES).find((l) => distance(l.points[0], anchor) <= NEAR))
      .find((l): l is DrawnLine => !!l);
    if (passLine) {
      const end = passLine.points[passLine.points.length - 1];
      let nearest: { id: OffenseId; d: number } | null = null;
      for (const o of offense) {
        const d = distance(o.pos, end);
        if (!nearest || d < nearest.d) nearest = { id: o.id, d };
      }
      if (nearest) {
        ballHolder = nearest.id;
        ballArrival = passLine.points;
      }
    }
  }

  const next: Frame = { offense, defense, ballHolder, lines: [], note: "", arrivals: Object.keys(arrivals).length ? arrivals : undefined, ballArrival };
  if (current.items?.length) next.items = current.items.map((i) => ({ ...i, pos: { ...i.pos } }));
  if (current.shades?.length) next.shades = current.shades.map((s) => ({ ...s, pos: { ...s.pos } }));
  return next;
}

/**
 * Inserts a copy of the frame at `index` right after it — same positions, lines and note, for a step
 * that repeats a shape with one small change. The copy has no arrivals of its own: nothing actually
 * moved getting into it (it's identical to the frame right before it), so there's no path to replay.
 */
export function duplicateFrameAt(frames: Frame[], index: number): Frame[] {
  const source = frames[index];
  if (!source) return frames;
  const copy: Frame = { ...source, lines: source.lines.map((l) => ({ ...l, points: [...l.points] })), labels: source.labels?.map((l) => ({ ...l, pos: { ...l.pos } })), items: source.items?.map((i) => ({ ...i, pos: { ...i.pos } })), shades: source.shades?.map((s) => ({ ...s, pos: { ...s.pos } })), ink: source.ink?.map((k) => ({ ...k, points: [...k.points] })), arrivals: undefined, ballArrival: undefined };
  const next = [...frames];
  next.splice(index + 1, 0, copy);
  return next;
}

/**
 * Removes the frame at `index`. Refuses to drop the play's last frame. The frame that now follows
 * the gap loses its own recorded arrival paths — they described arriving from the frame that just
 * disappeared, which no longer matches where its new predecessor actually stands — falling back to a
 * plain straight-line glide instead of a path that would otherwise start from the wrong place.
 */
export function removeFrameAt(frames: Frame[], index: number): Frame[] {
  if (frames.length <= 1 || index < 0 || index >= frames.length) return frames;
  const next = frames.filter((_, i) => i !== index);
  if (index < next.length) {
    next[index] = { ...next[index], arrivals: undefined, ballArrival: undefined };
  }
  return next;
}

/**
 * Moves the frame at `from` so it sits at `to`. The frames whose predecessor changed lose their
 * recorded arrival paths (those described coming from a different frame) and fall back to a plain
 * glide, the same as after a delete. Everything else is untouched.
 */
export function moveFrame(frames: Frame[], from: number, to: number): Frame[] {
  if (from === to || from < 0 || to < 0 || from >= frames.length || to >= frames.length) return frames;
  const before = frames.map((f, i) => ({ f, prev: frames[i - 1] }));
  const order = frames.map((_, i) => i);
  order.splice(to, 0, order.splice(from, 1)[0]);
  return order.map((src, i) => {
    const fr = frames[src];
    const prev = i > 0 ? frames[order[i - 1]] : undefined;
    if (before[src].prev === prev) return fr;
    return { ...fr, arrivals: undefined, ballArrival: undefined };
  });
}
