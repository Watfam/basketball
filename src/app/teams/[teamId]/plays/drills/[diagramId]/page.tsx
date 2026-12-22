import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PlayViewer } from "@/components/plays/play-viewer";
import { drillMeta } from "@/components/plays/drill-browser";
import { getDiagram } from "@/lib/plays/diagram-store";

export default async function DrillViewPage({ params }: { params: Promise<{ teamId: string; diagramId: string }> }) {
  const { teamId, diagramId } = await params;
  const supabase = await createClient();
  const hoops = supabase.schema("hoops");

  const [{ data: { user } }, { data: team }, diagram] = await Promise.all([
    supabase.auth.getUser(),
    hoops.from("teams").select("owner_id").eq("id", teamId).maybeSingle(),
    getDiagram(hoops, teamId, diagramId),
  ]);
  if (!user) redirect("/login");
  if (!diagram) notFound();

  let canEdit = team?.owner_id === user.id;
  if (!canEdit) {
    const { data: membership } = await hoops.from("team_members").select("role").eq("team_id", teamId).eq("user_id", user.id).maybeSingle();
    canEdit = membership?.role === "coach" || membership?.role === "assistant_coach";
  }

  const play = {
    id: diagram.id,
    name: diagram.name,
    vs: [drillMeta(diagram), diagram.tags.join(", ")].filter(Boolean).join(" · "),
    about: diagram.about,
    keys: diagram.keys,
    frames: diagram.frames,
  };

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-5 sm:py-8">
        <PlayViewer
          play={play}
          teamId={teamId}
          canEdit={canEdit}
          editHref={`/teams/${teamId}/plays/designer?diagram=${diagram.id}`}
          back={{ href: `/teams/${teamId}/plays/drills`, label: "Drills" }}
          halfCourt={diagram.court === "half"}
        />
      </main>
    </div>
  );
}
