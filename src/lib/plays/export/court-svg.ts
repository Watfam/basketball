/**
 * Dependency-free port of src/components/plays/play-court.tsx's SVG markup — same constants, same
 * math, just built as plain strings/DOM instead of React, so it can run standalone in the exported
 * HTML file with no framework. Keep in sync with play-court.tsx if the court markings ever change.
 */
import { smoothPath, trimEnd, unit, sub, zigzagAlongPath, type Point } from "../geometry";
import { COURT_LENGTH, COURT_WIDTH, DEFENDED_HOOP, type CourtItem, type DrawnLine, type Frame, type FrameLabel, type Shade } from "../types";
import { LABEL_FONT, defenseStroke, labelBox, labelCaption, lineTag, lineTrimFor } from "../marks";
import { computeSheetRegion, type Region } from "../bounds";
import type { ResolvedDefender } from "../resolve";

export const MARGIN = 4;
export const PLAYER_R = 1.7;
export const BALL_R = 1.1;
const LANE_HALF = 6;
const LANE_LEN = 19;
const FT_RADIUS = 6;
const THREE_PT_R = 19.75;

const LINE_COLOR_HEX: Record<DrawnLine["color"], string> = { offense: "#dc2626", defense: "#1e3a8a", black: "#111827" };
export const OFFENSE_FILL = "#dc2626";
export const DEFENSE_FILL = "#17306b";
export const DEFENSE_NUMBER = "#F2B705";
export const BALL_FILL = "#f97316";

const r3 = (n: number) => Math.round(n * 1000) / 1000;

function courtMarkingsSvg(): string {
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
      d += ` L ${r3(hoop.x + THREE_PT_R * Math.cos(a))} ${r3(hoop.y + THREE_PT_R * Math.sin(a))}`;
    }
    return `${d} L ${x2} ${b}`;
  };

  const hoopGlyph = (hoop: Point, flip: 1 | -1) => `
    <line x1="22" y1="${hoop.y - flip * 1.25}" x2="28" y2="${hoop.y - flip * 1.25}" stroke="#f4f1ea" stroke-width="0.35" />
    <circle cx="${hoop.x}" cy="${hoop.y}" r="0.95" fill="none" stroke="#e8580c" stroke-width="0.35" />
  `;

  return `
    <rect x="0" y="0" width="${COURT_WIDTH}" height="${COURT_LENGTH}" fill="#8a5a34" />
    <g stroke="#f4f1ea" stroke-width="0.25" fill="none" opacity="0.85">
      <rect x="0" y="0" width="${COURT_WIDTH}" height="${COURT_LENGTH}" />
      <line x1="0" y1="${COURT_LENGTH / 2}" x2="${COURT_WIDTH}" y2="${COURT_LENGTH / 2}" />
      <circle cx="25" cy="${COURT_LENGTH / 2}" r="6" />
      <path d="${key(1)}" />
      <path d="${key(-1)}" />
      <circle cx="25" cy="${0 + LANE_LEN}" r="${FT_RADIUS}" />
      <circle cx="25" cy="${COURT_LENGTH - LANE_LEN}" r="${FT_RADIUS}" />
      <path d="${threePt(topHoop, 1)}" />
      <path d="${threePt(botHoop, -1)}" />
      ${hoopGlyph(topHoop, 1)}
      ${hoopGlyph(botHoop, -1)}
    </g>
  `;
}

function arrowDefsSvg(): string {
  return `
    <defs>
      ${(["offense", "defense", "black"] as const)
        .map(
          (c) => `
        <marker id="arrow-${c}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="${LINE_COLOR_HEX[c]}" />
        </marker>`
        )
        .join("")}
    </defs>
  `;
}

