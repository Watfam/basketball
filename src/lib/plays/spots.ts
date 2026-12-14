/** The spots a coach thinks in — top, wings, elbows, blocks — so a dragged player can click onto one instead of landing a foot off it. */
import { distance, type Point } from "./geometry";
import { COURT_LENGTH } from "./types";

/** At the hoop at the top of the court; the bottom end is the same list mirrored. */
const END_SPOTS: Point[] = [
  { x: 25, y: 32 }, // top of the key
  { x: 44.5, y: 21 }, // wings
  { x: 5.5, y: 21 },
  { x: 47, y: 3.5 }, // corners
  { x: 3, y: 3.5 },
  { x: 19, y: 19 }, // elbows
  { x: 31, y: 19 },
  { x: 19.5, y: 8 }, // blocks
  { x: 30.5, y: 8 },
  { x: 36, y: 27 }, // slots
  { x: 14, y: 27 },
  { x: 25, y: 13 }, // mid post
];

export const SPOTS: Point[] = [...END_SPOTS, ...END_SPOTS.map((p) => ({ x: p.x, y: COURT_LENGTH - p.y }))];

/** The nearest spot within `radius` feet, or the point itself when none is close. */
export function snapToSpot(p: Point, radius = 2.2): Point {
  let best: Point | null = null;
  let bestD = radius;
  for (const s of SPOTS) {
    const d = distance(p, s);
    if (d <= bestD) {
      best = s;
      bestD = d;
    }
  }
  return best ?? p;
}
