/** Shared rules for the handoff and shot lines and the label / sub-in tags, so the live court, the PDF and the web export all agree. */
import { distance, pointAlongPath, sub, unit, type Point } from "./geometry";
import { COURT_LENGTH, DEFENDED_HOOP, type DrawnLine, type Frame, type FrameLabel, type LineType, type OffenseId } from "./types";

/** Lines that carry the ball to whoever they end on. */
export const BALL_LINE_TYPES: LineType[] = ["pass", "handoff"];
/** Lines an offensive player draws to relocate himself. */
export const OFFENSE_MOVE_LINE_TYPES: LineType[] = ["cut", "dribble", "screen"];
/** The five moves only a defender makes. */
export const DEFENSE_LINE_TYPES: LineType[] = ["slide", "closeout", "trap", "help", "recover"];
/** A defender may also carry a plain cut/dribble/screen line (older diagrams were drawn that way), so every offensive move type stays valid for him too. */
export const DEFENSE_MOVE_LINE_TYPES: LineType[] = [...OFFENSE_MOVE_LINE_TYPES, ...DEFENSE_LINE_TYPES];
/** Lines that relocate the player they start on, offense or defense. */
export const MOVE_LINE_TYPES: LineType[] = DEFENSE_MOVE_LINE_TYPES;

export const isBallLine = (type: LineType) => BALL_LINE_TYPES.includes(type);
export const isDefenseLine = (type: LineType) => DEFENSE_LINE_TYPES.includes(type);

/** What each defender move is called on a button and in a line inspector. */
export const LINE_TYPE_NAME: Record<LineType, string> = {
  cut: "Cut",
  dribble: "Dribble",
  pass: "Pass",
  screen: "Screen",
  handoff: "Handoff",
  shot: "Shot",
  slide: "Slide",
  closeout: "Closeout",
  trap: "Jump / trap",
  help: "Help",
  recover: "Recover",
};

/** Defender lines are all arrows, told apart by weight, dash and a tag — so they still read on a black-and-white printout. */
export function defenseStroke(type: LineType): { dash?: [number, number]; width: number } | null {
  switch (type) {
    case "slide":
      return { width: 0.35 };
    case "closeout":
      return { width: 0.5 };
    case "trap":
      return { width: 0.6 };
    case "help":
      return { dash: [1, 0.9], width: 0.4 };
    case "recover":
      return { dash: [0.25, 0.85], width: 0.5 };
    default:
      return null;
  }
}

const ARROW_TRIM = 2;
const SCREEN_TRIM = 1.7;
const SHOT_TRIM = 1.3;

/** How far a line is cut short of its end so its tip shows beside the token it points at. */
export function lineTrimFor(type: LineType): number {
  return type === "screen" ? SCREEN_TRIM : type === "shot" ? SHOT_TRIM : ARROW_TRIM;
}

export const HOOPS: Point[] = [DEFENDED_HOOP, { x: DEFENDED_HOOP.x, y: COURT_LENGTH - DEFENDED_HOOP.y }];

/** A shot dragged to anywhere near a rim lands exactly on it. */
export function snapToHoop(p: Point, radius = 9): Point {
  let best: Point | null = null;
  let bestD = radius;
  for (const h of HOOPS) {
    const d = distance(p, h);
    if (d <= bestD) {
      best = h;
      bestD = d;
    }
  }
  return best ?? p;
}

const BESIDE_TAGS: Partial<Record<LineType, string>> = { shot: "SHOT", closeout: "C/O", trap: "TRAP", help: "HELP", recover: "REC" };

/** The small tag a handoff ("H"), shot ("SHOT") or defender move wears, and where it sits (beside the line's middle, not on it). */
export function lineTag(line: DrawnLine): { text: string; pos: Point } | null {
  const mid = pointAlongPath(line.points, 0.5);
  if (line.type === "handoff") return { text: "H", pos: mid };
  const text = BESIDE_TAGS[line.type];
  if (!text) return null;
  const a = pointAlongPath(line.points, 0.45);
  const b = pointAlongPath(line.points, 0.55);
  const dir = unit(sub(b, a));
  return { text, pos: { x: mid.x - dir.y * 2.4, y: mid.y + dir.x * 2.4 } };
}

export const LABEL_FONT = 1.9;
const LABEL_H = 3;

export function labelCaption(l: FrameLabel): string {
  if (l.kind === "sub") return `${l.text.trim() || "?"} in for ${l.forId ? l.forId.slice(1) : "?"}`;
  return l.text;
}

/** Rough box around a label, in court feet — good enough to tap, and to size the pill. */
export function labelBox(l: FrameLabel): { w: number; h: number } {
  const chars = labelCaption(l).length + (l.kind === "sub" ? 4 : 0);
  return { w: Math.max(5, chars * LABEL_FONT * 0.56 + 2.4), h: LABEL_H };
}

/** The label under a touch, topmost first. */
export function labelAt(labels: FrameLabel[] | undefined, p: Point, slop = 0.8): FrameLabel | undefined {
  if (!labels) return undefined;
  for (let i = labels.length - 1; i >= 0; i--) {
    const l = labels[i];
    const { w, h } = labelBox(l);
    if (Math.abs(p.x - l.pos.x) <= w / 2 + slop && Math.abs(p.y - l.pos.y) <= h / 2 + slop) return l;
  }
  return undefined;
}

export const SUB_FOR_CHOICES: OffenseId[] = ["O1", "O2", "O3", "O4", "O5"];

export function addLabel(frame: Frame, label: FrameLabel): Frame {
  return { ...frame, labels: [...(frame.labels ?? []), label] };
}

export function updateLabel(frame: Frame, id: string, patch: Partial<Omit<FrameLabel, "id">>): Frame {
  return { ...frame, labels: (frame.labels ?? []).map((l) => (l.id === id ? { ...l, ...patch } : l)) };
}

export function removeLabel(frame: Frame, id: string): Frame {
  const labels = (frame.labels ?? []).filter((l) => l.id !== id);
  return { ...frame, labels: labels.length ? labels : undefined };
}