export function lineSvg(line: DrawnLine): string {
  const color = LINE_COLOR_HEX[line.color];
  const trimmed = trimEnd(line.points, lineTrimFor(line.type));

  if (line.type === "dribble") {
    return `<path d="${zigzagAlongPath(trimmed)}" fill="none" stroke="${color}" stroke-width="0.35" stroke-linejoin="round" stroke-linecap="round" marker-end="url(#arrow-${line.color})" />`;
  }

  const d = smoothPath(trimmed);
  const def = defenseStroke(line.type);
  const dash = def?.dash ? ` stroke-dasharray="${def.dash[0]} ${def.dash[1]}"` : line.type === "pass" ? ' stroke-dasharray="1.4 1.1"' : line.type === "shot" ? ' stroke-dasharray="0.05 0.95"' : "";
  const marker = def || line.type === "pass" || line.type === "cut" || line.type === "handoff" || line.type === "shot" ? ` marker-end="url(#arrow-${line.color})"` : "";
  const width = def ? def.width : line.type === "shot" ? 0.6 : line.type === "handoff" ? 0.5 : 0.35;
  const tag = lineTag(line);
  const tagSvg = !tag
    ? ""
    : tag.text === "H"
      ? `<circle cx="${tag.pos.x}" cy="${tag.pos.y}" r="1.25" fill="#fff" stroke="${color}" stroke-width="0.35" /><text x="${tag.pos.x}" y="${tag.pos.y}" text-anchor="middle" dominant-baseline="central" font-size="1.6" font-weight="900" fill="${color}">H</text>`
      : `<text x="${tag.pos.x}" y="${tag.pos.y}" text-anchor="middle" dominant-baseline="central" font-size="1.45" font-weight="900" fill="#fff" stroke="#3b2412" stroke-width="0.35" paint-order="stroke" letter-spacing="0.1">${tag.text}</text>`;

  let screenCap = "";
  if (line.type === "screen") {
    const end = trimmed[trimmed.length - 1];
    const dir = unit(sub(end, trimmed[trimmed.length - 2] ?? trimmed[0]));
    const normal = { x: -dir.y, y: dir.x };
    const capLen = 1.6;
    const a = { x: end.x + normal.x * capLen, y: end.y + normal.y * capLen };
    const b = { x: end.x - normal.x * capLen, y: end.y - normal.y * capLen };
    screenCap = `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${color}" stroke-width="0.4" stroke-linecap="round" />`;
  }

  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"${dash} stroke-linecap="round"${marker} /> ${screenCap}${tagSvg}`;
}

const escapeText = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function labelSvg(l: FrameLabel): string {
  const { w, h } = labelBox(l);
  const sub = l.kind === "sub";
  return `<g><rect x="${r3(l.pos.x - w / 2)}" y="${r3(l.pos.y - h / 2)}" width="${r3(w)}" height="${h}" rx="${h / 2}" fill="${sub ? "#F2B705" : "#111827"}" fill-opacity="${sub ? 1 : 0.82}" stroke="${sub ? "#7c5b00" : "#ffffff55"}" stroke-width="0.2" /><text x="${l.pos.x}" y="${l.pos.y}" text-anchor="middle" dominant-baseline="central" font-size="${LABEL_FONT}" font-weight="800" fill="${sub ? "#1f1500" : "#fff"}">${escapeText(labelCaption(l))}</text></g>`;
}

/** One shared copy in bounds.ts so the PDF, the page preview and this web player all crop a play the same way. */
export const computeExportRegion = computeSheetRegion;

/** The static background layer (markings + arrow defs) for one play's court, scoped to `region`. */
export function courtBackgroundSvg(region: Region): string {
  return `
    <svg viewBox="${region.x} ${region.y} ${region.width} ${region.height}" class="hl-court" style="background:#6b4423">
      ${arrowDefsSvg()}
      ${courtMarkingsSvg()}
      <g class="hl-dynamic"></g>
    </svg>
  `;
}

