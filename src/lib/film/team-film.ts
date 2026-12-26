// Everything the film hub, the clip library and the reel builder need about a team's games and their film, loaded once.

import { buildClips, highlightMoments, type Clip, type Moment } from "./clips";
import { filmStatus, type FilmStatus } from "./status";
import { listFilms, type HoopsDb } from "./store";
import type { GameLog, StoredGame } from "../stats/types";

export interface TeamGame {
  id: string;
  opponent: string;
  date: string;
  location: string;
  /** Short label such as "vs Central Alabama". */
  name: string;
  /** Short date such as "Dec 10". */
  dateLabel: string;
  videoId: string | null;
  log: GameLog | null;
  moments: Moment[];
  clips: Clip[];
  status: FilmStatus;
}

export interface TeamFilm {
  games: TeamGame[];
  notReady: boolean;
  error: string | null;
}

const shortDate = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** The stats log that belongs to a game: stored against its id, or the only one logged that day. */
export function logForGame(stored: StoredGame[], gameId: string, date: string): GameLog | null {
  const direct = stored.find((s) => s.gameId === gameId)?.log;
  if (direct) return direct;
  const sameDay = stored.filter((s) => s.log.date === date);
  return sameDay.length === 1 ? sameDay[0].log : null;
}

export async function loadTeamFilm(hoops: HoopsDb, teamId: string, stored: StoredGame[]): Promise<TeamFilm> {
  const [{ data: rows }, films] = await Promise.all([
    hoops.from("games").select("id, opponent, game_date, location").eq("team_id", teamId).order("game_date", { ascending: false }),
    listFilms(hoops, teamId),
  ]);
  const byGame = new Map(films.films.map((f) => [f.gameId, f]));
  const games: TeamGame[] = ((rows ?? []) as { id: string; opponent: string; game_date: string; location: string }[]).map((g) => {
    const film = byGame.get(g.id) ?? null;
    const log = logForGame(stored, g.id, g.game_date);
    const moments = log ? highlightMoments(log) : [];
    return {
      id: g.id,
      opponent: g.opponent,
      date: g.game_date,
      location: g.location,
      name: `${g.location === "away" ? "at" : "vs"} ${g.opponent}`,
      dateLabel: shortDate(g.game_date),
      videoId: film?.videoId ?? null,
      log,
      moments,
      clips: film ? buildClips(moments, film.anchors, film.marks) : [],
      status: filmStatus(!!film, moments, film?.anchors ?? []),
    };
  });
  return { games, notReady: films.notReady, error: films.error };
}
