import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PlayViewer } from "@/components/plays/play-viewer";
import { LIBRARY_PLAYS } from "@/lib/plays/library";
import { getMasterOverride, getPlayEdit } from "@/lib/plays/play-edits-store";
import { getDeletedLibraryIds } from "@/lib/plays/library-deletes-store";
import { getCustomPlay, toLibraryPlay } from "@/lib/plays/custom-play-store";
import { resolvePlay } from "@/lib/plays/merge-edits";

export default async function PlayViewPage({ params }: { params: Promise<{ teamId: string; playId: string }> }) {
  const { teamId, playId } = await params;
  const supabase = await createClient();
  const hoops = supabase.schema("hoops");

  const basePlay = LIBRARY_PLAYS.find((p) => p.id === playId);
  if (basePlay && (await getDeletedLibraryIds(hoops)).includes(playId)) {
    notFound();
  }

  // Not a library play — it may be one of this team's own, built from scratch (migration 0049).
  if (!basePlay) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect("/login");
    const custom = await getCustomPlay(hoops, teamId, playId);
    if (!custom) notFound();

    const { data: team } = await hoops.from("teams").select("owner_id").eq("id", teamId).maybeSingle();
    let canEdit = team?.owner_id === user.id;
    if (!canEdit) {
      const { data: membership } = await hoops.from("team_members").select("role").eq("team_id", teamId).eq("user_id", user.id).maybeSingle();
      canEdit = membership?.role === "coach" || membership?.role === "assistant_coach";
    }

    return (
      <div className="flex flex-1 flex-col">
        <main className="mx-auto w-full max-w-lg flex-1 px-4 py-5 sm:py-8">
          <PlayViewer play={toLibraryPlay(custom)} teamId={teamId} canEdit={canEdit} editHref={`/teams/${teamId}/plays/designer?custom=${playId}`} />
        </main>
      </div>
    );
  }

  const [{ data: { user } }, { data: team }, master, edit] = await Promise.all([
    supabase.auth.getUser(),
    hoops.from("teams").select("owner_id").eq("id", teamId).maybeSingle(),
    getMasterOverride(hoops, playId),
    getPlayEdit(hoops, teamId, playId),
  ]);

  if (!user) redirect("/login");

  let canEdit = team?.owner_id === user.id;
  if (!canEdit) {
    const { data: membership } = await hoops
      .from("team_members")
      .select("role")
      .eq("team_id", teamId)
      .eq("user_id", user.id)
      .maybeSingle();
    canEdit = membership?.role === "coach" || membership?.role === "assistant_coach";
  }

  const play = resolvePlay(basePlay, master, edit);

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-5 sm:py-8">
        <PlayViewer play={play} teamId={teamId} canEdit={canEdit} />
      </main>
    </div>
  );
}
