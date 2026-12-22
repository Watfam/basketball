/**
 * Static, print-oriented port of src/components/plays/play-court.tsx's rendering (same approach as
 * src/lib/plays/export/court-svg.ts, which does this for the web export) — this time emitting
 * @react-pdf/renderer's own Svg primitives instead of HTML strings, for the PDF playbook. Same
 * geometry math throughout (trimEnd/smoothPath/zigzagAlongPath/resolveDefense, all reused unchanged
 * from geometry.ts/resolve.ts), so a line looks identical in shape whether it's live in the app, in
 * the web export, or printed here — only the per-player color legend differs (see colors.ts), since
 * a printed BLOB page rarely shows defense and the varsity team's own book colors by jersey number.
 */
import { Circle, Defs, Ellipse, G, Line, Marker, Path, Polygon, Rect, Svg, Text } from "@react-pdf/renderer";
import { smoothPath, sub, trimEnd, unit, zigzagAlongPath, type Point } from "../geometry";
import { LABEL_FONT, defenseStroke, labelBox, labelCaption, lineTag, lineTrimFor } from "../marks";
import { COURT_LENGTH, COURT_WIDTH, DEFENDED_HOOP, type CourtItem, type DrawnLine, type Frame, type FrameLabel, type Shade } from "../types";
import { resolveDefense, type ResolvedDefender } from "../resolve";
import type { Region } from "../bounds";
import { BALL_COLOR, DEFENSE_COLOR, DEFENSE_TEXT, playerColor } from "./colors";

const PLAYER_R = 1.7;
const BALL_R = 1.1;
const REGION_PAD = 5;
const LANE_HALF = 6;
const LANE_LEN = 19;
const FT_RADIUS = 6;
const THREE_PT_R = 19.75;

const LINE_COLOR: Record<DrawnLine["color"], string> = { offense: "#111827", defense: "#111827", black: "#111827" };

/** Same rule as export/court-svg.ts's computeExportRegion — crop the vertical extent to the play's own content, but never the width, so a page never looks like one side of the floor was arbitrarily chosen. */
export function computeExportRegion(frames: Frame[]): Region {
  let minY = Infinity;
  let maxY = -Infinity;
  const consider = (y: number) => {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  };
  for (const f of frames) {
    for (const o of f.offense) consider(o.pos.y);
    for (const d of f.defense) if (d.manualPos) consider(d.manualPos.y);
    for (const l of f.lines) for (const p of l.points) consider(p.y);
    for (const path of Object.values(f.arrivals ?? {})) for (const p of path ?? []) consider(p.y);
    for (const p of f.ballArrival ?? []) consider(p.y);
    for (const l of f.labels ?? []) consider(l.pos.y);
    for (const i of f.items ?? []) consider(i.pos.y);
    for (const sh of f.shades ?? []) {
      consider(sh.pos.y - sh.height / 2);
      consider(sh.pos.y + sh.height / 2);
    }
    for (const k of f.ink ?? []) for (const p of k.points) consider(p.y);
  }
  if (!isFinite(minY)) {
    minY = -REGION_PAD;
    maxY = COURT_LENGTH + REGION_PAD;
  } else {
    minY = Math.max(-REGION_PAD, minY - REGION_PAD);
    maxY = Math.min(COURT_LENGTH + REGION_PAD, maxY + REGION_PAD);
  }
  return { x: -REGION_PAD, y: minY, width: COURT_WIDTH + REGION_PAD * 2, height: maxY - minY };
}

