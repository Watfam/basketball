"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { usePlayerLabels } from "@/components/plays/player-labels";
import type { Region } from "@/lib/plays/bounds";
import { distance, length, pointAlongPath, simplifyPath, smoothPath, sub, trimEnd, unit, zigzagAlongPath, type Point } from "@/lib/plays/geometry";
import { resolveDefense } from "@/lib/plays/resolve";
import { LABEL_FONT, defenseStroke, isBallLine, isDefenseLine, labelAt, labelBox, labelCaption, lineTag, lineTrimFor, snapToHoop } from "@/lib/plays/marks";
import { snapToSpot } from "@/lib/plays/spots";
import { addInk, addItem, addShade, inkAt, itemAt, moveItem, removeInk, removeItem, removeShade, shadeAt, shadeFromDrag } from "@/lib/plays/board";
import { COURT_LENGTH, COURT_WIDTH, DEFENDED_HOOP, type CourtItem, type CourtItemKind, type DefenseId, type DrawnLine, type Frame, type FrameLabel, type LineColor, type LineType, type OffenseId, type Shade } from "@/lib/plays/types";

export type BoardTool = "cone" | "chair" | "coach" | "rack" | "marker" | "shadeRect" | "shadeCircle";
export type Tool = "move" | LineType | "label" | "sub" | "erase" | BoardTool;

const ITEM_TOOLS: Partial<Record<Tool, CourtItemKind>> = { cone: "cone", chair: "chair", coach: "coach", rack: "ball" };
export const isBoardTool = (t: Tool) => t in ITEM_TOOLS || t === "marker" || t === "shadeRect" || t === "shadeCircle";

/** Pressing one of these on a player drags him along; the rest (ball and shot lines) leave him standing. */
const DRAG_PLAYER_TOOLS: Tool[] = ["cut", "dribble", "screen", "slide", "closeout", "trap", "help", "recover"];

export const LINE_COLOR_HEX = { offense: "#dc2626", defense: "#1e3a8a", black: "#111827" } as const;
const OFFENSE_FILL = "#dc2626";
const DEFENSE_FILL = "#17306b";
const DEFENSE_NUMBER = "#F2B705";
const BALL_FILL = "#f97316";

/** Breathing room around the painted court — an inbounder stands a little behind the baseline, out of bounds. */
const MARGIN = 4;
const PLAYER_R = 1.7;
const HIT_R = 3.4;
/** How close a line's start point must be to a player for the line to inherit his color and snap onto him — much tighter than HIT_R (which is for forgiving grabs in Move). A wide net here is exactly what caused a line meant for an offensive player to ink in as the defender standing tight on him instead; this makes "which player did I actually touch" unambiguous rather than "which player happens to be nearest." */
const DRAW_START_HIT_R = PLAYER_R + 0.5;
/** How close a touch must land to a selected line's own endpoint handle to grab it. */
const HANDLE_HIT_R = PLAYER_R + 0.6;
const BALL_R = 1.1;
/** How far a token lifts above the fingertip while dragging, in court feet — fixed rather than derived from the live px-per-foot scale, so it's readable from render without touching a ref. */
const LIFT_FEET = 3.4;
const TAP_SLOP = 0.6; // feet of finger movement that still counts as a tap, not a drag
/** How far (in feet) a point can sit off the simplified path and still get dropped — small enough to keep a real bend, large enough that ordinary finger/mouse jitter in an intended-straight drag never survives. */
const SIMPLIFY_EPSILON = 1.2;
/** Two taps on the same bend point inside this long remove it. */
const DOUBLE_TAP_MS = 380;
/** A segment shorter than this gets no add-a-bend handle: it would sit on top of its own end handles. */
const MIN_BEND_SEGMENT = 5;

function clientToCourt(svg: SVGSVGElement, clientX: number, clientY: number): Point {
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: COURT_WIDTH / 2, y: COURT_LENGTH / 2 };
  const p = pt.matrixTransform(ctm.inverse());
  return { x: p.x, y: p.y };
}

function pxPerFoot(svg: SVGSVGElement): number {
  return svg.getScreenCTM()?.a || 8;
}

/** A pointer that ended (or was never real, e.g. a test harness) just before capture is requested throws — losing capture only means a drag won't survive the finger leaving the court bounds. */
function tryCapture(svg: SVGSVGElement, pointerId: number, release: boolean) {
  try {
    if (release) svg.releasePointerCapture(pointerId);
    else svg.setPointerCapture(pointerId);
  } catch {
    // Not fatal — see above.
  }
}

// NFHS (high school) court markings, verified against the current rule book: 12 ft lane, 19 ft lane
// length (baseline to free-throw line), 6 ft free-throw/center circle radius, a true-circle 19'9"
// three-point arc (see threePt() below for why the corner isn't a separately-chosen inset).
const LANE_HALF = 6;
const LANE_LEN = 19;
const FT_RADIUS = 6;
const THREE_PT_R = 19.75;

/** Math.cos/sin are not guaranteed bit-identical between Node (SSR) and the browser (CSR) — rounding before it reaches a path string keeps the two renders byte-for-byte equal, avoiding a hydration mismatch. */
const r3 = (n: number) => Math.round(n * 1000) / 1000;

