/** Play checks: plain-language problems a coach would want to know about before handing a play out. Pure: frames in, a list out. Nothing here edits the play — a `fix`, where one is included, is just a description of the edit the checks sheet can choose to apply. */
import { distance, type Point } from "./geometry";
import { anchorPositions } from "./frames";
import { BALL_LINE_TYPES, LINE_TYPE_NAME, OFFENSE_MOVE_LINE_TYPES } from "./marks";
import { interpolateFrame } from "./playback";
import { resolveDefense } from "./resolve";
import { COURT_LENGTH, COURT_WIDTH, DEFENDED_HOOP, type Frame, type LineColor } from "./types";

/** Moves a line's start to where it should have begun, and gives it the color that belongs there. */
export type PlayFix = { step: number; lineId: string; point: Point; color: LineColor };

export type PlayIssue = {
  /** Index of the step (frame) the problem is on. */
  step: number;
  /** "warn" is likely a mistake; "note" is worth a glance. */
  severity: "warn" | "note";
  code: "off-court" | "inside-arc" | "overlap" | "run-through" | "screen-miss" | "pass-nowhere" | "pass-no-ball" | "ball-moved";
  message: string;
  /** Present only when the fix is unambiguous enough to apply with one tap. */
  fix?: PlayFix;
};

const THREE_PT_RADIUS = 19.75;
/** A shooter this close inside the arc is almost certainly meant to be on it. */
const ARC_NEAR_MISS = 1.6;
const OVERLAP_FT = 1.2;
const CROSS_FT = 0.6;
const SCREEN_REACH_FT = 6;
const PASS_REACH_FT = 3.5;
/** An inbounder legitimately stands this far outside the lines. */
const OUT_OF_BOUNDS_FT = 4;

const label = (id: string) => id;

/** Signed feet inside (+) or outside (-) the three-point line, for the hoop at the same end of the floor as `p`. */
export function feetInsideArc(p: Point): number {
  const hoopY = p.y <= COURT_LENGTH / 2 ? DEFENDED_HOOP.y : COURT_LENGTH - DEFENDED_HOOP.y;
  const hoop = { x: DEFENDED_HOOP.x, y: hoopY };
  const toward = p.y <= COURT_LENGTH / 2 ? p.y <= hoopY : p.y >= hoopY;
  if (toward) {
    // Behind the hoop's own centerline the line runs straight down the side.
    const side = DEFENDED_HOOP.x - THREE_PT_RADIUS;
    const edge = Math.min(p.x - side, COURT_WIDTH - side - p.x);
    return edge;
  }
  return THREE_PT_RADIUS - distance(p, hoop);
}

function resolved(frame: Frame): Map<string, Point> {
  const m = new Map<string, Point>();
  for (const o of frame.offense) m.set(o.id, o.pos);
  for (const d of resolveDefense(frame)) m.set(d.id, d.pos);
  return m;
}

function nearest(p: Point, pts: Iterable<[string, Point]>): { id: string; d: number } | undefined {
  let best: { id: string; d: number } | undefined;
  for (const [id, q] of pts) {
    const d = distance(p, q);
    if (!best || d < best.d) best = { id, d };
  }
  return best;
}

const ft = (n: number) => `${Math.round(n * 10) / 10} ft`;

