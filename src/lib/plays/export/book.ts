/**
 * What a printed playbook looks like, decided in one place so the PDF and the on-screen page
 * preview can never disagree about where a page breaks. Pure: it only counts frames and plays.
 */
import type { PlayCategory } from "../category";
import { groupPlaysBySection } from "./groups";

export type BookLayout = "full" | "two" | "sheet";

export type BookOptions = {
  layout: BookLayout;
  cover: boolean;
  philosophy: boolean;
  /** The sentence under each step. */
  notes: boolean;
  /** The coaching points box. */
  keys: boolean;
  /** The one-paragraph description under a play's title. */
  about: boolean;
};

export const DEFAULT_BOOK_OPTIONS: BookOptions = { layout: "full", cover: true, philosophy: true, notes: true, keys: true, about: true };

export const LAYOUT_LABEL: Record<BookLayout, string> = { full: "One per page", two: "Two per page", sheet: "Call sheet" };
export const LAYOUT_HINT: Record<BookLayout, string> = {
  full: "Every step of a play, big enough to teach from.",
  two: "Two plays on a page, up to eight steps each.",
  sheet: "Twelve plays a page, one picture each, to call from the bench.",
};

/** Steps that fit on a one-per-page sheet before the play continues on the next. */
export const FULL_FRAMES_PER_PAGE = 6;
/** Steps a half-page slot can hold (4 across, 2 down). Longer plays take a page of their own. */
export const PAIR_FRAMES_PER_SLOT = 8;
export const SHEET_CARDS_PER_PAGE = 12;

export type PagePlan =
  | { kind: "cover" }
  | { kind: "philosophy" }
  /** Frames [from, to) of one play. `part` of `parts` when a long play runs onto more pages. */
  | { kind: "play"; play: number; from: number; to: number; part: number; parts: number }
  | { kind: "pair"; plays: number[] }
  | { kind: "sheet"; plays: number[] };

/** `frameCounts[i]` is the number of steps in the i-th play, already in printed order. */
export function planPages(frameCounts: number[], o: BookOptions): PagePlan[] {
  const pages: PagePlan[] = [];
  if (o.cover) pages.push({ kind: "cover" });
  if (o.philosophy) pages.push({ kind: "philosophy" });

  const fullPages = (i: number) => {
    const parts = Math.max(1, Math.ceil(frameCounts[i] / FULL_FRAMES_PER_PAGE));
    for (let part = 0; part < parts; part++) {
      pages.push({ kind: "play", play: i, from: part * FULL_FRAMES_PER_PAGE, to: Math.min(frameCounts[i], (part + 1) * FULL_FRAMES_PER_PAGE), part: part + 1, parts });
    }
  };

  if (o.layout === "full") {
    frameCounts.forEach((_, i) => fullPages(i));
  } else if (o.layout === "two") {
    let pending: number | null = null;
    frameCounts.forEach((n, i) => {
      if (n > PAIR_FRAMES_PER_SLOT) {
        if (pending !== null) pages.push({ kind: "pair", plays: [pending] });
        pending = null;
        fullPages(i);
        return;
      }
      if (pending === null) pending = i;
      else {
        pages.push({ kind: "pair", plays: [pending, i] });
        pending = null;
      }
    });
    if (pending !== null) pages.push({ kind: "pair", plays: [pending] });
  } else {
    for (let i = 0; i < frameCounts.length; i += SHEET_CARDS_PER_PAGE) {
      pages.push({ kind: "sheet", plays: frameCounts.slice(i, i + SHEET_CARDS_PER_PAGE).map((_, k) => i + k) });
    }
  }
  return pages;
}

/** The order plays print in: the fixed section order, each section keeping the coach's own order inside it. */
export function bookOrder<T extends { category: PlayCategory }>(plays: T[]): T[] {
  return groupPlaysBySection(plays).flatMap((g) => g.subgroups.flatMap((sg) => sg.plays));
}

/** Swaps a play with its neighbour in printed order, but only when that neighbour is in the same category — sections never mix. Returns the same array when it can't move. */
export function moveWithinCategory<T extends { id: string; category: PlayCategory }>(order: string[], byId: Map<string, T>, id: string, dir: -1 | 1): string[] {
  const me = byId.get(id);
  if (!me) return order;
  const sameCat = order.filter((x) => byId.get(x)?.category === me.category);
  const at = sameCat.indexOf(id);
  const other = sameCat[at + dir];
  if (at < 0 || !other) return order;
  const next = [...order];
  const a = next.indexOf(id);
  const b = next.indexOf(other);
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

const FLAGS = ["cover", "philosophy", "notes", "keys", "about"] as const;

/** Only what differs from the defaults, so a plain link stays short. */
export function bookQuery(o: BookOptions): string {
  const parts: string[] = [];
  if (o.layout !== DEFAULT_BOOK_OPTIONS.layout) parts.push(`layout=${o.layout}`);
  for (const f of FLAGS) if (o[f] !== DEFAULT_BOOK_OPTIONS[f]) parts.push(`${f}=${o[f] ? 1 : 0}`);
  return parts.length ? `&${parts.join("&")}` : "";
}

export function parseBookOptions(get: (key: string) => string | null): BookOptions {
  const layout = get("layout");
  const out: BookOptions = { ...DEFAULT_BOOK_OPTIONS, layout: layout === "two" || layout === "sheet" || layout === "full" ? layout : "full" };
  for (const f of FLAGS) {
    const v = get(f);
    if (v === "0") out[f] = false;
    else if (v === "1") out[f] = true;
  }
  return out;
}
