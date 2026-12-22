/** Writes a plain-English sentence for one step of a play from the lines drawn on it. Deterministic, so the same drawing always reads the same. */
import { distance, type Point } from "./geometry";
import { effectiveStep, isTimed } from "./sequence";
import { resolveDefense } from "./resolve";
import { COURT_LENGTH, DEFENDED_HOOP, type DrawnLine, type Frame } from "./types";

type Named = { name: string; at: Point };

/** Named spots at the top end of the floor, taken facing the hoop (small x is left). */
const END_SPOTS: Named[] = [
  { name: "the top of the key", at: { x: 25, y: 32 } },
  { name: "the left wing", at: { x: 5.5, y: 21 } },
  { name: "the right wing", at: { x: 44.5, y: 21 } },
  { name: "the left corner", at: { x: 3, y: 3.5 } },
  { name: "the right corner", at: { x: 47, y: 3.5 } },
  { name: "the left elbow", at: { x: 19, y: 19 } },
  { name: "the right elbow", at: { x: 31, y: 19 } },
  { name: "the left block", at: { x: 19.5, y: 8 } },
  { name: "the right block", at: { x: 30.5, y: 8 } },
  { name: "the left slot", at: { x: 14, y: 27 } },
  { name: "the right slot", at: { x: 36, y: 27 } },
  { name: "the high post", at: { x: 25, y: 13 } },
];

/** The bottom end is the same floor turned half a turn, so each spot keeps its name when seen facing that hoop. */
const mirror = (n: Named): Named => ({
  name: n.name,
  at: { x: 50 - n.at.x, y: COURT_LENGTH - n.at.y },
});
const SPOT_NAMES: Named[] = [...END_SPOTS, ...END_SPOTS.map(mirror)];

/** Close enough to say "at" a spot, but not so wide that two spots compete. */
const SPOT_REACH_FT = 5;