export function checkPlay(frames: Frame[]): PlayIssue[] {
  const issues: PlayIssue[] = [];
  const add = (i: PlayIssue) => issues.push(i);

  frames.forEach((frame, step) => {
    const prev = frames[step - 1];
    const next = frames[step + 1];
    const pos = resolved(frame);
    const nextPos = next ? resolved(next) : undefined;
    const prevPos = prev ? resolved(prev) : undefined;
    const samePlace = (id: string) => {
      const a = pos.get(id);
      const b = prevPos?.get(id);
      return !!a && !!b && distance(a, b) < 0.05;
    };

    // Anyone standing off the floor.
    for (const [id, p] of pos) {
      if (samePlace(id) && step > 0) continue;
      if (p.x < -OUT_OF_BOUNDS_FT || p.x > COURT_WIDTH + OUT_OF_BOUNDS_FT || p.y < -OUT_OF_BOUNDS_FT || p.y > COURT_LENGTH + OUT_OF_BOUNDS_FT) {
        add({ step, severity: "warn", code: "off-court", message: `${label(id)} is off the court on step ${step + 1}.` });
      }
    }

    // A shooter parked just inside the arc.
    for (const o of frame.offense) {
      if (samePlace(o.id) && step > 0) continue;
      if (o.id !== frame.ballHolder && !frame.lines.some((l) => l.type === "shot")) continue;
      const inside = feetInsideArc(o.pos);
      const awayFromHoop = distance(o.pos, { x: DEFENDED_HOOP.x, y: o.pos.y <= COURT_LENGTH / 2 ? DEFENDED_HOOP.y : COURT_LENGTH - DEFENDED_HOOP.y }) > 12;
      if (inside > 0.15 && inside <= ARC_NEAR_MISS && awayFromHoop) {
        add({ step, severity: "note", code: "inside-arc", message: `${label(o.id)} stands ${ft(inside)} inside the three-point line on step ${step + 1}. Fine for a mid-range spot, but not a three.` });
      }
    }

    // Two on the same side standing on top of each other.
    const offIds = frame.offense.map((o) => o.id as string);
    const defPos = resolveDefense(frame);
    const pairs: [string, Point, string, Point][] = [];
    for (let a = 0; a < frame.offense.length; a++) for (let b = a + 1; b < frame.offense.length; b++) pairs.push([offIds[a], frame.offense[a].pos, offIds[b], frame.offense[b].pos]);
    for (let a = 0; a < defPos.length; a++) for (let b = a + 1; b < defPos.length; b++) pairs.push([defPos[a].id, defPos[a].pos, defPos[b].id, defPos[b].pos]);
    for (const [ia, pa, ib, pb] of pairs) {
      if (distance(pa, pb) < OVERLAP_FT && !(samePlace(ia) && samePlace(ib) && step > 0)) {
        add({ step, severity: "warn", code: "overlap", message: `${label(ia)} and ${label(ib)} are standing on top of each other on step ${step + 1}.` });
      }
    }

    // Screens that do not reach anybody.
    for (const line of frame.lines) {
      if (line.type !== "screen") continue;
      const end = line.points[line.points.length - 1];
      const defs = defPos.map((d): [string, Point] => [d.id, d.pos]);
      const hit = nearest(end, defs);
      if (hit && hit.d > SCREEN_REACH_FT) {
        add({ step, severity: "warn", code: "screen-miss", message: `The screen on step ${step + 1} ends ${ft(hit.d)} from the nearest defender (${hit.id}). Move it onto the defender it is meant to hit.` });
      }
    }

    // Passes and handoffs. A line may be drawn on the step the ball arrives (so it starts and ends where
    // people stood on the step before) or on the step it leaves, so people are looked up across all three.
    for (const line of frame.lines) {
      if (!BALL_LINE_TYPES.includes(line.type)) continue;
      const name = LINE_TYPE_NAME[line.type].toLowerCase();
      const start = line.points[0];
      const end = line.points[line.points.length - 1];
      const around: [string, Point][] = [frame, prev, next].flatMap((f) => (f ? f.offense.map((o): [string, Point] => [o.id, o.pos]) : []));
      // The holder of each of the three frames, plus — if he also relocates himself this same step (a
      // cut, dribble or screen drawn on THIS frame, the one the pass itself lives on) and throws the
      // pass from his new spot before the step's recorded holder changes — that endpoint too. One
      // shared rule (anchorPositions), not a one-off for this check.
      const candidates = [frame, prev, next].flatMap((f) => {
        const holderPos = f?.offense.find((o) => o.id === f.ballHolder)?.pos;
        return holderPos ? anchorPositions(frame.lines, holderPos, OFFENSE_MOVE_LINE_TYPES) : [];
      });
      if (candidates.every((h) => distance(start, h) > PASS_REACH_FT)) {
        // Whichever candidate it was drawn closest to is almost certainly the one it meant.
        const holderPos = candidates.reduce((best, h) => (distance(start, h) < distance(start, best) ? h : best));
        add({
          step,
          severity: "warn",
          code: "pass-no-ball",
          message: `The ${name} on step ${step + 1} does not start at the player with the ball.`,
          fix: { step, lineId: line.id, point: holderPos, color: "offense" },
        });
      }
      const got = nearest(end, around);
      if (got && got.d > PASS_REACH_FT) {
        add({ step, severity: "warn", code: "pass-nowhere", message: `The ${name} on step ${step + 1} ends ${ft(got.d)} from the nearest teammate, in open floor.` });
      } else if (got && got.id !== frame.ballHolder && got.id !== next?.ballHolder) {
        add({ step, severity: "warn", code: "pass-nowhere", message: `The ${name} on step ${step + 1} goes to ${got.id}, but the ball ends up with ${frame.ballHolder}.` });
      }
    }

    // The ball changed hands with nothing drawn to carry it.
    if (next && next.ballHolder !== frame.ballHolder) {
      const carried = frame.lines.some((l) => BALL_LINE_TYPES.includes(l.type)) || next.lines.some((l) => BALL_LINE_TYPES.includes(l.type)) || !!next.ballArrival;
      if (!carried) {
        add({ step, severity: "note", code: "ball-moved", message: `The ball goes from ${frame.ballHolder} to ${next.ballHolder} between steps ${step + 1} and ${step + 2} with no pass drawn.` });
      }
    }

    // Moves that run players through each other.
    if (next) {
      const seen = new Set<string>();
      for (let k = 1; k <= 9; k++) {
        const mid = interpolateFrame(frame, next, k / 10);
        const midDef = resolveDefense(mid.frame);
        const sets: [string, Point][][] = [
          mid.frame.offense.map((o): [string, Point] => [o.id, o.pos]),
          midDef.map((d): [string, Point] => [d.id, d.pos]),
        ];
        for (const set of sets) {
          for (let a = 0; a < set.length; a++) {
            for (let b = a + 1; b < set.length; b++) {
              const [ia, pa] = set[a];
              const [ib, pb] = set[b];
              if (distance(pa, pb) >= CROSS_FT) continue;
              const key = [ia, ib].sort().join("-");
              if (seen.has(key)) continue;
              // Already touching at the start or the end of this move is the overlap check's job.
              const a0 = pos.get(ia)!;
              const b0 = pos.get(ib)!;
              const a1 = nextPos!.get(ia);
              const b1 = nextPos!.get(ib);
              if (distance(a0, b0) < CROSS_FT || (a1 && b1 && distance(a1, b1) < CROSS_FT)) continue;
              seen.add(key);
              add({ step, severity: "note", code: "run-through", message: `${label(ia)} and ${label(ib)} run straight through each other going from step ${step + 1} to ${step + 2}.` });
            }
          }
        }
      }
    }
  });

  const deduped = issues.filter((x, i) => issues.findIndex((y) => y.message === x.message) === i);
  return deduped.sort((a, b) => a.step - b.step || (a.severity === b.severity ? 0 : a.severity === "warn" ? -1 : 1));
}
