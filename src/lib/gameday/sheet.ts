import type { Frame } from "@/lib/plays/types";

/** One page holds six plays at a size a coach can read from the bench. */
export const GAMEDAY_MAX_PLAYS = 6;

/** The step worth printing for a play: the one with the most action drawn on it (earliest on a tie). */
export function actionFrameIndex(frames: Frame[]): number {
  let best = 0;
  for (let i = 1; i < frames.length; i++) if (frames[i].lines.length > frames[best].lines.length) best = i;
  return best;
}

/** The most useful opponent players to print: ones with a plan for guarding them first, then anyone with a note, capped. */
export function keyPlayers<T extends { plan: string; tendencies: string; number: string; name: string }>(players: T[], max = 3): T[] {
  const score = (p: T) => (p.plan.trim() ? 2 : 0) + (p.tendencies.trim() ? 1 : 0);
  return players
    .filter((p) => (p.number.trim() || p.name.trim()) && score(p) > 0)
    .map((p, i) => ({ p, i }))
    .sort((a, b) => score(b.p) - score(a.p) || a.i - b.i)
    .slice(0, max)
    .map((x) => x.p);
}

/** Shortens to a whole word with an ellipsis, so a long coaching note never overflows its box on the bench sheet. */
export function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[,;:.\- ]+$/, "")}…`;
}
