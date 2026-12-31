import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { ButtonLink } from "@/components/ui/button";
import { PlaybookBrowser } from "@/components/plays/playbook-browser";
import { LIBRARY_PLAYS } from "@/lib/plays/library";
import { getMasterOverridesAll, getPlayEditsForTeam } from "@/lib/plays/play-edits-store";
import { mergeLibraryWithEdits } from "@/lib/plays/merge-edits";
import { getTeamPlayOrder } from "@/lib/plays/play-order-store";
import { applyPlayOrder } from "@/lib/plays/play-order";
import { getTeamStarred } from "@/lib/plays/starred-store";
import { getTeamHidden } from "@/lib/plays/hidden-store";
import { getDeletedLibraryIds } from "@/lib/plays/library-deletes-store";
import { listCustomPlays, toLibraryPlay } from "@/lib/plays/custom-play-store";

export default async function PlaybookPage({ params }: { params: Promise<{ teamId: string }> }) {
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

  const [masters, edits, playOrder, starred, hidden, deleted, customRows] = await Promise.all([
    getMasterOverridesAll(hoops),
    getPlayEditsForTeam(hoops, teamId),
    getTeamPlayOrder(hoops, teamId),
    getTeamStarred(hoops, teamId),
    getTeamHidden(hoops, teamId),
    getDeletedLibraryIds(hoops),
    listCustomPlays(hoops, teamId),
  ]);
  const ordered = applyPlayOrder(mergeLibraryWithEdits(LIBRARY_PLAYS, masters, edits), playOrder);
  const hiddenSet = new Set(hidden);
  const deletedSet = new Set(deleted);
  const plays = ordered.filter((p) => !hiddenSet.has(p.id) && !deletedSet.has(p.id));
  const custom = customRows.map(toLibraryPlay);
  const customPlays = custom.filter((p) => !hiddenSet.has(p.id));
  const hiddenPlays = [...ordered.filter((p) => hiddenSet.has(p.id) && !deletedSet.has(p.id)), ...custom.filter((p) => hiddenSet.has(p.id))];

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: `/teams/${teamId}`, label: team.name }} width="wide">
        <ButtonLink href={`/teams/${teamId}/plays/drills`} variant="secondary" size="sm">
          Drills
        </ButtonLink>
        {canExport && (
          <ButtonLink href={`/teams/${teamId}/plays/philosophy`} variant="secondary" size="sm">
            Philosophy
          </ButtonLink>
        )}
        {canExport && (
          <ButtonLink href={`/teams/${teamId}/plays/export`} size="sm">
            Share
          </ButtonLink>
        )}
      </PageHeader>

      <main data-wide className="mx-auto w-full max-w-md flex-1 space-y-4 px-4 py-5 sm:py-8">
        <h1 className="font-display text-3xl uppercase leading-none tracking-wide text-foreground">Playbook</h1>
        <Suspense fallback={null}>
          <PlaybookBrowser teamId={teamId} plays={plays} canReorder={canExport} initialStarred={starred} hiddenPlays={hiddenPlays} customPlays={customPlays} />
        </Suspense>
      </main>
    </div>
  );
}
