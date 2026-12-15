import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rosterDisplayName, sortRoster, type RosterMember } from "@/lib/basketball/team";
import { analyzeSeason, type SeasonAnalysis } from "./season";
import type { GameAnalysis } from "./game";
import type { RosterEntry } from "./roster-match";
import { analyzeStored, loadStoredGames, type StatsLoad } from "./store";
import type { StoredGame } from "./types";

export interface TeamStats {
  teamId: string;
  teamName: string;
  load: StatsLoad;
  stored: StoredGame[];
  analyses: GameAnalysis[];
  season: SeasonAnalysis;
}

/** Signed-in coach's view of a team's game stats. Redirects to login, 404s on an unknown team. */
export async function loadTeamStats(teamId: string): Promise<TeamStats> {
  const supabase = await createClient();
  const [{ data: { user } }, { data: team, error: teamError }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.schema("hoops").from("teams").select("id, name").eq("id", teamId).maybeSingle(),
  ]);
  if (!user) redirect("/login");
  // A failed lookup is not a missing team; surface it instead of showing a misleading "nothing at this address".
  if (teamError) throw new Error(`Could not load the team: ${teamError.message}`);
  if (!team) notFound();

  const load = await loadStoredGames(supabase.schema("hoops"), teamId);
  const stored = load.status === "ok" ? load.games : [];
  const analyses = analyzeStored(stored);
  return { teamId, teamName: team.name as string, load, stored, analyses, season: analyzeSeason(analyses) };
}

/** The team's roster, shaped for matching against the players in a game log. */
export async function loadRosterEntries(teamId: string): Promise<RosterEntry[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .schema("hoops")
    .from("team_members")
    .select("id, role, jersey_number, player_id, roster_name, roster_position, roster_linked_player_id, players!player_id(id, display_name, primary_position)")
    .eq("team_id", teamId)
    .eq("role", "player");
  return sortRoster((data ?? []) as unknown as RosterMember[]).map((m) => ({ id: m.id, name: rosterDisplayName(m), jersey: m.jersey_number }));
}