function playerCircleSvg(id: string, pos: Point, fill: string, stroke: string, numberFill: string): string {
  const r = PLAYER_R;
  return `
    <g>
      <circle cx="${pos.x}" cy="${pos.y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="0.2" />
      <text x="${pos.x}" y="${pos.y}" text-anchor="middle" dominant-baseline="central" font-size="${r * 1.05}" font-weight="800" fill="${numberFill}">${id.slice(1)}</text>
    </g>
  `;
}

function shadeSvg(sh: Shade): string {
  const style = `fill="#fde047" fill-opacity="0.35" stroke="#a16207" stroke-width="0.25" stroke-dasharray="0.9 0.6"`;
  return sh.shape === "circle"
    ? `<ellipse cx="${sh.pos.x}" cy="${sh.pos.y}" rx="${sh.width / 2}" ry="${sh.height / 2}" ${style} />`
    : `<rect x="${sh.pos.x - sh.width / 2}" y="${sh.pos.y - sh.height / 2}" width="${sh.width}" height="${sh.height}" rx="0.4" ${style} />`;
}

function itemSvg(it: CourtItem): string {
  const { x, y } = it.pos;
  if (it.kind === "cone") return `<polygon points="${x},${y - 1.35} ${x + 1.2},${y + 0.95} ${x - 1.2},${y + 0.95}" fill="#f97316" stroke="#7c2d12" stroke-width="0.2" />`;
  if (it.kind === "chair") {
    return `<g><rect x="${x - 1.1}" y="${y - 1}" width="2.2" height="2" rx="0.3" fill="#d1d5db" stroke="#374151" stroke-width="0.2" /><line x1="${x - 1.1}" y1="${y - 1}" x2="${x + 1.1}" y2="${y - 1}" stroke="#374151" stroke-width="0.55" /></g>`;
  }
  if (it.kind === "coach") {
    return `<g><circle cx="${x}" cy="${y}" r="${PLAYER_R}" fill="#ffffff" stroke="#111827" stroke-width="0.3" /><text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="${PLAYER_R * 1.25}" font-weight="800" fill="#111827">C</text></g>`;
  }
  return `<g><rect x="${x - 1.7}" y="${y - 0.85}" width="3.4" height="1.7" rx="0.4" fill="#7c4a1e" stroke="#2b1708" stroke-width="0.2" />${[-1, 0, 1].map((k) => `<circle cx="${x + k}" cy="${y}" r="0.38" fill="#f97316" />`).join("")}</g>`;
}

function inkSvg(points: Point[]): string {
  return `<path d="${smoothPath(points)}" fill="none" stroke="#111827" stroke-width="0.5" stroke-linecap="round" stroke-linejoin="round" />`;
}

/** Shades and items under, then lines, then ink, then offense, then defense, then the ball on top — same paint order as PlayCourt. Rebuilt wholesale each animation tick; cheap enough at this element count, and far simpler than hand-diffing. */
export function dynamicLayerSvg(frame: Frame, resolvedDefense: ResolvedDefender[], ballPos: Point): string {
  const under = (frame.shades ?? []).map(shadeSvg).join("") + (frame.items ?? []).map(itemSvg).join("");
  const lines = frame.lines.map(lineSvg).join("") + (frame.ink ?? []).map((k) => inkSvg(k.points)).join("");
  const offense = frame.offense.map((o) => playerCircleSvg(o.id, o.pos, OFFENSE_FILL, "#450a0a", "#ffffff")).join("");
  const defense = resolvedDefense.map((d) => playerCircleSvg(d.id, d.pos, DEFENSE_FILL, "#0a1120", DEFENSE_NUMBER)).join("");
  const ball = `<circle cx="${ballPos.x}" cy="${ballPos.y}" r="${BALL_R}" fill="${BALL_FILL}" stroke="#7c2d12" stroke-width="0.15" />`;
  const labels = (frame.labels ?? []).map(labelSvg).join("");
  return under + lines + offense + defense + ball + labels;
}