function CourtMarkings() {
  const topHoop = DEFENDED_HOOP;
  const botHoop: Point = { x: 25, y: COURT_LENGTH - topHoop.y };
  const baselineY = (flip: 1 | -1) => (flip === 1 ? 0 : COURT_LENGTH);

  const key = (flip: 1 | -1) => {
    const b = baselineY(flip);
    return `M ${25 - LANE_HALF} ${b} V ${b + flip * LANE_LEN} H ${25 + LANE_HALF} V ${b}`;
  };

  // The 3pt line is a true circle of radius R centred on the hoop — not a corner inset chosen
  // separately from the radius. Its leftmost/rightmost points (where the straight corner run takes
  // over) sit exactly R ft out from the centerline, which is always level with the hoop itself (the
  // same y, since those are the circle's horizontal extremes) — e.g. at R = 19'9" that is 25 - 19.75 =
  // 5.25 ft (63 in) off the sideline, exactly matching a real court diagram's own corner measurement,
  // not a fixed "3 ft inset" guess. The straight run is just that point's own x, from the baseline up
  // to the hoop's y — tangent to the circle there, so the curve meets it with no kink.
  //
  // The curved part is sampled directly from the circle's own parametric equation (angle(t) =
  // pi*(1 - flip*t) goes from the left corner at 180 deg, through the belly at 90*flip deg, to the
  // right corner at 0 deg — verified numerically before writing this) rather than approximated with a
  // 3-point spline: a Catmull-Rom curve through just the two corners and the belly cuts drastically
  // inside the real circle everywhere between those three points (measured over 5 ft short of true at
  // the deepest part of an earlier version of this arc) — nowhere close to round.
  const threePt = (hoop: Point, flip: 1 | -1) => {
    const b = baselineY(flip);
    const x1 = hoop.x - THREE_PT_R, x2 = hoop.x + THREE_PT_R;
    const N = 32;
    let d = `M ${x1} ${b} L ${x1} ${hoop.y}`;
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      const a = Math.PI * (1 - flip * t);
      d += ` L ${r3(hoop.x + THREE_PT_R * Math.cos(a))} ${r3(hoop.y + THREE_PT_R * Math.sin(a))}`;
    }
    return `${d} L ${x2} ${b}`;
  };

  const hoopGlyph = (hoop: Point, flip: 1 | -1) => (
    <g>
      <line x1={22} y1={hoop.y - flip * 1.25} x2={28} y2={hoop.y - flip * 1.25} stroke="#f4f1ea" strokeWidth={0.35} />
      <circle cx={hoop.x} cy={hoop.y} r={0.95} fill="none" stroke="#e8580c" strokeWidth={0.35} />
    </g>
  );

  return (
    <g>
      <rect x={0} y={0} width={COURT_WIDTH} height={COURT_LENGTH} fill="#8a5a34" />
      <g stroke="#f4f1ea" strokeWidth={0.25} fill="none" opacity={0.85}>
        <rect x={0} y={0} width={COURT_WIDTH} height={COURT_LENGTH} />
        <line x1={0} y1={COURT_LENGTH / 2} x2={COURT_WIDTH} y2={COURT_LENGTH / 2} />
        <circle cx={25} cy={COURT_LENGTH / 2} r={6} />
        <path d={key(1)} />
        <path d={key(-1)} />
        <circle cx={25} cy={0 + LANE_LEN} r={FT_RADIUS} />
        <circle cx={25} cy={COURT_LENGTH - LANE_LEN} r={FT_RADIUS} />
        <path d={threePt(topHoop, 1)} />
        <path d={threePt(botHoop, -1)} />
        {hoopGlyph(topHoop, 1)}
        {hoopGlyph(botHoop, -1)}
      </g>
    </g>
  );
}

function GhostToken({ pos, label, color }: { pos: Point; label: string; color: string }) {
  return (
    <g>
      <circle cx={pos.x} cy={pos.y} r={PLAYER_R} fill={color} fillOpacity={0.35} stroke={color} strokeWidth={0.25} strokeDasharray="0.7 0.5" />
      <text x={pos.x} y={pos.y} textAnchor="middle" dominantBaseline="central" fontSize={PLAYER_R * 1.05} fontWeight={800} fill={color}>
        {label}
      </text>
    </g>
  );
}

