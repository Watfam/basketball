/**
 * Say it to draw: a coach types (or dictates) the play the way they would call it out, and this turns
 * it into steps on the court. "5 out. 1 passes to 2, 3 cuts to the basket. 5 screens for 4, 4 pops to
 * the wing." It understands a small, plain vocabulary and says what it could not read instead of guessing.
 *
 * One sentence is one step. Things joined by "and" or a comma in a sentence happen together. Spots are
 * read from the offense's point of view, facing the hoop, so "right wing" is the right-hand side of the screen.
 */
import { FORMATIONS, formationFrame } from "./formations";
import { distance, type Point } from "./geometry";
import { nextFrame } from "./frames";
import { DEFENDED_HOOP, type DrawnLine, type Frame, type LineType, type OffenseId } from "./types";

export type SayResult = {
  frames: Frame[];
  /** Pieces of what was said that could not be drawn, in the coach's own words. */
  missed: string[];
};

type Action =
  | { kind: "move"; who: OffenseId; type: "cut" | "dribble" | "screen"; to: Point }
  | { kind: "ball"; who: OffenseId; type: "pass" | "handoff"; target: OffenseId }
  | { kind: "shot"; who: OffenseId };

const WORD_DIGITS: Record<string, string> = { one: "1", two: "2", three: "3", four: "4", five: "5" };
const SUBJECT = "(?:o?[1-5]|point guard|point|center|ball ?handler|the ball)";
const PLAYER = "o?[1-5]";

