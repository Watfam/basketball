import type { GameAnalysis } from "./game";

/** Which games a `games=a,b` search param picks. Unknown keys are dropped; an empty result means every game. */
export function parseGameKeys(raw: string | undefined, games: GameAnalysis[]): string[] {
  if (!raw) return [];
  const asked = new Set(raw.split(",").map((k) => k.trim()).filter(Boolean));
  const keys = games.filter((g) => asked.has(g.key)).map((g) => g.key);
  return keys.length === games.length ? [] : keys;
}

export function scopeGames(games: GameAnalysis[], keys: string[]): GameAnalysis[] {
  if (keys.length === 0) return games;
  const set = new Set(keys);
  return games.filter((g) => set.has(g.key));
}