function CourtMarkings() {
  const topHoop = DEFENDED_HOOP;
  const botHoop: Point = { x: 25, y: COURT_LENGTH - topHoop.y };
  const baselineY = (flip: 1 | -1) => (flip === 1 ? 0 : COURT_LENGTH);

  const key = (flip: 1 | -1) => {
    const b = baselineY(flip);
    return `M ${25 - LANE_HALF} ${b} V ${b + flip * LANE_LEN} H ${25 + LANE_HALF} V ${b}`;
  };

  const threePt = (hoop: Point, flip: 1 | -1) => {
    const b = baselineY(flip);
    const x1 = hoop.x - THREE_PT_R;
    const x2 = hoop.x + THREE_PT_R;
    const N = 32;
    let d = `M ${x1} ${b} L ${x1} ${hoop.y}`;
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      const a = Math.PI * (1 - flip * t);
      d += ` L ${(hoop.x + THREE_PT_R * Math.cos(a)).toFixed(3)} ${(hoop.y + THREE_PT_R * Math.sin(a)).toFixed(3)}`;
    }
    return `${d} L ${x2} ${b}`;
  };

  const hoopGlyph = (hoop: Point, flip: 1 | -1) => (
    <G key={`hoop-${flip}`}>
      <Line x1={22} y1={hoop.y - flip * 1.25} x2={28} y2={hoop.y - flip * 1.25} stroke="#4a3220" strokeWidth={0.35} />
      <Circle cx={hoop.x} cy={hoop.y} r={0.95} fill="none" stroke={BALL_COLOR} strokeWidth={0.35} />
    </G>
  );

  return (
    <G>
      <Rect x={0} y={0} width={COURT_WIDTH} height={COURT_LENGTH} fill="#e4ceae" />
      <G stroke="#4a3220" strokeWidth={0.22} fill="none" opacity={0.9}>
        <Rect x={0} y={0} width={COURT_WIDTH} height={COURT_LENGTH} />
        <Line x1={0} y1={COURT_LENGTH / 2} x2={COURT_WIDTH} y2={COURT_LENGTH / 2} />
        <Circle cx={25} cy={COURT_LENGTH / 2} r={6} />
        <Path d={key(1)} />
        <Path d={key(-1)} />
        <Circle cx={25} cy={0 + LANE_LEN} r={FT_RADIUS} />
        <Circle cx={25} cy={COURT_LENGTH - LANE_LEN} r={FT_RADIUS} />
        <Path d={threePt(topHoop, 1)} />
        <Path d={threePt(botHoop, -1)} />
      </G>
      {hoopGlyph(topHoop, 1)}
      {hoopGlyph(botHoop, -1)}
    </G>
  );
}

function ArrowMarkers() {
  return (
    <Defs>
      {(["offense", "defense", "black"] as const).map((c) => (
        <Marker key={c} id={`arrow-${c}`} viewBox="0 0 10 10" refX={8} refY={5} markerWidth={3.4} markerHeight={3.4} orient="auto-start-reverse">
          <Path d="M 0 0 L 10 5 L 0 10 z" fill={LINE_COLOR[c]} />
        </Marker>
      ))}
    </Defs>
  );
}

function LineShape({ line }: { line: DrawnLine }) {
  const color = LINE_COLOR[line.color];
  const trimmed = trimEnd(line.points, lineTrimFor(line.type));

  if (line.type === "dribble") {
    return <Path d={zigzagAlongPath(trimmed)} fill="none" stroke={color} strokeWidth={0.4} strokeLinejoin="round" strokeLinecap="round" markerEnd={`url(#arrow-${line.color})`} />;
  }

  const d = smoothPath(trimmed);
  const def = defenseStroke(line.type);
  const dash = def?.dash ? `${def.dash[0]} ${def.dash[1]}` : line.type === "pass" ? "1.6 1.3" : line.type === "shot" ? "0.05 1" : undefined;
  const marker = def || line.type === "pass" || line.type === "cut" || line.type === "handoff" || line.type === "shot" ? `url(#arrow-${line.color})` : undefined;
  const tag = lineTag(line);

  let screenCap = null;
  if (line.type === "screen") {
    const end = trimmed[trimmed.length - 1];
    const dir = unit(sub(end, trimmed[trimmed.length - 2] ?? trimmed[0]));
    const normal = { x: -dir.y, y: dir.x };
    const capLen = 1.7;
    const a = { x: end.x + normal.x * capLen, y: end.y + normal.y * capLen };
    const b = { x: end.x - normal.x * capLen, y: end.y - normal.y * capLen };
    screenCap = <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={0.5} strokeLinecap="round" />;
  }

  return (
    <G>
      <Path d={d} fill="none" stroke={color} strokeWidth={def ? def.width + 0.05 : line.type === "shot" ? 0.7 : line.type === "handoff" ? 0.55 : 0.4} strokeDasharray={dash} strokeLinecap="round" markerEnd={marker} />
      {screenCap}
      {tag && <LineTag text={tag.text} pos={tag.pos} />}
    </G>
  );
}