const BASKET: Point = { x: DEFENDED_HOOP.x, y: 9 };
const HIGH_POST: Point = { x: 25, y: 19 };
const TOP: Point = { x: 25, y: 32 };
/** Each of these has a left and a right: [left, right]. */
const SIDED: [RegExp, [Point, Point]][] = [
  [/\bcorner\b/, [{ x: 3, y: 3.5 }, { x: 47, y: 3.5 }]],
  [/\bwing\b/, [{ x: 5.5, y: 21 }, { x: 44.5, y: 21 }]],
  [/\belbow\b/, [{ x: 19, y: 19 }, { x: 31, y: 19 }]],
  [/\bblock\b/, [{ x: 19.5, y: 8 }, { x: 30.5, y: 8 }]],
  [/\bslot\b/, [{ x: 14, y: 27 }, { x: 36, y: 27 }]],
  [/\blow post\b|\bmid post\b|\bpost\b/, [{ x: 19.5, y: 8 }, { x: 30.5, y: 8 }]],
];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']s\b/g, "s")
    .replace(/\b(one|two|three|four|five)\b/g, (w) => WORD_DIGITS[w])
    .replace(/\bo([1-5])\b/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function whoIs(word: string, frame: Frame): OffenseId | null {
  const w = word.trim();
  if (/^o?[1-5]$/.test(w)) return `O${w.replace("o", "")}` as OffenseId;
  if (w === "point" || w === "point guard") return "O1";
  if (w === "center") return "O5";
  if (/ball ?handler|the ball/.test(w)) return frame.ballHolder;
  return null;
}

function posOf(frame: Frame, id: OffenseId): Point {
  return frame.offense.find((o) => o.id === id)!.pos;
}

/** A place on the floor from words like "the left wing", "the basket", "2's spot". Null when it can't tell. */
function placeFrom(words: string, me: Point, frame: Frame): Point | null {
  const t = words.replace(/\b(the|a|an|to|toward|towards|at|into|in)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  const spot = t.match(/^(o?[1-5])s? (?:spot|place|position|area)\b/) ?? t.match(/\b(?:spot|place) of (o?[1-5])\b/);
  if (spot) {
    const id = whoIs(spot[1], frame);
    return id ? posOf(frame, id) : null;
  }
  if (/\b(basket|rim|hoop|lane|paint)\b/.test(t)) return BASKET;
  if (/\b(high post|free ?throw line|foul line)\b/.test(t)) return HIGH_POST;
  if (/\btop of the key\b|\btop\b|^key$|\bpoint\b/.test(t)) return TOP;
  const ballSide = posOf(frame, frame.ballHolder).x;
  const side: 0 | 1 = /\bleft\b/.test(t) ? 0 : /\bright\b/.test(t) ? 1 : /\bstrong\b|\bball side\b/.test(t) ? (ballSide < 25 ? 0 : 1) : /\bweak\b/.test(t) ? (ballSide < 25 ? 1 : 0) : me.x < 25 ? 0 : 1;
  for (const [re, pair] of SIDED) if (re.test(t)) return pair[side];
  return null;
}

/** Reads one clause. `subject` is who the last clause was about, for "1 passes to 2 and cuts to the basket". */
function readClause(clause: string, frame: Frame, subject: OffenseId | null): { action: Action | null; who: OffenseId | null } {
  const m = clause.match(new RegExp(`^(${SUBJECT})\\b\\s*(.*)$`));
  const who = m ? whoIs(m[1], frame) : subject;
  const rest = (m ? m[2] : clause).trim();
  if (!who || !rest) return { action: null, who };

  const me = posOf(frame, who);
  const targetOf = (s: string): OffenseId | null => {
    const t = s.match(new RegExp(`\\b(${PLAYER}|point guard|center)\\b`));
    return t ? whoIs(t[1], frame) : null;
  };

  if (/^(?:hands? (?:it )?off|hand ?offs?|dribble hand ?offs?|gives?)\b/.test(rest)) {
    const target = targetOf(rest);
    return { action: target && target !== who ? { kind: "ball", who, type: "handoff", target } : null, who };
  }
  if (/^(?:passes|pass|hits|swings|skips|kicks|throws|feeds|dumps|lobs|finds)\b/.test(rest)) {
    const target = targetOf(rest);
    return { action: target && target !== who ? { kind: "ball", who, type: "pass", target } : null, who };
  }
  if (/^(?:shoots?|takes? the shot|shot|finishes|scores|lays? it up|takes? a shot)\b/.test(rest)) return { action: { kind: "shot", who }, who };
  if (/^(?:sets? (?:a |an )?(?:screen|pick)|screens?|picks?|ball screens?|down screens?|back screens?|flare screens?)\b/.test(rest)) {
    const target = targetOf(rest.replace(/^[a-z ]*?\b(?:for|on)\b/, ""));
    if (!target || target === who) return { action: null, who };
    const at = posOf(frame, target);
    const d = distance(me, at) || 1;
    const stand = { x: at.x + ((me.x - at.x) / d) * 2, y: at.y + ((me.y - at.y) / d) * 2 };
    return { action: { kind: "move", who, type: "screen", to: stand }, who };
  }
  if (/^(?:dribbles?|drives?|attacks?|penetrates?)\b/.test(rest)) {
    const words = rest.replace(/^[a-z]+\s*/, "");
    const to = placeFrom(words, me, frame) ?? (/^$|^(?:hard|baseline|middle)?$/.test(words) ? BASKET : null);
    return { action: to ? { kind: "move", who, type: "dribble", to } : null, who };
  }
  const cut = rest.match(/^(?:back ?door cuts?|cuts?|goes|slashes|darts|flashes|runs|moves|slides|lifts|fills|pops|replaces|rotates|relocates|sprints|curls?|fades?|spots up|posts up|seals|steps|drifts|rolls|dives)\b\s*(.*)$/);
  if (cut) {
    const words = cut[1];
    const verbOnly = /^(?:posts up|spots up|rolls|dives|seals)/.test(rest);
    const to = placeFrom(words, me, frame) ?? (verbOnly ? (/rolls|dives/.test(rest) ? BASKET : me) : null);
    if (to && distance(to, me) > 0.5) return { action: { kind: "move", who, type: "cut", to }, who };
    return { action: null, who };
  }
  const shorthand = rest.match(/^to (.*)$/);
  if (shorthand) {
    const target = new RegExp(`^(?:${PLAYER})$`).test(shorthand[1].trim()) ? targetOf(shorthand[1]) : null;
    if (target && target !== who) return { action: { kind: "ball", who, type: "pass", target }, who };
    const to = placeFrom(shorthand[1], me, frame);
    return { action: to ? { kind: "move", who, type: "cut", to } : null, who };
  }
  return { action: null, who };
}

function sentenceCase(s: string): string {
  const t = s.trim().replace(/[.!,;]+$/, "");
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

export function sayItToDraw(text: string, base: Frame): SayResult {
  const missed: string[] = [];
  let current: Frame = { ...base, lines: [], note: "", labels: undefined, ink: undefined };
  const frames: Frame[] = [];
  let lineSeq = 0;
  const lineId = () => `say${++lineSeq}`;

  // What is going on in the step being built.
  let moves: Extract<Action, { kind: "move" }>[] = [];
  let ball: Extract<Action, { kind: "ball" }> | null = null;
  let shots: OffenseId[] = [];
  let heard: string[] = [];

  const dest = (id: OffenseId): Point => moves.find((m) => m.who === id)?.to ?? posOf(current, id);

  function lineFor(type: LineType, points: Point[]): DrawnLine {
    return { id: lineId(), type, color: "offense", points };
  }

  /** Writes the step being built onto the court and moves on to the next one. */
  function finish(final: boolean) {
    const lines: DrawnLine[] = [];
    for (const m of moves) lines.push(lineFor(m.type, [posOf(current, m.who), m.to]));
    if (ball) lines.push(lineFor(ball.type, [posOf(current, ball.who), dest(ball.target)]));
    for (const who of shots) lines.push(lineFor("shot", [posOf(current, who), BASKET]));
    const step: Frame = { ...current, lines, note: heard.length ? sentenceCase(heard.join(", ")) : current.note };
    frames.push(step);
    const moved = moves.length > 0 || ball !== null;
    if (!final || moved) current = nextFrame(step);
    moves = [];
    ball = null;
    shots = [];
    heard = [];
  }

  const hasStep = () => moves.length > 0 || ball !== null || shots.length > 0;

  const sentences = text
    .split(/[.;!\n]+|\bthen\b|\bafter that\b/i)
    .map((s) => s.trim())
    .filter(Boolean);

  let started = false;
  for (const raw of sentences) {
    const sentence = normalize(raw);
    if (!sentence) continue;

    const flat = squash(sentence);
    const formation = [...FORMATIONS]
      .filter((f) => f.category === "offense")
      .sort((a, b) => squash(b.name).length - squash(a.name).length)
      .find((f) => flat.includes(squash(f.name)));
    if (formation && !started) {
      current = formationFrame(formation, current);
      current = { ...current, note: "" };
      if (!/\b(?:passes|cuts|screens|shoots|dribbles|hits)\b/.test(sentence)) {
        started = true;
        continue;
      }
    }
    started = true;

    const clauses = sentence
      .split(/,|\band\b|\bwhile\b|\bas\b|\bwhen\b/)
      .map((c) => c.replace(/\b(?:then|also|will|he|him|his|the ball to|ball to)\b/g, " ").replace(/\s+/g, " ").trim())
      .filter(Boolean);

    let subject: OffenseId | null = null;
    for (const clause of clauses) {
      const { action, who } = readClause(clause, current, subject);
      subject = who ?? subject;
      if (!action) {
        missed.push(clause);
        continue;
      }
      const needsBall = action.kind === "ball" || action.kind === "shot";
      // A second pass, or a shot after a pass or a move by the shooter, belongs to the step after.
      if ((action.kind === "ball" && ball) || (needsBall && action.who !== current.ballHolder && ball) || (action.kind === "shot" && moves.some((m) => m.who === action.who))) {
        finish(false);
      }
      if (needsBall && action.who !== current.ballHolder) {
        missed.push(`${clause} (${action.who.replace("O", "")} doesn't have the ball)`);
        continue;
      }
      if (action.kind === "move") {
        if (moves.some((m) => m.who === action.who)) finish(false);
        moves.push(action);
      } else if (action.kind === "ball") ball = action;
      else shots.push(action.who);
      heard.push(clause);
    }
    if (hasStep()) finish(false);
  }
  if (frames.length && moves.length === 0 && !ball && shots.length === 0) {
    // Land on the final picture only when something actually moved in the last step.
    const last = frames[frames.length - 1];
    const lastMoved = last.lines.some((l) => l.type !== "shot");
    if (lastMoved) frames.push({ ...current, note: "" });
  }
  if (!frames.length) frames.push({ ...current });
  return { frames, missed };
}
