import { TeamShell } from "@/components/team-shell";
import { RememberProfile } from "@/components/remember-profile";
import { createClient } from "@/lib/supabase/server";

/**
 * Wraps every team screen in the team frame — bottom bar on a phone, sidebar on a tablet. Lives at
 * the [teamId] segment so /teams/new (creating a team, which has no team to navigate yet) never
 * gets one. The frame hides itself on Run Practice and the play designer — see TeamShell.
 */
export default async function TeamLayout({
  children,
  params,
}: LayoutProps<"/teams/[teamId]">) {
  const { teamId } = await params;
  const supabase = await createClient();
  const { data: team } = await supabase.schema("hoops").from("teams").select("name").eq("id", teamId).maybeSingle();

  return (
    <TeamShell teamId={teamId} teamName={team?.name ?? "Team"}>
      {/* Opening a team makes the coach the active profile on this phone. */}
      <RememberProfile profile={{ kind: "coach", teamId }} />
      {children}
    </TeamShell>
  );
}