/** Helvetica in a PDF covers Latin-1; anything past it would print as junk. */
function pdfLabelText(t: string): string {
  return t.replace(/[^\x20-\x7e\xa0-\xff]/g, "");
}

function LineTag({ text, pos }: { text: string; pos: Point }) {
  const fs = text === "H" ? 1.7 : 1.5;
  const w = text === "H" ? 2.6 : text.length * fs * 0.62 + 1.2;
  return (
    <G>
      {text === "H" ? (
        <Circle cx={pos.x} cy={pos.y} r={1.35} fill="#ffffff" stroke="#111827" strokeWidth={0.35} />
      ) : (
        <Rect x={pos.x - w / 2} y={pos.y - 1.1} width={w} height={2.2} rx={1.1} fill="#ffffff" stroke="#111827" strokeWidth={0.2} />
      )}
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- react-pdf's SVGTextProps omits fontSize/fontFamily */}
      <Text x={pos.x} y={pos.y + fs * 0.37} textAnchor="middle" fill="#111827" style={{ fontFamily: "Helvetica-Bold", fontSize: fs } as any}>
        {text}
      </Text>
    </G>
  );
}

function LabelShape({ label }: { label: FrameLabel }) {
  const { w, h } = labelBox(label);
  const sub = label.kind === "sub";
  return (
    <G>
      <Rect x={label.pos.x - w / 2} y={label.pos.y - h / 2} width={w} height={h} rx={h / 2} fill={sub ? "#F2B705" : "#111827"} stroke={sub ? "#111827" : "#111827"} strokeWidth={0.2} />
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- react-pdf's SVGTextProps omits fontSize/fontFamily */}
      <Text x={label.pos.x} y={label.pos.y + LABEL_FONT * 0.37} textAnchor="middle" fill={sub ? "#111827" : "#ffffff"} style={{ fontFamily: "Helvetica-Bold", fontSize: LABEL_FONT } as any}>
        {pdfLabelText(labelCaption(label))}
      </Text>
    </G>
  );
}

function ShadeShape({ shade }: { shade: Shade }) {
  const common = { fill: "#fde047", fillOpacity: 0.35, stroke: "#a16207", strokeWidth: 0.25, strokeDasharray: "0.9 0.6" };
  return shade.shape === "circle" ? (
    <Ellipse cx={shade.pos.x} cy={shade.pos.y} rx={shade.width / 2} ry={shade.height / 2} {...common} />
  ) : (
    <Rect x={shade.pos.x - shade.width / 2} y={shade.pos.y - shade.height / 2} width={shade.width} height={shade.height} rx={0.4} {...common} />
  );
}

function ItemShape({ item }: { item: CourtItem }) {
  const { x, y } = item.pos;
  if (item.kind === "cone") return <Polygon points={`${x},${y - 1.35} ${x + 1.2},${y + 0.95} ${x - 1.2},${y + 0.95}`} fill="#f97316" stroke="#7c2d12" strokeWidth={0.2} />;
  if (item.kind === "chair") {
    return (
      <G>
        <Rect x={x - 1.1} y={y - 1} width={2.2} height={2} rx={0.3} fill="#d1d5db" stroke="#374151" strokeWidth={0.2} />
        <Line x1={x - 1.1} y1={y - 1} x2={x + 1.1} y2={y - 1} stroke="#374151" strokeWidth={0.55} />
      </G>
    );
  }
  if (item.kind === "coach") {
    return (
      <G>
        <Circle cx={x} cy={y} r={PLAYER_R} fill="#ffffff" stroke="#111827" strokeWidth={0.3} />
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- react-pdf's SVGTextProps omits fontSize/fontFamily */}
        <Text x={x} y={y + PLAYER_R * 0.37} textAnchor="middle" fill="#111827" style={{ fontFamily: "Helvetica-Bold", fontSize: PLAYER_R * 1.25 } as any}>
          C
        </Text>
      </G>
    );
  }
  return (
    <G>
      <Rect x={x - 1.7} y={y - 0.85} width={3.4} height={1.7} rx={0.4} fill="#7c4a1e" stroke="#2b1708" strokeWidth={0.2} />
      {[-1, 0, 1].map((k) => (
        <Circle key={k} cx={x + k} cy={y} r={0.38} fill="#f97316" />
      ))}
    </G>
  );
}

