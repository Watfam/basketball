/** Who the five offensive spots are, for display only: the play itself always stores O1 to O5, so renumbering or relabelling never edits a diagram. */
import type { OffenseId } from "./types";

export type LabelMode = "numbers" | "jersey" | "names";
/** A rostered player a coach can put on a spot. */
export type RosterChoice = { id: string; jersey: string; first: string };
/** Which rostered player stands on each spot. */
export type TokenAssign = Partial<Record<OffenseId, string>>;
/** What to draw on a token: `inside` replaces the number in the circle, `below` is a small caption under it. */
export type TokenLabel = { inside: string; below?: string };
export type TokenLabels = Partial<Record<OffenseId, TokenLabel>>;

export const LABEL_MODES: { mode: LabelMode; name: string }[] = [
  { mode: "numbers", name: "1 to 5" },
  { mode: "jersey", name: "Jersey" },
  { mode: "names", name: "Names" },
];

export function resolveTokenLabels(mode: LabelMode, assign: TokenAssign, roster: RosterChoice[]): TokenLabels {
  if (mode === "numbers") return {};
  const out: TokenLabels = {};
  for (const [spot, rosterId] of Object.entries(assign) as [OffenseId, string | undefined][]) {
    const who = roster.find((r) => r.id === rosterId);
    if (!who) continue;
    if (mode === "jersey" && who.jersey) out[spot] = { inside: who.jersey };
    if (mode === "names" && who.first) out[spot] = { inside: spot.slice(1), below: who.first };
  }
  return out;
}

/** The name or number a coach would say out loud for a spot, for written text. */
export function spokenToken(spot: OffenseId, mode: LabelMode, assign: TokenAssign, roster: RosterChoice[]): string {
  const who = roster.find((r) => r.id === assign[spot]);
  if (mode === "names" && who?.first) return who.first;
  if (mode === "jersey" && who?.jersey) return `#${who.jersey}`;
  return spot;
}

/** Swaps O1 to O5 in a sentence for what the coach chose to see. Defenders (X1 to X5) are left as they are. */
export function applyTokens(text: string, spoken: (spot: OffenseId) => string): string {
  return text.replace(/\bO([1-5])\b/g, (_, n: string) => spoken(`O${n}` as OffenseId));
}
