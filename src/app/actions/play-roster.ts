"use server";

import { createClient } from "@/lib/supabase/server";
import type { RosterChoice } from "@/lib/plays/tokens";

/** The team's players, as the choices a coach picks from when putting names or jersey numbers on a play. */
export async function listRosterChoicesAction(teamId: string): Promise<RosterChoice[]> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data } = await supabase
    .schema("hoops")
    .from("team_members")
    .select("id, jersey_number, roster_name, players!player_id(display_name)")
    .eq("team_id", teamId)
    .eq("role", "player");
  const rows = (data ?? []).flatMap((r) => {
    const joined = Array.isArray(r.players) ? r.players[0] : r.players;
    const full = (joined?.display_name ?? r.roster_name ?? "").trim();
    if (!full) return [];
    const jersey = r.jersey_number?.trim() ?? "";
    return [{ id: String(r.id), jersey, first: full.split(/\s+/)[0] }];
  });
  return rows.sort((a, b) => {
    const an = a.jersey !== "" && !Number.isNaN(Number(a.jersey)) ? Number(a.jersey) : Infinity;
    const bn = b.jersey !== "" && !Number.isNaN(Number(b.jersey)) ? Number(b.jersey) : Infinity;
    return an === bn ? a.first.localeCompare(b.first) : an - bn;
  });
}
