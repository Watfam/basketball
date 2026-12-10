import type { CSSProperties } from "react";
import type { GameAnalysis, StatLine } from "@/lib/stats/game";

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const sg = (n: number) => (n > 0 ? `+${n}` : String(n));
export const r1 = (x: number) => Math.round(x * 10) / 10;
export const c1 = (x: number) => {
  const r = r1(x);
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
};
export const sg1 = (x: number) => {
  const r = r1(x);
  return (r > 0 ? "+" : "") + (Number.isInteger(r) ? String(r) : r.toFixed(1));
};
export const pc = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");
export const mins = (sec: number | null | undefined) => {
  if (!sec) return "–";
  const r = Math.round(sec);
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`;
};
export const tone = (v: number | null | undefined) => (v === null || v === undefined ? "" : v > 0 ? "pos" : v < 0 ? "neg" : "");
export const side = (g: Pick<GameAnalysis, "location">) => (g.location === "away" ? "at" : "vs");
export const firstWord = (s: string) => s.split(" ")[0];

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dlabel = (iso: string | null) => {
  if (!iso) return "No date";
  const [, m, d] = iso.split("-");
  return `${MON[+m - 1]} ${+d}`;
};

/** Heat colour for a margin: neutral at 0, full green or red at ±scale. Built from the page tokens. */
export function tintColor(v: number, scale: number): string {
  const t = clamp(v / scale, -1, 1);
  return `color-mix(in srgb, ${t >= 0 ? "var(--good)" : "var(--bad)"} ${Math.round(Math.abs(t) * 100)}%, var(--neutral))`;
}

export function tint(v: number, scale: number): CSSProperties {
  return { background: tintColor(v, scale), color: Math.abs(clamp(v / scale, -1, 1)) >= 0.6 ? "var(--surface)" : "var(--ink)" };
}

/** The margin through a game, sampled evenly, for the area spark. */
export function marginTrace(flow: GameAnalysis["flow"], n = 48): number[] {
  if (flow.length === 0) return [0, 0];
  const out: number[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    while (j < flow.length - 1 && flow[j + 1].t <= t) j++;
    out.push(flow[j].us - flow[j].opp);
  }
  return out;
}

export const teamLine = (t: StatLine) => `${t.fgm}-${t.fga} FG · ${t.tpm}-${t.tpa} 3P · ${t.ftm}-${t.fta} FT`;
