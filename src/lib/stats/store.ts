/** The database work for a team's EasyStats game logs, against any hoops-scoped client. */

import { analyzeGame, type GameAnalysis } from "./game";
import { LogParseError, parseBoxCsv, parsePlayByPlay } from "./parse";
import type { BoxScore, GameLog, StoredGame } from "./types";

export type HoopsDb = { from: (table: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

export const NOT_READY =
  "Game stats need a database update (migration 0037, then seed_0029) that has not been run yet. Run them in the Supabase SQL editor and this page fills in.";

const MISSING = /row-level security|permission denied|relation .*game_stat_logs.* does not exist|could not find the table/i;

export function friendly(message: string): string {
  return MISSING.test(message) ? NOT_READY : message;
}

export type StatsLoad = { status: "ok"; games: StoredGame[] } | { status: "not-ready" } | { status: "error"; message: string };

interface Row {
  id: string;
  game_id: string | null;
  location: "home" | "away" | "neutral" | null;
  log: GameLog;
  box: BoxScore | null;
}

export async function loadStoredGames(hoops: HoopsDb, teamId: string): Promise<StatsLoad> {
  const { data, error } = await hoops
    .from("game_stat_logs")
    .select("id, game_id, location, log, box")
    .eq("team_id", teamId)
    .order("game_date", { ascending: true });
  if (error) return MISSING.test(error.message) ? { status: "not-ready" } : { status: "error", message: error.message };
  const games = ((data ?? []) as Row[])
    .filter((r) => r.log && Array.isArray(r.log.events))
    .map((r) => ({ id: r.id, gameId: r.game_id, location: r.location, log: r.log, box: r.box }));
  return { status: "ok", games };
}

export function analyzeStored(games: StoredGame[]): GameAnalysis[] {
  return games.map((g) => analyzeGame(g.log, { key: g.id, gameId: g.gameId, location: g.location, box: g.box }));
}

export interface ImportInput {
  pbpCsv: string;
  boxCsv?: string | null;
  date?: string | null;
  opponent?: string | null;
  location?: "home" | "away" | "neutral" | null;
}

export type Parsed = { ok: true; log: GameLog; box: BoxScore | null } | { ok: false; error: string };

/** Parse an upload into a normalised log (and box), turning parser failures into a message. */
export function parseUpload(input: ImportInput): Parsed {
  try {
    const log = parsePlayByPlay(input.pbpCsv, { date: input.date ?? null });
    if (input.date) log.date = input.date;
    if (input.opponent?.trim()) log.opponent = input.opponent.trim();
    let box: BoxScore | null = null;
    if (input.boxCsv?.trim()) {
      try {
        box = parseBoxCsv(input.boxCsv);
      } catch {
        box = null;
      }
    }
    return { ok: true, log, box };
  } catch (e) {
    return { ok: false, error: e instanceof LogParseError ? e.message : "That file could not be read as an EasyStats play-by-play CSV." };
  }
}

interface GameRow {
  id: string;
  opponent: string;
  game_date: string;
  team_score: number | null;
  opponent_score: number | null;
}

const dayMs = 86_400_000;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The schedule entry this log belongs to: same opponent, nearest date within two days. */
export function pickGame(games: GameRow[], opponent: string, date: string | null): GameRow | null {
  if (!date) return null;
  const want = norm(opponent);
  const t = Date.parse(date);
  let best: GameRow | null = null;
  let bestGap = Infinity;
  for (const g of games) {
    const n = norm(g.opponent);
    if (!n || !want || (!n.includes(want) && !want.includes(n))) continue;
    const gap = Math.abs(Date.parse(g.game_date) - t) / dayMs;
    if (gap <= 2 && gap < bestGap) {
      best = g;
      bestGap = gap;
    }
  }
  return best;
}

/** A stored log that predates entry times, given them from a fresh parse of the same file. Null when there is nothing to add or the two are not the same game. */
export function withEntryTimes(stored: GameLog | null, fresh: GameLog): GameLog | null {
  if (!stored || !Array.isArray(stored.events)) return null;
  if (stored.events.length === 0 || stored.events.some((e) => typeof e.w === "number")) return null;
  if (stored.events.length !== fresh.events.length || fresh.events.some((e) => typeof e.w !== "number")) return null;
  const same = stored.events.every((e, i) => {
    const f = fresh.events[i];
    return e.k === f.k && e.s === f.s && e.q === f.q && e.c === f.c && e.p === f.p;
  });
  if (!same) return null;
  return { ...stored, events: stored.events.map((e, i) => ({ ...e, w: fresh.events[i].w })) };
}

export async function saveGameLog(
  hoops: HoopsDb,
  teamId: string,
  parsed: { log: GameLog; box: BoxScore | null },
  location: "home" | "away" | "neutral" | null,
): Promise<{ error: string | null; id?: string; linked?: boolean; duplicate?: boolean }> {
  const { log, box } = parsed;
  if (log.esId) {
    const { data: dup, error: dupErr } = await hoops.from("game_stat_logs").select("id, log").eq("team_id", teamId).eq("es_game_id", log.esId).maybeSingle();
    if (dupErr) return { error: friendly(dupErr.message) };
    if (dup) {
      const merged = withEntryTimes(dup.log as GameLog | null, log);
      if (merged) await hoops.from("game_stat_logs").update({ log: merged }).eq("team_id", teamId).eq("id", dup.id);
      return { error: null, id: dup.id as string, duplicate: true };
    }
  }

  const { data: sched } = await hoops
    .from("games")
    .select("id, opponent, game_date, team_score, opponent_score")
    .eq("team_id", teamId);
  const match = pickGame((sched ?? []) as GameRow[], log.opponent, log.date);

  const { data, error } = await hoops
    .from("game_stat_logs")
    .insert({
      team_id: teamId,
      game_id: match?.id ?? null,
      opponent: log.opponent,
      game_date: log.date,
      location,
      es_game_id: log.esId || null,
      log,
      box,
    })
    .select("id")
    .single();
  if (error) return { error: friendly(error.message) };

  if (match && match.team_score === null && match.opponent_score === null) {
    const a = analyzeGame(log, { key: "x", box });
    await hoops.from("games").update({ team_score: a.us, opponent_score: a.opp }).eq("id", match.id);
  }
  return { error: null, id: data.id as string, linked: !!match };
}

export async function deleteGameLog(hoops: HoopsDb, teamId: string, id: string): Promise<{ error: string | null }> {
  const { error } = await hoops.from("game_stat_logs").delete().eq("team_id", teamId).eq("id", id);
  return { error: error ? friendly(error.message) : null };
}
