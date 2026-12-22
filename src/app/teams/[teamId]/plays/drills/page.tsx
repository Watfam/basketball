import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { ButtonLink } from "@/components/ui/button";
import { DrillBrowser } from "@/components/plays/drill-browser";
import { listDiagrams } from "@/lib/plays/diagram-store";

export default async function DrillsPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const supabase = await createClient();
  const hoops = supabase.schema("hoops");

  const [{ data: { user } }, { data: team }] = await Promise.all([
    supabase.auth.getUser(),
    hoops.from("teams").select("id, name, owner_id").eq("id", teamId).maybeSingle(),
  ]);
  if (!user) redirect("/login");
  if (!team) notFound();

  let canEdit = team.owner_id === user.id;
  if (!canEdit) {
    const { data: membership } = await hoops.from("team_members").select("role").eq("team_id", teamId).eq("user_id", user.id).maybeSingle();
    canEdit = membership?.role === "coach" || membership?.role === "assistant_coach";
  }

  const drills = await listDiagrams(hoops, teamId);

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: `/teams/${teamId}/plays`, label: "Playbook" }} width="wide">
        {canEdit && (
          <ButtonLink href={`/teams/${teamId}/plays/designer?kind=board`} variant="secondary" size="sm">
            New diagram
          </ButtonLink>
        )}
        {canEdit && (
          <ButtonLink href={`/teams/${teamId}/plays/designer?kind=drill`} size="sm">
            New drill
          </ButtonLink>
        )}
      </PageHeader>
      <main data-wide className="mx-auto w-full max-w-md flex-1 space-y-4 px-4 py-5 sm:py-8">
        <h1 className="font-display text-3xl uppercase leading-none tracking-wide text-foreground">Drills</h1>
        <DrillBrowser teamId={teamId} drills={drills} />
      </main>
    </div>
  );
}
