/** Whiteboard pieces for drills: equipment, shaded areas and marker strokes. Pure: frames in, frames out. */
import { distance, type Point } from "./geometry";
import { COURT_LENGTH, COURT_WIDTH, type CourtItem, type CourtItemKind, type Frame, type InkStroke, type LineColor, type Shade } from "./types";

export const ITEM_NAME: Record<CourtItemKind, string> = { cone: "cone", chair: "chair", coach: "coach", ball: "ball rack" };
const ITEM_PLURAL: Record<CourtItemKind, string> = { cone: "cones", chair: "chairs", coach: "coaches", ball: "ball racks" };

const ITEM_REACH_FT = 2.2;
const INK_REACH_FT = 1.6;
const MIN_SHADE_FT = 3;

const clampPt = (p: Point): Point => ({ x: Math.max(0, Math.min(COURT_WIDTH, p.x)), y: Math.max(0, Math.min(COURT_LENGTH, p.y)) });

let counter = 0;
const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

export function addItem(frame: Frame, kind: CourtItemKind, at: Point): Frame {
  const item: CourtItem = { id: newId("i"), kind, pos: clampPt(at) };
  return { ...frame, items: [...(frame.items ?? []), item] };
}

export function moveItem(frame: Frame, id: string, to: Point): Frame {
  if (!frame.items?.some((i) => i.id === id)) return frame;
  return { ...frame, items: frame.items.map((i) => (i.id === id ? { ...i, pos: clampPt(to) } : i)) };
}

export function removeItem(frame: Frame, id: string): Frame {
  if (!frame.items?.some((i) => i.id === id)) return frame;
  const items = frame.items.filter((i) => i.id !== id);
  return { ...frame, items: items.length ? items : undefined };
}

/** The piece of equipment under a point, nearest first. */
export function itemAt(frame: Frame, p: Point, reach = ITEM_REACH_FT): CourtItem | undefined {
  let best: { item: CourtItem; d: number } | undefined;
  for (const item of frame.items ?? []) {
    const d = distance(p, item.pos);
    if (d <= reach && (!best || d < best.d)) best = { item, d };
  }
  return best?.item;
}

/** A shade from two dragged corners; the shape decides whether it fills the box or the ellipse inside it. Too small a drag makes nothing. */
export function shadeFromDrag(shape: Shade["shape"], a: Point, b: Point): Shade | undefined {
  const p = clampPt(a);
  const q = clampPt(b);
  const width = Math.abs(q.x - p.x);
  const height = Math.abs(q.y - p.y);
  if (width < MIN_SHADE_FT || height < MIN_SHADE_FT) return undefined;
  return { id: newId("s"), shape, pos: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, width, height };
}

export function addShade(frame: Frame, shade: Shade): Frame {
  return { ...frame, shades: [...(frame.shades ?? []), shade] };
}

export function shadeAt(frame: Frame, p: Point): Shade | undefined {
  const hits = (frame.shades ?? []).filter((s) => {
    const dx = (p.x - s.pos.x) / (s.width / 2);
    const dy = (p.y - s.pos.y) / (s.height / 2);
    return s.shape === "circle" ? dx * dx + dy * dy <= 1 : Math.abs(dx) <= 1 && Math.abs(dy) <= 1;
  });
  // Smallest wins so a zone drawn inside a bigger one stays reachable.
  return hits.sort((a, b) => a.width * a.height - b.width * b.height)[0];
}

export function removeShade(frame: Frame, id: string): Frame {
  if (!frame.shades?.some((s) => s.id === id)) return frame;
  const shades = frame.shades.filter((s) => s.id !== id);
  return { ...frame, shades: shades.length ? shades : undefined };
}

export function addInk(frame: Frame, color: LineColor, points: Point[]): Frame {
  if (points.length < 2) return frame;
  const stroke: InkStroke = { id: newId("k"), color, points: points.map(clampPt) };
  return { ...frame, ink: [...(frame.ink ?? []), stroke] };
}

/** The marker stroke passing within reach of a point. */
export function inkAt(frame: Frame, p: Point, reach = INK_REACH_FT): InkStroke | undefined {
  let best: { stroke: InkStroke; d: number } | undefined;
  for (const stroke of frame.ink ?? []) {
    for (const q of stroke.points) {
      const d = distance(p, q);
      if (d <= reach && (!best || d < best.d)) best = { stroke, d };
    }
  }
  return best?.stroke;
}

export function removeInk(frame: Frame, id: string): Frame {
  if (!frame.ink?.some((k) => k.id === id)) return frame;
  const ink = frame.ink.filter((k) => k.id !== id);
  return { ...frame, ink: ink.length ? ink : undefined };
}

/** What a drill needs set out, counted across the whole drill: "4 cones, 2 chairs". Takes the most of each at any one step. */
export function equipmentSummary(frames: Frame[]): string {
  const most = new Map<CourtItemKind, number>();
  for (const f of frames) {
    const here = new Map<CourtItemKind, number>();
    for (const i of f.items ?? []) here.set(i.kind, (here.get(i.kind) ?? 0) + 1);
    for (const [k, n] of here) if (n > (most.get(k) ?? 0)) most.set(k, n);
  }
  const order: CourtItemKind[] = ["cone", "chair", "ball", "coach"];
  return order
    .filter((k) => most.has(k))
    .map((k) => {
      const n = most.get(k)!;
      return `${n} ${n === 1 ? ITEM_NAME[k] : ITEM_PLURAL[k]}`;
    })
    .join(", ");
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Applies an edit to one step, then carries any change to its equipment and shading forward onto the
 * steps after it that still matched it before the edit, stopping at the first step that was set up
 * differently on purpose. Marker strokes stay on their own step.
 */
export function applyBoardEdit(frames: Frame[], index: number, fn: (f: Frame) => Frame): Frame[] {
  const before = frames[index];
  if (!before) return frames;
  const after = fn(before);
  const out = frames.map((f, i) => (i === index ? after : f));
  let prevBefore = before;
  let prevAfter = after;
  for (let i = index + 1; i < frames.length; i++) {
    const f = frames[i];
    if (!same(f.items, prevBefore.items) || !same(f.shades, prevBefore.shades)) break;
    out[i] = { ...f, items: prevAfter.items, shades: prevAfter.shades };
    prevBefore = f;
    prevAfter = out[i];
  }
  return out;
}
