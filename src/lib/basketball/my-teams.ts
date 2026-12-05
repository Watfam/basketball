import type { SupabaseClient } from "@supabase/supabase-js";

export type MyTeam = { id: string; name: string };

/** Every team this login coaches: the ones they own, then the ones they were invited onto as a coach. */
export async function myTeams(supabase: SupabaseClient, userId: string): Promise<MyTeam[]> {
  const hoops = supabase.schema("hoops");
  const [{ data: owned }, { data: memberships }] = await Promise.all([
    hoops.from("teams").select("id, name, created_at").eq("owner_id", userId),
    hoops.from("team_members").select("team_id").eq("user_id", userId).in("role", ["coach", "assistant_coach"]),
  ]);
  const have = new Set((owned ?? []).map((t) => t.id as string));
  const extra = [...new Set((memberships ?? []).map((m) => m.team_id as string))].filter((id) => !have.has(id));
  const { data: joined } = extra.length ? await hoops.from("teams").select("id, name, created_at").in("id", extra) : { data: [] };
  return [...(owned ?? []), ...(joined ?? [])]
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    .map((t) => ({ id: t.id as string, name: t.name as string }));
}