function ArrowDefs() {
  return (
    <defs>
      {(["offense", "defense", "black"] as const).map((c) => (
        <marker key={c} id={`arrow-${c}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill={LINE_COLOR_HEX[c]} />
        </marker>
      ))}
    </defs>
  );
}

// A line's own endpoint sits exactly on the player token it points at, but that token paints over
// the line layer — an arrowhead placed right at the destination is really there, just invisible
// under an opaque circle. Trimming the path back first is what makes the arrow (or the screen's
// T-bar) actually show up next to the token instead of vanishing underneath it.
function LinePath({ line, selected, step, picked }: { line: DrawnLine; selected?: boolean; step?: number; picked?: boolean }) {
  const color = LINE_COLOR_HEX[line.color];
  const trimmed = trimEnd(line.points, lineTrimFor(line.type));
  const tag = lineTag(line);
  const start = trimmed[0];
  const end = trimmed[trimmed.length - 1];

  const halo = selected || picked ? (
    <path d={line.type === "dribble" ? zigzagAlongPath(trimmed) : smoothPath(trimmed)} fill="none" stroke="#f2560a" strokeWidth={1.1} strokeLinecap="round" opacity={picked && !selected ? 0.55 : 0.35} />
  ) : null;
  const badge = step !== undefined && trimmed.length > 1 ? <StepBadge step={step} pos={pointAlongPath(trimmed, 0.3)} color={color} /> : null;

  if (line.type === "dribble") {
    return (
      <g>
        {halo}
        <path d={zigzagAlongPath(trimmed)} fill="none" stroke={color} strokeWidth={0.35} strokeLinejoin="round" strokeLinecap="round" markerEnd={`url(#arrow-${line.color})`} />
        {badge}
      </g>
    );
  }

  const d = smoothPath(trimmed);
  const def = defenseStroke(line.type);
  const dash = def?.dash ? `${def.dash[0]} ${def.dash[1]}` : line.type === "pass" ? "1.4 1.1" : line.type === "shot" ? "0.05 0.95" : undefined;
  const marker = def || line.type === "pass" || line.type === "cut" || line.type === "handoff" || line.type === "shot" ? `url(#arrow-${line.color})` : undefined;
  const width = def ? def.width : line.type === "shot" ? 0.6 : line.type === "handoff" ? 0.5 : 0.35;

  let screenCap: React.ReactNode = null;
  if (line.type === "screen") {
    const dir = unit(sub(end, trimmed[trimmed.length - 2] ?? start));
    const normal = { x: -dir.y, y: dir.x };
    const capLen = 1.6;
    const a = { x: end.x + normal.x * capLen, y: end.y + normal.y * capLen };
    const b = { x: end.x - normal.x * capLen, y: end.y - normal.y * capLen };
    screenCap = <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={0.4} strokeLinecap="round" />;
  }

  return (
    <g>
      {halo}
      <path d={d} fill="none" stroke={color} strokeWidth={width} strokeDasharray={dash} strokeLinecap="round" markerEnd={marker} />
      {screenCap}
      {tag && <LineTag text={tag.text} pos={tag.pos} color={color} />}
      {badge}
    </g>
  );
}

/** Which step a line plays on, so a coach can read the order straight off the court. */
function StepBadge({ step, pos, color }: { step: number; pos: Point; color: string }) {
  const text = Number.isInteger(step) ? String(step) : String(Math.floor(step) + 1);
  return (
    <g pointerEvents="none">
      <circle cx={pos.x} cy={pos.y} r={1.05} fill="#fff" stroke={color} strokeWidth={0.3} />
      <text x={pos.x} y={pos.y} textAnchor="middle" dominantBaseline="central" fontSize={1.35} fontWeight={900} fill={color}>
        {text}
      </text>
    </g>
  );
}

/** The "H" or "SHOT" a handoff or shot line wears. */
function LineTag({ text, pos, color }: { text: string; pos: Point; color: string }) {
  if (text === "H") {
    return (
      <g>
        <circle cx={pos.x} cy={pos.y} r={1.25} fill="#fff" stroke={color} strokeWidth={0.35} />
        <text x={pos.x} y={pos.y} textAnchor="middle" dominantBaseline="central" fontSize={1.6} fontWeight={900} fill={color}>
          H
        </text>
      </g>
    );
  }
  return (
    <text x={pos.x} y={pos.y} textAnchor="middle" dominantBaseline="central" fontSize={1.45} fontWeight={900} fill="#fff" stroke="#3b2412" strokeWidth={0.35} paintOrder="stroke" letterSpacing={0.1}>
      {text}
    </text>
  );
}

/** Equipment on the floor, drawn to read at a glance from above: an orange cone, a grey chair, a coach in white, a rack of balls. */
function ItemGlyph({ item, active }: { item: CourtItem; active?: boolean }) {
  const { x, y } = item.pos;
  const ring = active ? <circle cx={x} cy={y} r={2.2} fill="none" stroke="#fff" strokeWidth={0.35} /> : null;
  if (item.kind === "cone") {
    return (
      <g>
        {ring}
        <polygon points={`${x},${y - 1.35} ${x + 1.2},${y + 0.95} ${x - 1.2},${y + 0.95}`} fill="#f97316" stroke="#7c2d12" strokeWidth={0.2} strokeLinejoin="round" />
        <line x1={x - 0.55} y1={y + 0.15} x2={x + 0.55} y2={y + 0.15} stroke="#fff" strokeWidth={0.28} />
      </g>
    );
  }
  if (item.kind === "chair") {
    return (
      <g>
        {ring}
        <rect x={x - 1.1} y={y - 1} width={2.2} height={2} rx={0.3} fill="#9ca3af" stroke="#374151" strokeWidth={0.2} />
        <line x1={x - 1.1} y1={y - 1} x2={x + 1.1} y2={y - 1} stroke="#374151" strokeWidth={0.55} strokeLinecap="round" />
      </g>
    );
  }
  if (item.kind === "coach") {
    return (
      <g>
        {ring}
        <circle cx={x} cy={y} r={PLAYER_R} fill="#f9fafb" stroke="#111827" strokeWidth={0.3} />
        <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={PLAYER_R * 1.05} fontWeight={900} fill="#111827">
          C
        </text>
      </g>
    );
  }
  return (
    <g>
      {ring}
      <rect x={x - 1.7} y={y - 0.85} width={3.4} height={1.7} rx={0.4} fill="#7c4a1e" stroke="#2b1708" strokeWidth={0.2} />
      {[-1, 0, 1].map((k) => (
        <circle key={k} cx={x + k * 1.0} cy={y} r={0.38} fill="#f97316" />
      ))}
    </g>
  );
}

function ShadePatch({ shade, preview }: { shade: Pick<Shade, "shape" | "pos" | "width" | "height">; preview?: boolean }) {
  const common = { fill: "#fde047", fillOpacity: preview ? 0.18 : 0.26, stroke: "#fde047", strokeOpacity: 0.8, strokeWidth: 0.3, strokeDasharray: "0.9 0.6" };
  return shade.shape === "circle" ? (
    <ellipse cx={shade.pos.x} cy={shade.pos.y} rx={shade.width / 2} ry={shade.height / 2} {...common} />
  ) : (
    <rect x={shade.pos.x - shade.width / 2} y={shade.pos.y - shade.height / 2} width={shade.width} height={shade.height} rx={0.4} {...common} />
  );
}

/** Writing on the court: a dark text note, or an amber "12 in for 3" substitution pill. */
function LabelTag({ label, pos, active }: { label: FrameLabel; pos: Point; active?: boolean }) {
  const { w, h } = labelBox(label);
  const sub = label.kind === "sub";
  return (
    <g>
      <rect
        x={pos.x - w / 2}
        y={pos.y - h / 2}
        width={w}
        height={h}
        rx={h / 2}
        fill={sub ? "#F2B705" : "#111827"}
        fillOpacity={sub ? 1 : 0.82}
        stroke={active ? "#fff" : sub ? "#7c5b00" : "#ffffff55"}
        strokeWidth={active ? 0.4 : 0.2}
      />
      <text x={pos.x} y={pos.y} textAnchor="middle" dominantBaseline="central" fontSize={LABEL_FONT} fontWeight={800} fill={sub ? "#1f1500" : "#fff"}>
        {labelCaption(label)}
      </text>
    </g>
  );
}

/** A small, generously-tappable handle at a point on the selected line — the untrimmed raw point, not the arrow's visually-trimmed tip, since dragging operates on the real stored data. */
function LineHandle({ point, color }: { point: Point; color: string }) {
  return (
    <g>
      <circle cx={point.x} cy={point.y} r={1.1} fill="#fff" stroke={color} strokeWidth={0.5} />
      <circle cx={point.x} cy={point.y} r={0.35} fill={color} />
    </g>
  );
}

/** The not-yet-real midpoint of a currently-straight (2-point) line — dashed/hollow rather than solid, since nothing is actually there yet; grabbing it is what turns the line curved by inserting a real point. */
function AddPointHandle({ point, color }: { point: Point; color: string }) {
  return <circle cx={point.x} cy={point.y} r={0.9} fill="none" stroke={color} strokeWidth={0.35} strokeDasharray="0.6 0.5" opacity={0.75} />;
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function PlayCourt({
  frame,
  tool,
  dragging,
  onTapPlayer,
  onMovePlayer,
  onDragStateChange,
  onAddLine,
  onEraseLine,
  selectedLineId = null,
  onSelectLine,
  onEditLineEndpoint,
  onLineMismatchEndpoint,
  onDragDrawPlayer,
  onEditLineMidpoint,
  onPlaceLabel,
  onTapLabel,
  onMoveLabel,
  onEraseLabel,
  ballOverride,
  interactive = true,
  region,
  highlightId = null,
  multiSelect = false,
  pickedLineIds,
  onToggleLine,
  onRemoveLinePoint,
  stepBadges,
  snapSpots = false,
  locked = false,
  ghost,
  onEditFrame,
  inkColor = "black",
  showDefense = true,
}: {
  frame: Frame;
  tool: Tool;
  dragging: { kind: "offense" | "defense"; id: string } | null;
  onTapPlayer: (id: OffenseId | DefenseId) => void;
  onMovePlayer: (id: OffenseId | DefenseId, pos: Point) => void;
  onDragStateChange: (d: { kind: "offense" | "defense"; id: string } | null) => void;
  /** Returns the new line's id, so a caller can react to how this particular line landed (see onLineMismatchEndpoint). */
  onAddLine: (line: Omit<DrawnLine, "id">) => string | void;
  onEraseLine: (id: string) => void;
  /** The line currently selected for editing (Move tool only) — its endpoints get draggable handles. */
  selectedLineId?: string | null;
  onSelectLine?: (id: string | null) => void;
  onEditLineEndpoint?: (lineId: string, which: "start" | "end", point: Point) => void;
  /** Fired once per drawn pass/handoff: null when its end landed on a player as usual, or who it landed nearest to instead when it didn't — close enough to catch at the moment of drawing, not just later in Checks. */
  onLineMismatchEndpoint?: (mismatch: { lineId: string; point: Point; playerId: OffenseId | DefenseId; playerKind: "offense" | "defense" } | null) => void;
  /** Cut/screen/dribble tool, pressed down directly on a player: commits his new position AND a line tracing the drag, in one gesture — see onPointerUp's dragDraw branch. */
  onDragDrawPlayer?: (id: OffenseId | DefenseId, finalPos: Point, line: Omit<DrawnLine, "id">) => void;
  /** Dragging an existing interior point (moves it) or the dashed synthetic midpoint of a still-straight 2-point line (inserts a real point there first). */
  onEditLineMidpoint?: (lineId: string, index: number, point: Point, insert: boolean) => void;
  /** Label / Sub in tool: a tap on empty court drops a new one there. */
  onPlaceLabel?: (kind: FrameLabel["kind"], pos: Point) => void;
  /** Tapping an existing label (Move, Label or Sub in tool) opens it for editing. */
  onTapLabel?: (id: string) => void;
  /** Dragging a label with the Move tool. */
  onMoveLabel?: (id: string, pos: Point) => void;
  onEraseLabel?: (id: string) => void;
  /** The ball's actual position mid-flight along a pass during playback — overrides deriving it from the holder. */
  ballOverride?: Point;
  /** False during film playback: no drag, draw, or tap-to-open-sheet. */
  interactive?: boolean;
  /** Crops the viewBox to this court-feet region instead of the whole court — fitting both axes to where the play actually happens, not just one, is what actually makes the action render bigger (see bounds.ts). Falls back to the whole court (plus the standard margin) when absent. */
  region?: Region;
  /** Follow one player: he keeps full color and gets a ring, everyone else fades back. For a kid learning one spot ("what does the 4 do here?") this is the whole point of the play viewer; null shows everyone normally. */
  highlightId?: OffenseId | DefenseId | null;
  /** Move tool: tapping a line toggles it in the picked set instead of selecting just that one. */
  multiSelect?: boolean;
  pickedLineIds?: string[];
  onToggleLine?: (id: string) => void;
  /** Double-tapping a bend point of the selected line. */
  onRemoveLinePoint?: (lineId: string, index: number) => void;
  /** Line id to the step it plays on; lines missing from it show no badge. */
  stepBadges?: Record<string, number>;
  /** Line ends and dropped players land on the nearest named spot (wing, elbow, corner…) when one is close. */
  snapSpots?: boolean;
  /** Players stay put in Move: a tap still opens them, a drag does not carry them. */
  locked?: boolean;
  /** The step before this one, drawn faintly under the players so you can see where everyone came from. */
  ghost?: Frame;
  /** Whiteboard tools (cones, chairs, marker, shading) change the frame through this, using the pure helpers in board.ts. */
  onEditFrame?: (fn: (f: Frame) => Frame) => void;
  /** Hides defenders and their lines so a coach can declutter the court to focus on the offense. Still editable underneath — this only changes what's drawn. */
  showDefense?: boolean;
  /** Marker color. */
  inkColor?: LineColor;
}) {
  const { labels: tokenLabels } = usePlayerLabels();
  const svgRef = useRef<SVGSVGElement>(null);
  const gesture = useRef<{
    kind: "offense" | "defense";
    id: string;
    startClient: Point;
    startPos: Point;
    moved: boolean;
  } | null>(null);
  const lineGesture = useRef<{ lineId: string; which: "start" | "end" | "mid"; index: number; insert: boolean } | null>(null);
  const dragDrawGesture = useRef<{ kind: "offense" | "defense"; id: string; points: Point[] } | null>(null);
  const labelGesture = useRef<{ id: string; startClient: Point; startPos: Point; moved: boolean; drag: boolean } | null>(null);
  const placeGesture = useRef<Point | null>(null);
  const lastBendTap = useRef<{ lineId: string; index: number; at: number } | null>(null);
  const itemGesture = useRef<{ id: string; moved: boolean } | null>(null);
  const [itemDrag, setItemDrag] = useState<{ id: string; pos: Point } | null>(null);
  const [shadeDrag, setShadeDrag] = useState<{ a: Point; b: Point } | null>(null);
  const [labelDrag, setLabelDrag] = useState<{ id: string; pos: Point } | null>(null);
  const [drawing, setDrawing] = useState<{ points: Point[] } | null>(null);
  const [dragEndpoint, setDragEndpoint] = useState<{ lineId: string; which: "start" | "end" | "mid"; index: number; insert: boolean; point: Point } | null>(null);
  const [dragDrawPreview, setDragDrawPreview] = useState<{ kind: "offense" | "defense"; id: string; points: Point[] } | null>(null);

  useEffect(() => {
    if (tool !== "move") onSelectLine?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool]);

  const defense = resolveDefense(frame, ballOverride);
  const liveDragDrawPos = (kind: "offense" | "defense", id: string): Point | null =>
    dragDrawPreview && dragDrawPreview.kind === kind && dragDrawPreview.id === id ? dragDrawPreview.points[dragDrawPreview.points.length - 1] : null;
  const holderLiveDrag = liveDragDrawPos("offense", frame.ballHolder);
  const holderPos = holderLiveDrag ?? frame.offense.find((o) => o.id === frame.ballHolder)?.pos ?? { x: 25, y: 47 };
  const ballPos = ballOverride ?? { x: holderPos.x + 1.7, y: holderPos.y + 1.7 };

  function nearestPlayer(p: Point, radius: number = HIT_R, excludeId?: string): { kind: "offense" | "defense"; id: string; pos: Point } | null {
    let best: { kind: "offense" | "defense"; id: string; pos: Point; d: number } | null = null;
    for (const o of frame.offense) {
      if (o.id === excludeId) continue;
      const d = distance(p, o.pos);
      if (d < radius && (!best || d < best.d)) best = { kind: "offense", id: o.id, pos: o.pos, d };
    }
    for (const x of defense) {
      if (x.id === excludeId) continue;
      const d = distance(p, x.pos);
      if (d < radius && (!best || d < best.d)) best = { kind: "defense", id: x.id, pos: x.pos, d };
    }
    return best;
  }

  function nearestLine(p: Point): DrawnLine | null {
    let best: { line: DrawnLine; d: number } | null = null;
    for (const line of frame.lines) {
      for (let i = 0; i < line.points.length - 1; i++) {
        const a = line.points[i];
        const b = line.points[i + 1];
        const ab = sub(b, a);
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / Math.max(1e-6, length(ab) ** 2)));
        const proj = { x: a.x + ab.x * t, y: a.y + ab.y * t };
        const d = distance(p, proj);
        if (d < 1.6 && (!best || d < best.d)) best = { line, d };
      }
    }
    return best?.line ?? null;
  }

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg) return;
    const p = clientToCourt(svg, e.clientX, e.clientY);

    if (tool === "erase") {
      const lab = labelAt(frame.labels, p);
      if (lab) {
        onEraseLabel?.(lab.id);
        return;
      }
      const item = itemAt(frame, p);
      if (item) {
        onEditFrame?.((f) => removeItem(f, item.id));
        return;
      }
      const line = nearestLine(p);
      if (line) {
        onEraseLine(line.id);
        return;
      }
      const stroke = inkAt(frame, p);
      if (stroke) {
        onEditFrame?.((f) => removeInk(f, stroke.id));
        return;
      }
      const patch = shadeAt(frame, p);
      if (patch) onEditFrame?.((f) => removeShade(f, patch.id));
      return;
    }

    const itemKind = ITEM_TOOLS[tool];
    if (itemKind) {
      const existing = itemAt(frame, p);
      if (existing) {
        itemGesture.current = { id: existing.id, moved: false };
        setItemDrag({ id: existing.id, pos: existing.pos });
      } else {
        const made = addItem({ ...frame, items: [] }, itemKind, p).items![0];
        onEditFrame?.((f) => ({ ...f, items: [...(f.items ?? []), made] }));
        itemGesture.current = { id: made.id, moved: false };
        setItemDrag({ id: made.id, pos: made.pos });
      }
      tryCapture(svg, e.pointerId, false);
      return;
    }

    if (tool === "marker") {
      setDrawing({ points: [p] });
      tryCapture(svg, e.pointerId, false);
      return;
    }

    if (tool === "shadeRect" || tool === "shadeCircle") {
      setShadeDrag({ a: p, b: p });
      tryCapture(svg, e.pointerId, false);
      return;
    }

    if (tool === "label" || tool === "sub") {
      const lab = labelAt(frame.labels, p);
      if (lab) labelGesture.current = { id: lab.id, startClient: { x: e.clientX, y: e.clientY }, startPos: lab.pos, moved: false, drag: false };
      else placeGesture.current = p;
      tryCapture(svg, e.pointerId, false);
      return;
    }

    if (tool !== "move") {
      const snap = nearestPlayer(p, DRAW_START_HIT_R);
      // Pressing down directly on a player with cut/screen/dribble means "show how he moves" — drag
      // him and the line traces itself behind him, committed together on release. A pass never moves
      // the passer (it's the ball that travels), so it keeps the old draw-only behavior; so does
      // starting anywhere that isn't snapped tight onto a specific player — that's still the right way
      // to hand-annotate a move after the fact without relocating anyone (see reattachLines/frames.ts).
      if (snap && DRAG_PLAYER_TOOLS.includes(tool) && onDragDrawPlayer) {
        dragDrawGesture.current = { kind: snap.kind, id: snap.id, points: [snap.pos] };
        setDragDrawPreview({ kind: snap.kind, id: snap.id, points: [snap.pos] });
        tryCapture(svg, e.pointerId, false);
        return;
      }
      setDrawing({ points: [snap ? snap.pos : p] });
      tryCapture(svg, e.pointerId, false);
      return;
    }

    // A selected line's own handle wins here even when it sits exactly on a player (which it
    // usually does — a line is almost always drawn onto someone) — once you've deliberately
    // selected the line, that's a clearer signal than "something is also standing at this point."
    // Any other tap location still grabs whichever player is nearest, same as always.
    const selected = selectedLineId ? frame.lines.find((l) => l.id === selectedLineId) : undefined;
    if (selected) {
      const startD = distance(p, selected.points[0]);
      const endD = distance(p, selected.points[selected.points.length - 1]);
      if (startD < HANDLE_HIT_R || endD < HANDLE_HIT_R) {
        const which: "start" | "end" = startD <= endD ? "start" : "end";
        const index = which === "start" ? 0 : selected.points.length - 1;
        lineGesture.current = { lineId: selected.id, which, index, insert: false };
        setDragEndpoint({ lineId: selected.id, which, index, insert: false, point: selected.points[index] });
        tryCapture(svg, e.pointerId, false);
        return;
      }
      // An existing interior point (a line already curved by an earlier edit, or hand-authored with
      // 3+ points) — grab and drag any of them individually.
      for (let i = 1; i < selected.points.length - 1; i++) {
        if (distance(p, selected.points[i]) < HANDLE_HIT_R) {
          lineGesture.current = { lineId: selected.id, which: "mid", index: i, insert: false };
          setDragEndpoint({ lineId: selected.id, which: "mid", index: i, insert: false, point: selected.points[i] });
          tryCapture(svg, e.pointerId, false);
          return;
        }
      }
      // Every segment has a dashed midpoint handle (see AddPointHandle): dragging it inserts a real
      // bend there, so a line can keep being reshaped after it already has curves.
      if (onEditLineMidpoint) {
        for (let i = 0; i < selected.points.length - 1; i++) {
          if (distance(selected.points[i], selected.points[i + 1]) < MIN_BEND_SEGMENT) continue;
          const mid = midpoint(selected.points[i], selected.points[i + 1]);
          if (distance(p, mid) < HANDLE_HIT_R) {
            lineGesture.current = { lineId: selected.id, which: "mid", index: i + 1, insert: true };
            setDragEndpoint({ lineId: selected.id, which: "mid", index: i + 1, insert: true, point: mid });
            tryCapture(svg, e.pointerId, false);
            return;
          }
        }
      }
    }

    const lab = labelAt(frame.labels, p);
    if (lab) {
      onSelectLine?.(null);
      labelGesture.current = { id: lab.id, startClient: { x: e.clientX, y: e.clientY }, startPos: lab.pos, moved: false, drag: true };
      tryCapture(svg, e.pointerId, false);
      return;
    }

    const hit = nearestPlayer(p);
    if (hit) {
      onSelectLine?.(null);
      gesture.current = { kind: hit.kind, id: hit.id, startClient: { x: e.clientX, y: e.clientY }, startPos: hit.pos, moved: false };
      tryCapture(svg, e.pointerId, false);
      return;
    }

    const itemHit = itemAt(frame, p);
    if (itemHit) {
      onSelectLine?.(null);
      itemGesture.current = { id: itemHit.id, moved: false };
      setItemDrag({ id: itemHit.id, pos: itemHit.pos });
      tryCapture(svg, e.pointerId, false);
      return;
    }

    const tapped = nearestLine(p);
    if (multiSelect && tapped) {
      onToggleLine?.(tapped.id);
      return;
    }
    onSelectLine?.(tapped?.id ?? null);
  }

  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg) return;

    if (drawing) {
      const p = clientToCourt(svg, e.clientX, e.clientY);
      const last = drawing.points[drawing.points.length - 1];
      if (distance(last, p) > 0.6) {
        setDrawing({ points: [...drawing.points, p] });
      }
      return;
    }

    if (itemGesture.current) {
      const p = clientToCourt(svg, e.clientX, e.clientY);
      itemGesture.current.moved = true;
      setItemDrag({ id: itemGesture.current.id, pos: p });
      return;
    }

    if (shadeDrag) {
      setShadeDrag({ a: shadeDrag.a, b: clientToCourt(svg, e.clientX, e.clientY) });
      return;
    }

    if (dragDrawGesture.current) {
      const p = clientToCourt(svg, e.clientX, e.clientY);
      const pts = dragDrawGesture.current.points;
      const last = pts[pts.length - 1];
      if (distance(last, p) > 0.6) {
        dragDrawGesture.current = { ...dragDrawGesture.current, points: [...pts, p] };
        setDragDrawPreview({ kind: dragDrawGesture.current.kind, id: dragDrawGesture.current.id, points: dragDrawGesture.current.points });
      }
      return;
    }

    if (lineGesture.current) {
      const p = clientToCourt(svg, e.clientX, e.clientY);
      setDragEndpoint({ ...lineGesture.current, point: p });
      return;
    }

    const lg2 = labelGesture.current;
    if (lg2) {
      const moved = Math.hypot(e.clientX - lg2.startClient.x, e.clientY - lg2.startClient.y) / pxPerFoot(svg) > TAP_SLOP;
      if (moved) lg2.moved = true;
      if (lg2.moved && lg2.drag) setLabelDrag({ id: lg2.id, pos: clientToCourt(svg, e.clientX, e.clientY) });
      return;
    }

    const g = gesture.current;
    if (!g) return;
    const scale = pxPerFoot(svg);
    const movedPx = Math.hypot(e.clientX - g.startClient.x, e.clientY - g.startClient.y);
    if (locked) return;
    if (!g.moved && movedPx / scale > TAP_SLOP) {
      g.moved = true;
      onDragStateChange({ kind: g.kind, id: g.id });
    }
    if (g.moved) {
      const p = clientToCourt(svg, e.clientX, e.clientY);
      onMovePlayer(g.id as OffenseId | DefenseId, snapSpots ? snapToSpot(p) : p);
    }
  }

  function endLine(d: { points: Point[] }) {
    if (d.points.length < 2) return;
    const end = d.points[d.points.length - 1];
    // A shot ends on the rim, not on a player; everything else snaps to whoever it lands on.
    const snapEnd = tool === "shot" ? null : nearestPlayer(end);
    const finalEnd = tool === "shot" ? snapToHoop(end) : snapEnd ? snapEnd.pos : snapSpots ? snapToSpot(end) : end;
    // simplifyPath collapses a dead-straight (if slightly jittery) drag all the way to its own two
    // endpoints, and a genuinely curved one down to just its real bends — not one stored, individually
    // draggable point per ~0.6 ft sample, which is what made a real drag render jagged and left a
    // selected line with far more edit handles than anyone could actually grab and use.
    const points = simplifyPath([...d.points.slice(0, -1), finalEnd], SIMPLIFY_EPSILON);
    const startHit = nearestPlayer(d.points[0], DRAW_START_HIT_R);
    const color: DrawnLine["color"] = isDefenseLine(tool as LineType) ? "defense" : startHit ? (startHit.kind === "offense" ? "offense" : "defense") : "black";
    const id = onAddLine({ type: tool as LineType, color, points });
    const closest = id && isBallLine(tool as LineType) && !snapEnd ? nearestPlayer(end, Infinity) : null;
    onLineMismatchEndpoint?.(closest ? { lineId: id!, point: finalEnd, playerId: closest.id as OffenseId | DefenseId, playerKind: closest.kind } : null);
  }

  function onPointerUp(e: ReactPointerEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (svg) tryCapture(svg, e.pointerId, true);

    if (drawing) {
      if (tool === "marker") {
        const points = simplifyPath(drawing.points, 0.5);
        onEditFrame?.((f) => addInk(f, inkColor, points));
      } else endLine(drawing);
      setDrawing(null);
      return;
    }

    const ig = itemGesture.current;
    if (ig) {
      itemGesture.current = null;
      const drop = itemDrag;
      setItemDrag(null);
      if (ig.moved && drop) onEditFrame?.((f) => moveItem(f, ig.id, drop.pos));
      return;
    }

    if (shadeDrag) {
      const made = shadeFromDrag(tool === "shadeCircle" ? "circle" : "rect", shadeDrag.a, shadeDrag.b);
      setShadeDrag(null);
      if (made) onEditFrame?.((f) => addShade(f, made));
      return;
    }

    const dd = dragDrawGesture.current;
    if (dd) {
      dragDrawGesture.current = null;
      setDragDrawPreview(null);
      // Same tap-vs-drag distinction as Move: barely moved means nothing happened, not a zero-length line.
      if (dd.points.length >= 2) {
        const rawEnd = dd.points[dd.points.length - 1];
        const snapEnd = nearestPlayer(rawEnd, HIT_R, dd.id);
        const finalEnd = snapEnd ? snapEnd.pos : snapSpots ? snapToSpot(rawEnd) : rawEnd;
        const points = simplifyPath([...dd.points.slice(0, -1), finalEnd], SIMPLIFY_EPSILON);
        const color: DrawnLine["color"] = isDefenseLine(tool as LineType) || dd.kind === "defense" ? "defense" : "offense";
        onDragDrawPlayer?.(dd.id as OffenseId | DefenseId, finalEnd, { type: tool as LineType, color, points });
      }
      return;
    }

    const lab = labelGesture.current;
    if (lab) {
      labelGesture.current = null;
      setLabelDrag(null);
      if (lab.moved && lab.drag && svg) onMoveLabel?.(lab.id, clientToCourt(svg, e.clientX, e.clientY));
      else if (!lab.moved) onTapLabel?.(lab.id);
      return;
    }

    const place = placeGesture.current;
    if (place) {
      placeGesture.current = null;
      if (e.type === "pointerup") onPlaceLabel?.(tool === "sub" ? "sub" : "text", place);
      return;
    }

    const lg = lineGesture.current;
    if (lg) {
      lineGesture.current = null;
      const p = clientToCourt(svg!, e.clientX, e.clientY);
      if (lg.which === "start") {
        // Deliberately doesn't touch color here, unlike a freshly-drawn line — dragging a handle is
        // almost always "follow this same guy to where he actually is now," and recoloring on every
        // such nudge (which an edit can easily land a couple feet from him, nearer a defender
        // standing close by) turned a small correction into an unwanted team-color flip. A line's
        // color is fixed once it's drawn; erase and redraw it to put it on a different team.
        const snap = nearestPlayer(p, DRAW_START_HIT_R);
        onEditLineEndpoint?.(lg.lineId, "start", snap ? snap.pos : p);
      } else if (lg.which === "end") {
        const snap = nearestPlayer(p);
        onEditLineEndpoint?.(lg.lineId, "end", snap ? snap.pos : snapSpots ? snapToSpot(p) : p);
      } else {
        const line = frame.lines.find((l) => l.id === lg.lineId);
        const origin = line?.points[lg.index];
        const isTap = !lg.insert && origin && distance(p, origin) < TAP_SLOP;
        const prev = lastBendTap.current;
        if (isTap) {
          const now = e.timeStamp;
          if (prev && prev.lineId === lg.lineId && prev.index === lg.index && now - prev.at < DOUBLE_TAP_MS) {
            lastBendTap.current = null;
            onRemoveLinePoint?.(lg.lineId, lg.index);
          } else {
            lastBendTap.current = { lineId: lg.lineId, index: lg.index, at: now };
          }
        } else {
          lastBendTap.current = null;
          onEditLineMidpoint?.(lg.lineId, lg.index, p, lg.insert);
        }
      }
      setDragEndpoint(null);
      return;
    }

    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (!g.moved) {
      onTapPlayer(g.id as OffenseId | DefenseId);
    } else {
      onDragStateChange(null);
    }
  }

  const drawPreview = drawing;
  const view = region ?? { x: -MARGIN, y: -MARGIN, width: COURT_WIDTH + MARGIN * 2, height: COURT_LENGTH + MARGIN * 2 };

  return (
    <svg
      ref={svgRef}
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      className="h-full w-full touch-none select-none"
      style={{ background: "#6b4423" }}
      onPointerDown={interactive ? onPointerDown : undefined}
      onPointerMove={interactive ? onPointerMove : undefined}
      onPointerUp={interactive ? onPointerUp : undefined}
      onPointerCancel={interactive ? onPointerUp : undefined}
    >
      <ArrowDefs />
      <CourtMarkings />
      {(frame.shades ?? []).map((sh) => (
        <ShadePatch key={sh.id} shade={sh} />
      ))}
      {shadeDrag && <ShadePatch shade={{ shape: tool === "shadeCircle" ? "circle" : "rect", pos: { x: (shadeDrag.a.x + shadeDrag.b.x) / 2, y: (shadeDrag.a.y + shadeDrag.b.y) / 2 }, width: Math.abs(shadeDrag.b.x - shadeDrag.a.x), height: Math.abs(shadeDrag.b.y - shadeDrag.a.y) }} preview />}
      {(frame.items ?? []).map((it) => (
        <ItemGlyph key={it.id} item={itemDrag?.id === it.id ? { ...it, pos: itemDrag.pos } : it} active={itemDrag?.id === it.id} />
      ))}

      <g>
        {frame.lines.map((line) => {
          if (!showDefense && isDefenseLine(line.type)) return null;
          let live = line;
          if (dragEndpoint?.lineId === line.id) {
            const { which, index, point } = dragEndpoint;
            const points =
              which === "start"
                ? [point, ...line.points.slice(1)]
                : which === "end"
                  ? [...line.points.slice(0, -1), point]
                  : dragEndpoint.insert
                    ? [...line.points.slice(0, index), point, ...line.points.slice(index)]
                    : line.points.map((pt, i) => (i === index ? point : pt));
            live = { ...line, points };
          }
          return (
            <LinePath
              key={line.id}
              line={live}
              selected={tool === "move" && selectedLineId === line.id}
              picked={tool === "move" && !!pickedLineIds?.includes(line.id)}
              step={stepBadges?.[line.id]}
            />
          );
        })}
      </g>
      {(frame.ink ?? []).map((k) => (
        <path key={k.id} d={smoothPath(k.points)} fill="none" stroke={LINE_COLOR_HEX[k.color]} strokeWidth={0.5} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
      ))}
      {drawPreview && tool === "marker" && drawPreview.points.length > 1 && (
        <path d={smoothPath(drawPreview.points)} fill="none" stroke={LINE_COLOR_HEX[inkColor]} strokeWidth={0.5} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
      )}
      {drawPreview && tool !== "marker" && drawPreview.points.length > 1 && (
        <LinePath line={{ id: "preview", type: tool as LineType, color: isDefenseLine(tool as LineType) ? "defense" : "black", points: drawPreview.points }} />
      )}
      {dragDrawPreview && dragDrawPreview.points.length > 1 && (
        <LinePath
          line={{ id: "drag-preview", type: tool as LineType, color: isDefenseLine(tool as LineType) || dragDrawPreview.kind === "defense" ? "defense" : "offense", points: dragDrawPreview.points }}
        />
      )}
      {tool === "move" &&
        selectedLineId &&
        (() => {
          const sel = frame.lines.find((l) => l.id === selectedLineId);
          if (!sel) return null;
          const color = LINE_COLOR_HEX[sel.color];
          const pointAt = (i: number, fallback: Point) => (dragEndpoint?.lineId === sel.id && dragEndpoint.which === "mid" && dragEndpoint.index === i && !dragEndpoint.insert ? dragEndpoint.point : fallback);
          const startPt = dragEndpoint?.lineId === sel.id && dragEndpoint.which === "start" ? dragEndpoint.point : sel.points[0];
          const endPt = dragEndpoint?.lineId === sel.id && dragEndpoint.which === "end" ? dragEndpoint.point : sel.points[sel.points.length - 1];
          const interiorHandles = sel.points.slice(1, -1).map((pt, i) => <LineHandle key={i + 1} point={pointAt(i + 1, pt)} color={color} />);
          const liveInsert = dragEndpoint?.lineId === sel.id && dragEndpoint.which === "mid" && dragEndpoint.insert ? dragEndpoint.point : null;
          const bendHandles = liveInsert
            ? [<LineHandle key="live" point={liveInsert} color={color} />]
            : sel.points.slice(0, -1).flatMap((pt, i) =>
                distance(pt, sel.points[i + 1]) < MIN_BEND_SEGMENT ? [] : [<AddPointHandle key={`add${i}`} point={midpoint(pt, sel.points[i + 1])} color={color} />],
              );
          return (
            <g>
              <LineHandle point={startPt} color={color} />
              <LineHandle point={endPt} color={color} />
              {interiorHandles}
              {bendHandles}
            </g>
          );
        })()}

      {ghost && (
        <g pointerEvents="none" opacity={0.32} aria-hidden>
          {ghost.offense.map((o) => (
            <GhostToken key={o.id} pos={o.pos} label={tokenLabels[o.id]?.inside ?? o.id.slice(1)} color={OFFENSE_FILL} />
          ))}
          {showDefense &&
            resolveDefense(ghost).map((d) => (
              <GhostToken key={d.id} pos={d.pos} label={d.id.slice(1)} color={DEFENSE_FILL} />
            ))}
        </g>
      )}

      {frame.offense.map((o) => {
        const liveDrag = liveDragDrawPos("offense", o.id);
        const pos = liveDrag ?? o.pos;
        const isDragging = (dragging?.kind === "offense" && dragging.id === o.id) || !!liveDrag;
        const r = isDragging ? PLAYER_R * 1.3 : PLAYER_R;
        const cy = isDragging ? pos.y - LIFT_FEET : pos.y;
        return (
          <g
            key={o.id}
            opacity={highlightId && highlightId !== o.id ? 0.28 : 1}
            style={{ transition: isDragging || !interactive ? "none" : "cx 0.4s cubic-bezier(.22,1,.36,1), cy 0.4s cubic-bezier(.22,1,.36,1), opacity 0.2s" }}
          >
            {highlightId === o.id && <circle cx={pos.x} cy={cy} r={r + 0.75} fill="none" stroke="#ffffff" strokeWidth={0.45} />}
            <circle cx={pos.x} cy={cy} r={r} fill={OFFENSE_FILL} stroke="#450a0a" strokeWidth={0.2} />
            <text x={pos.x} y={cy} textAnchor="middle" dominantBaseline="central" fontSize={r * ((tokenLabels[o.id]?.inside ?? "").length > 1 ? 0.82 : 1.05)} fontWeight={800} fill="#ffffff">
              {tokenLabels[o.id]?.inside ?? o.id.slice(1)}
            </text>
            {tokenLabels[o.id]?.below && (
              <text
                x={pos.x}
                y={cy + r + 1.15}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={1.45}
                fontWeight={800}
                fill="#ffffff"
                stroke="#1a1209"
                strokeWidth={0.35}
                paintOrder="stroke"
                pointerEvents="none"
              >
                {tokenLabels[o.id]?.below}
              </text>
            )}
          </g>
        );
      })}

      {showDefense && defense.map((d) => {
        const liveDrag = liveDragDrawPos("defense", d.id);
        const pos = liveDrag ?? d.pos;
        const isDragging = (dragging?.kind === "defense" && dragging.id === d.id) || !!liveDrag;
        const r = isDragging ? PLAYER_R * 1.3 : PLAYER_R;
        const cy = isDragging ? pos.y - LIFT_FEET : pos.y;
        return (
          <g
            key={d.id}
            opacity={highlightId && highlightId !== d.id ? 0.28 : 1}
            style={{ transition: isDragging || !interactive ? "none" : "cx 0.4s cubic-bezier(.22,1,.36,1), cy 0.4s cubic-bezier(.22,1,.36,1), opacity 0.2s" }}
          >
            {highlightId === d.id && <circle cx={pos.x} cy={cy} r={r + 0.75} fill="none" stroke="#ffffff" strokeWidth={0.45} />}
            <circle cx={pos.x} cy={cy} r={r} fill={DEFENSE_FILL} stroke="#0a1120" strokeWidth={0.2} />
            <text x={pos.x} y={cy} textAnchor="middle" dominantBaseline="central" fontSize={r * 1.05} fontWeight={800} fill={DEFENSE_NUMBER}>
              {d.id.slice(1)}
            </text>
          </g>
        );
      })}

      {(() => {
        const holder = frame.offense.find((o) => o.id === frame.ballHolder);
        const isDragging = (dragging?.kind === "offense" && dragging.id === frame.ballHolder) || !!holderLiveDrag;
        const liftDy = isDragging && holder ? -LIFT_FEET : 0;
        return (
          <circle
            cx={ballPos.x}
            cy={ballPos.y + liftDy}
            r={BALL_R}
            fill={BALL_FILL}
            stroke="#7c2d12"
            strokeWidth={0.15}
            style={{ transition: isDragging || !interactive ? "none" : "cx 0.4s cubic-bezier(.22,1,.36,1), cy 0.4s cubic-bezier(.22,1,.36,1)" }}
          />
        );
      })()}
      {(frame.labels ?? []).map((l) => (
        <LabelTag key={l.id} label={l} pos={labelDrag?.id === l.id ? labelDrag.pos : l.pos} active={labelDrag?.id === l.id} />
      ))}
    </svg>
  );
}
