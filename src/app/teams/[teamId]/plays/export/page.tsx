import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { PlaybookExportPicker } from "@/components/plays/playbook-export-picker";
import { LIBRARY_PLAYS } from "@/lib/plays/library";
import { getMasterOverridesAll, getPlayEditsForTeam } from "@/lib/plays/play-edits-store";
import { mergeLibraryWithEdits } from "@/lib/plays/merge-edits";
import { getTeamPlayOrder } from "@/lib/plays/play-order-store";
import { applyPlayOrder } from "@/lib/plays/play-order";
import { getTeamStarred } from "@/lib/plays/starred-store";
import { getTeamHidden } from "@/lib/plays/hidden-store";
import { getDeletedLibraryIds } from "@/lib/plays/library-deletes-store";
import { listCustomPlays, toLibraryPlay } from "@/lib/plays/custom-play-store";
import { TEAM_BRANDING } from "@/lib/plays/export/branding";

export default async function PlaybookExportPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const supabase = await createClient();

  const [{ data: { user } }, { data: team }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.schema("hoops").from("teams").select("id, name, owner_id").eq("id", teamId).maybeSingle(),
  ]);

  if (!user) redirect("/login");
  if (!team) notFound();

  const hoops = supabase.schema("hoops");
  let canExport = team.owner_id === user.id;
  if (!canExport) {
    const { data: membership } = await hoops.from("team_members").select("role").eq("team_id", teamId).eq("user_id", user.id).maybeSingle();
    canExport = membership?.role === "coach" || membership?.role === "assistant_coach";
  }
  if (!canExport) redirect(`/teams/${teamId}/plays`);

  const [masters, edits, playOrder, starred, hidden, deleted, customRows, { data: notes }] = await Promise.all([
    getMasterOverridesAll(hoops),
    getPlayEditsForTeam(hoops, teamId),
    getTeamPlayOrder(hoops, teamId),
    getTeamStarred(hoops, teamId),
    getTeamHidden(hoops, teamId),
    getDeletedLibraryIds(hoops),
    listCustomPlays(hoops, teamId),
    hoops.from("scouting_notes").select("id, opponent_name").eq("team_id", teamId).order("created_at", { ascending: false }),
  ]);
  const hiddenSet = new Set(hidden);
  const deletedSet = new Set(deleted);
  const plays = [
    ...applyPlayOrder(mergeLibraryWithEdits(LIBRARY_PLAYS, masters, edits), playOrder).filter((p) => !hiddenSet.has(p.id) && !deletedSet.has(p.id)),
    ...customRows.map(toLibraryPlay),
  ];

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: `/teams/${teamId}/plays`, label: "Playbook" }} />

      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-5 sm:py-8">
        <h1 className="mb-4 font-display text-3xl uppercase leading-none tracking-wide text-foreground">Share Playbook</h1>
        <PlaybookExportPicker teamId={teamId} teamName={TEAM_BRANDING.name} plays={plays} starred={starred} scoutNotes={(notes ?? []).map((n) => ({ id: n.id, opponent: n.opponent_name }))} />
      </main>
    </div>
  );
}