function PlayerToken({ id, pos, fill, numberFill }: { id: string; pos: Point; fill: string; numberFill: string }) {
  return (
    <G>
      <Circle cx={pos.x} cy={pos.y} r={PLAYER_R} fill={fill} stroke="#00000055" strokeWidth={0.15} />
      {/* react-pdf's SVGTextProps type omits fontSize/fontFamily even though the renderer does honor them via style at runtime — verified visually, see pdf/README notes in the export memory. */}
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- react-pdf's SVGTextProps type omits fontSize/fontFamily even though the renderer honors them via style at runtime (verified visually) */}
      <Text x={pos.x} y={pos.y + PLAYER_R * 0.37} textAnchor="middle" fill={numberFill} style={{ fontFamily: "Helvetica-Bold", fontSize: PLAYER_R * 1.25 } as any}>
        {id.slice(1)}
      </Text>
    </G>
  );
}

/**
 * One static, printable court diagram for a single rest frame — lines, then offense, then defense,
 * then the ball on top, same paint order as the live app.
 *
 * `height` is a fixed point value, not just `width: "100%"` — without it, a full/near-full-court
 * play (a transition set, a press break) renders at a much taller box than a half-court play,
 * since its region spans most of COURT_LENGTH rather than just the ~30 units a half-court set
 * uses. An unconstrained height blows out that one row to fit the tall diagram, which is exactly
 * the kind of avoidable page-count/white-space cost this fixed height exists to prevent. SVG's
 * default `preserveAspectRatio` ("xMidYMid meet") scales the content down to fit within both
 * bounds without distorting it — a tall play just ends up pillarboxed (narrower, not stretched)
 * at the same row height every other play gets.
 */
export function PlayDiagram({ frame, region, height }: { frame: Frame; region: Region; height: number }) {
  const resolved: ResolvedDefender[] = resolveDefense(frame);
  const holderPos = frame.offense.find((o) => o.id === frame.ballHolder)?.pos ?? { x: 25, y: 25 };
  const ballPos = { x: holderPos.x + 1.7, y: holderPos.y + 1.7 };

  return (
    <Svg viewBox={`${region.x} ${region.y} ${region.width} ${region.height}`} style={{ width: "100%", height }}>
      <ArrowMarkers />
      <CourtMarkings />
      {(frame.shades ?? []).map((sh) => (
        <ShadeShape key={sh.id} shade={sh} />
      ))}
      {(frame.items ?? []).map((it) => (
        <ItemShape key={it.id} item={it} />
      ))}
      {frame.lines.map((line) => (
        <LineShape key={line.id} line={line} />
      ))}
      {(frame.ink ?? []).map((k) => (
        <Path key={k.id} d={smoothPath(k.points)} fill="none" stroke="#111827" strokeWidth={0.5} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {frame.offense.map((o) => (
        <PlayerToken key={o.id} id={o.id} pos={o.pos} fill={playerColor(o.id)} numberFill="#ffffff" />
      ))}
      {resolved.map((d) => (
        <PlayerToken key={d.id} id={d.id} pos={d.pos} fill={DEFENSE_COLOR} numberFill={DEFENSE_TEXT} />
      ))}
      <Circle cx={ballPos.x} cy={ballPos.y} r={BALL_R} fill={BALL_COLOR} stroke="#00000055" strokeWidth={0.12} />
      {(frame.labels ?? []).map((l) => (
        <LabelShape key={l.id} label={l} />
      ))}
    </Svg>
  );
}
