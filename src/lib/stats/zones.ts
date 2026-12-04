// Court geometry for shot charts. Half-court frame, feet: x 0-50 across, y 0 at the baseline.
// The basket sits at (25, 5.25); the high-school three-point line is a 19'9" arc around it.

export const HOOP = { x: 25, y: 5.25 } as const;
export const THREE_R = 19.75;
export const COURT_W = 50;
export const COURT_L = 47;

export type ZoneId =
  | "rim"
  | "paint"
  | "mid-l"
  | "mid-c"
  | "mid-r"
  | "c3-l"
  | "w3-l"
  | "t3"
  | "w3-r"
  | "c3-r";

export interface ZoneInfo {
  id: ZoneId;
  label: string;
  three: boolean;
  /** Where to print this zone's label on the chart. */
  at: { x: number; y: number };
}

export const ZONES: ZoneInfo[] = [
  { id: "rim", label: "At the rim", three: false, at: { x: 25, y: 5.25 } },
  { id: "paint", label: "Paint", three: false, at: { x: 25, y: 12.5 } },
  { id: "mid-l", label: "Mid left", three: false, at: { x: 11.5, y: 8.5 } },
  { id: "mid-c", label: "Mid top", three: false, at: { x: 25, y: 23 } },
  { id: "mid-r", label: "Mid right", three: false, at: { x: 38.5, y: 8.5 } },
  { id: "c3-l", label: "Corner 3 left", three: true, at: { x: 2.8, y: 6 } },
  { id: "w3-l", label: "Wing 3 left", three: true, at: { x: 8, y: 22 } },
  { id: "t3", label: "Top 3", three: true, at: { x: 25, y: 31.5 } },
  { id: "w3-r", label: "Wing 3 right", three: true, at: { x: 42, y: 22 } },
  { id: "c3-r", label: "Corner 3 right", three: true, at: { x: 47.2, y: 6 } },
];

export const ZONE_BY_ID: Record<ZoneId, ZoneInfo> = Object.fromEntries(ZONES.map((z) => [z.id, z])) as Record<ZoneId, ZoneInfo>;

export function distFromHoop(x: number, y: number): number {
  return Math.hypot(x - HOOP.x, y - HOOP.y);
}

/** True when a spot is beyond the three-point line (arc, then straight lines down to the baseline). */
export function isBeyondArc(x: number, y: number): boolean {
  return y <= HOOP.y ? Math.abs(x - HOOP.x) >= THREE_R : distFromHoop(x, y) >= THREE_R;
}

export function zoneOf(x: number, y: number, three: boolean): ZoneId {
  const dx = x - HOOP.x;
  const dy = y - HOOP.y;
  const dist = Math.hypot(dx, dy);
  const angle = (Math.atan2(Math.abs(dx), dy) * 180) / Math.PI; // 0 = straight up the floor, 90 = along the baseline line
  const left = dx < 0;
  if (three) {
    if (angle >= 72) return left ? "c3-l" : "c3-r";
    if (angle >= 30) return left ? "w3-l" : "w3-r";
    return "t3";
  }
  if (dist < 4.5) return "rim";
  if (x >= 19 && x <= 31 && y <= 19) return "paint";
  if (angle < 35 && dy > 0) return "mid-c";
  return left ? "mid-l" : "mid-r";
}