export function spotName(p: Point): string | null {
  const hoopY = p.y <= COURT_LENGTH / 2 ? DEFENDED_HOOP.y : COURT_LENGTH - DEFENDED_HOOP.y;
  if (distance(p, { x: DEFENDED_HOOP.x, y: hoopY }) <= 3.5) return "the rim";
  let best: Named | null = null;
  let bestD = SPOT_REACH_FT;
  for (const s of SPOT_NAMES) {
    const d = distance(p, s.at);
    if (d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best?.name ?? null;
}

type Body = { id: string; pos: Point };

/** The player standing nearest to a point, looking at this step and the neighbouring ones since a line can be drawn from where he was or to where he ends up. */
function playerNear(p: Point, groups: Body[][], reach = 4): string | null {
  let best: { id: string; d: number } | null = null;
  for (const group of groups) {
    for (const b of group) {
      const d = distance(p, b.pos);
      if (d <= reach && (!best || d < best.d)) best = { id: b.id, d };
    }
  }
  return best?.id ?? null;
}

const offenseOf = (f?: Frame): Body[] => (f ? f.offense.map((o) => ({ id: o.id, pos: o.pos })) : []);
const defenseOf = (f?: Frame): Body[] => (f ? resolveDefense(f).map((d) => ({ id: d.id, pos: d.pos })) : []);

/** Where a move ends, by name, or which way it heads when it lands between named spots. */
function whereTo(start: Point, end: Point): string | null {
  const s = spotName(end);
  if (s) return s;
  const hoopY = end.y <= COURT_LENGTH / 2 ? DEFENDED_HOOP.y : COURT_LENGTH - DEFENDED_HOOP.y;
  const hoop = { x: DEFENDED_HOOP.x, y: hoopY };
  const gain = distance(start, hoop) - distance(end, hoop);
  if (gain > 3) return "toward the basket";
  if (gain < -3) return "out to the perimeter";
  return null;
}

type Clause = { who: string; verb: string; dest?: string | null; text?: string };
const withPreposition = (dest: string) => (/^(toward|out) /.test(dest) ? dest : `to ${dest}`);
const render = (c: Clause) => c.text ?? `${c.who} ${c.verb}${c.dest ? ` ${withPreposition(c.dest)}` : ""}`;

/** One player moving twice in a step reads as one clause: "O1 cuts to the left wing, then the left corner". */
function merge(clauses: Clause[]): string[] {
  const out: Clause[] = [];
  for (const c of clauses) {
    const same = c.text ? undefined : out.find((o) => !o.text && o.who === c.who && o.verb === c.verb);
    if (same) {
      same.dest = same.dest && c.dest && same.dest !== c.dest ? `${same.dest}, then ${c.dest}` : (same.dest ?? c.dest);
    } else out.push({ ...c });
  }
  return out.map(render);
}

function clause(line: DrawnLine, frame: Frame, prev?: Frame, next?: Frame): Clause | null {
  const start = line.points[0];
  const end = line.points[line.points.length - 1];
  const offGroups = [offenseOf(frame), offenseOf(prev), offenseOf(next)];
  const defGroups = [defenseOf(frame), defenseOf(prev), defenseOf(next)];
  const isDefLine = line.color === "defense" || ["slide", "closeout", "trap", "help", "recover"].includes(line.type);
  const actor = playerNear(start, isDefLine ? defGroups : offGroups) ?? playerNear(start, isDefLine ? offGroups : defGroups);
  const who = actor ?? "A player";

  const defender = who.startsWith("X");
  const dest = whereTo(start, end);
  switch (line.type) {
    case "pass": {
      const target = playerNear(end, [offenseOf(next), offenseOf(frame), offenseOf(prev)]);
      return { who, verb: "passes", text: target ? `${who} passes to ${target}` : `${who} passes${dest ? ` ${withPreposition(dest)}` : ""}` };
    }
    case "handoff": {
      const target = playerNear(end, [offenseOf(next), offenseOf(frame), offenseOf(prev)]);
      return { who, verb: "hands off", text: target ? `${who} hands off to ${target}` : `${who} hands off${dest ? ` ${withPreposition(dest)}` : ""}` };
    }
    case "cut":
      return { who, verb: defender ? "moves" : "cuts", dest };
    case "dribble":
      return { who, verb: defender ? "moves" : "dribbles", dest };
    case "screen": {
      const screened = playerNear(end, [defenseOf(frame), defenseOf(prev), defenseOf(next)], 4.5);
      const def = screened ? frame.defense.find((d) => d.id === screened) : undefined;
      if (def) return { who, verb: "screens", text: `${who} screens for ${def.man}` };
      const spot = spotName(end);
      return { who, verb: "screens", text: spot ? `${who} sets a screen at ${spot}` : `${who} sets a screen` };
    }
    case "shot":
      return { who, verb: "shoots", text: `${who} shoots` };
    case "slide":
      return { who, verb: "slides", dest };
    case "closeout":
      return { who, verb: "closes out", dest };
    case "trap":
      return { who, verb: "jumps to trap", text: `${who} jumps to trap` };
    case "help":
      return { who, verb: "helps", dest };
    case "recover":
      return { who, verb: "recovers", dest };
    default:
      return null;
  }
}

const isDefenseClause = (line: DrawnLine) => line.color === "defense" || ["slide", "closeout", "trap", "help", "recover"].includes(line.type);

/** Lowercases the first word after "Then" unless it is a player token like O4. */
const lead = (s: string) => (/^[OX]\d/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
const sentence = (s: string) => (s.endsWith(".") ? s : `${s}.`);
const joinAnd = (parts: string[]) => (parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

/**
 * The sentence for this step. `prev` and `next` are the neighbouring steps and are only used to find
 * out who a line belongs to (a line may be drawn from where a player started or to where he ends up).
 * Returns "" when nothing is drawn.
 */
export function captionFrame(frame: Frame, prev?: Frame, next?: Frame): string {
  const offenseLines = frame.lines.filter((l) => !isDefenseClause(l) && isTimed(l));
  const shots = frame.lines.filter((l) => l.type === "shot");
  const defenseLines = frame.lines.filter(isDefenseClause);

  const stepsAt = (lines: DrawnLine[]) => {
    const keys = [...new Set(lines.map((l) => effectiveStep(frame.lines, l)))].sort((a, b) => a - b);
    return keys.map((k) => lines.filter((l) => effectiveStep(frame.lines, l) === k));
  };

  const out: string[] = [];
  stepsAt(offenseLines).forEach((group, i) => {
    const parts = merge(group.map((l) => clause(l, frame, prev, next)).filter((c): c is Clause => !!c));
    if (parts.length) out.push(i === 0 ? joinAnd(parts) : `Then ${lead(joinAnd(parts))}`);
  });
  for (const s of shots) {
    const c = clause(s, frame, prev, next);
    if (c) out.push(`Then ${lead(render(c))}`);
  }

  const defense = merge(defenseLines.map((l) => clause(l, frame, prev, next)).filter((c): c is Clause => !!c));
  const parts = out.map(sentence);
  if (defense.length) parts.push(sentence(`Meanwhile ${lead(joinAnd(defense))}`));
  return parts.join(" ");
}
