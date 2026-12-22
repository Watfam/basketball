import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listDiagramOptions } from "@/lib/plays/diagram-store";
import { PracticePlanForm } from "@/components/practice-plan-form";
import { RunPracticeLink } from "@/components/run-practice-link";
import { parsePracticeMeta, frequentDrillNames, type PracticeBlock as PB } from "@/lib/basketball/practice";
import type { PracticeBlock } from "@/lib/basketball/practice";
import { rosterPlayers } from "@/lib/basketball/roster-labels";
import { PageHeader } from "@/components/ui/page-header";

export default async function EditPracticePlanPage({
  params,
}: {
  params: Promise<{ teamId: string; planId: string }>;
}) {
  const { teamId, planId } = await params;
  const supabase = await createClient();

  // None of these four depend on each other — parallel instead of
  // sequential round trips.
  const [{ data: { user } }, { data: plan }, { data: drills }, { data: pastPlans }, { data: members }, diagrams] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .schema("hoops")
      .from("practice_plans")
      .select("*")
      .eq("id", planId)
      .eq("team_id", teamId)
      .maybeSingle(),
    supabase.schema("hoops").from("drills").select("id, name"),
    supabase.schema("hoops").from("practice_plans").select("blocks").eq("team_id", teamId),
    supabase
      .schema("hoops")
      .from("team_members")
      .select("jersey_number, roster_name, players!player_id(display_name)")
      .eq("team_id", teamId)
      .eq("role", "player"),
    listDiagramOptions(supabase.schema("hoops"), teamId),
  ]);

  if (!user) redirect("/login");
  if (!plan) notFound();

  const quickNames = frequentDrillNames(((pastPlans ?? []).map((p) => p.blocks ?? [])) as PB[][]);

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: `/teams/${teamId}/practice`, label: "Practice Plans" }} width="wide">
        {/* RunPracticeLink (not HeaderLink) so the tap also unlocks audio; same look and tap area as a HeaderLink. */}
        <RunPracticeLink
          href={`/teams/${teamId}/practice/${planId}/run`}
          className="-my-3 inline-flex items-center py-3 text-[11px] font-extrabold uppercase tracking-[0.14em] text-accent transition-colors hover:text-accent-hover"
        >
          Run practice →
        </RunPracticeLink>
      </PageHeader>
      <main data-wide className="mx-auto w-full max-w-md flex-1 px-4 py-5 sm:py-8">
        <PracticePlanForm
          teamId={teamId}
          existing={{
            id: plan.id,
            title: plan.title,
            practice_date: plan.practice_date,
            focus_areas: plan.focus_areas,
            blocks: (plan.blocks ?? []) as PracticeBlock[],
            meta: parsePracticeMeta(plan.meta),
          }}
          roster={rosterPlayers(members)}
          availableDrills={drills ?? []}
          diagrams={diagrams}
          quickNames={quickNames}
        />
      </main>
    </div>
  );
}
