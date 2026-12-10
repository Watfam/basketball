"use client";

import { useMemo } from "react";
import type { Shot } from "@/lib/stats/game";
import { zoneStats } from "@/lib/stats/shots";
import { HOOP, THREE_R, ZONES, isBeyondArc, zoneOf, type ZoneId } from "@/lib/stats/zones";

/**
 * Feet of floor shown, measured out from the baseline. Shots almost never come from farther out.
 * Laid out the way EasyStats draws it: basket at the top, baseline along the top edge, x running left to right.
 * Flipping only the vertical would mirror the court, so that stays untouched.
 */
export const VISIBLE = 37;
const CELL = 0.25;

/** One path per zone: every quarter-foot cell whose centre falls in it, merged into row runs. */
let zonePaths: Record<ZoneId, string> | null = null;
export function getZonePaths(): Record<ZoneId, string> {
  if (zonePaths) return zonePaths;
  const out = Object.fromEntries(ZONES.map((z) => [z.id, ""])) as Record<ZoneId, string>;
  for (let y = 0; y < VISIBLE; y += CELL) {
    let runZone: ZoneId | null = null;
    let runStart = 0;
    const flush = (end: number) => {
      if (runZone) out[runZone] += `M${runStart},${y}h${end - runStart}v${CELL}h${-(end - runStart)}z`;
    };
    for (let x = 0; x < 50; x += CELL) {
      const z = zoneOf(x + CELL / 2, y + CELL / 2, isBeyondArc(x + CELL / 2, y + CELL / 2));
      if (z !== runZone) {
        flush(x);
        runZone = z;
        runStart = x;
      }
    }
    flush(50);
  }
  zonePaths = out;
  return out;
}

/** FG% to a colour: cold blue under 25%, grey near 35%, hot orange from 50%. */
export function heatColor(p: number): string {
  const t = Math.max(0, Math.min(1, (p - 0.2) / 0.35));
  const hue = 215 - t * 200; // blue → orange-red
  const sat = 30 + Math.abs(t - 0.45) * 90;
  return `hsl(${hue.toFixed(0)} ${Math.min(85, sat).toFixed(0)}% 52%)`;
}

const line = { fill: "none", stroke: "var(--line-strong)", strokeWidth: 0.28, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function CourtLines() {
  return (
    <g>
      <path d={`M0,${VISIBLE}V0H50V${VISIBLE}`} {...line} />
      <rect x={19} y={0} width={12} height={19} {...line} />
      <path d="M19,19A6,6 0 0 0 31,19" {...line} />
      <path d="M19,19A6,6 0 0 1 31,19" {...line} strokeDasharray="1 1" />
      <path d={`M${HOOP.x - THREE_R},0V${HOOP.y}A${THREE_R},${THREE_R} 0 0 0 ${HOOP.x + THREE_R},${HOOP.y}V0`} {...line} />
      <path d="M22,4H28" {...line} strokeWidth={0.5} />
      <path d="M25,4V4.5" {...line} />
      <circle cx={HOOP.x} cy={HOOP.y} r={0.75} {...line} />
    </g>
  );
}

export type ChartView = "dots" | "heat";

/** The half-court. "dots" plots every shot; "heat" colours each zone by how often it went in. */
export function ShotChart({
  shots,
  view,
  label,
  selectedZones,
  onZone,
}: {
  shots: Shot[];
  view: ChartView;
  label?: (s: Shot) => string;
  selectedZones?: ZoneId[] | null;
  onZone?: (z: ZoneId) => void;
}) {
  const stats = useMemo(() => zoneStats(shots), [shots]);
  const paths = getZonePaths();
  const selected = new Set(selectedZones ?? []);
  const empty = shots.length === 0;

  return (
    <svg viewBox={`-1 -1 52 ${VISIBLE + 2}`} className="block w-full select-none rounded-xl bg-raised" role="img" aria-label={`Shot chart, ${shots.length} shots`}>
      {view === "heat" &&
        ZONES.map((z) => {
          const s = stats.find((x) => x.id === z.id)!;
          const hasData = s.att > 0;
          return (
            <path
              key={z.id}
              d={paths[z.id]}
              fill={hasData ? heatColor(s.pct ?? 0) : "var(--line-strong)"}
              fillOpacity={hasData ? 0.28 + 0.5 * Math.min(1, s.att / 8) : 0.2}
              stroke={selected.has(z.id) ? "var(--accent)" : "none"}
              strokeWidth={0.5}
              style={onZone ? { cursor: "pointer" } : undefined}
              onClick={onZone ? () => onZone(z.id) : undefined}
            >
              <title>{`${z.label}: ${s.made}/${s.att}`}</title>
            </path>
          );
        })}
      <CourtLines />
      {view === "heat" &&
        ZONES.map((z) => {
          const s = stats.find((x) => x.id === z.id)!;
          if (!s.att) return null;
          const at = z.id === "rim" ? { x: 25, y: 8.9 } : z.id === "paint" ? { x: 25, y: 15 } : z.at;
          return (
            <g key={z.id} pointerEvents="none" textAnchor="middle" style={{ fill: "var(--foreground)" }}>
              <text x={at.x} y={at.y + 0.6} fontSize={2.5} fontWeight={800}>
                {Math.round((s.pct ?? 0) * 100)}%
              </text>
              <text x={at.x} y={at.y + 2.7} fontSize={1.7} fontWeight={600} style={{ fill: "var(--foreground-dim)" }}>
                {s.made}/{s.att}
              </text>
            </g>
          );
        })}
      {view === "dots" &&
        shots.map((s, i) =>
          s.made ? (
            <circle key={i} cx={s.x} cy={s.y} r={0.95} style={{ fill: "var(--data-positive)", stroke: "var(--surface)" }} strokeWidth={0.2} fillOpacity={0.92}>
              {label && <title>{label(s)}</title>}
            </circle>
          ) : (
            <path key={i} d={`M${s.x - 0.75},${s.y - 0.75}l1.5,1.5m0,-1.5l-1.5,1.5`} style={{ stroke: "var(--danger)" }} strokeWidth={0.45} strokeLinecap="round" opacity={0.85}>
              {label && <title>{label(s)}</title>}
            </path>
          ),
        )}
      {empty && (
        <text x={25} y={18} textAnchor="middle" fontSize={2.2} fontWeight={700} style={{ fill: "var(--foreground-mute)" }}>
          No shots match these filters
        </text>
      )}
    </svg>
  );
}
