import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PlayDesigner } from "@/components/plays/play-designer";
import { LIBRARY_PLAYS } from "@/lib/plays/library";
import { getMasterOverride, getPlayEdit } from "@/lib/plays/play-edits-store";
import { getDeletedLibraryIds } from "@/lib/plays/library-deletes-store";
import { getDiagram } from "@/lib/plays/diagram-store";
import { getCustomPlay } from "@/lib/plays/custom-play-store";
import { resolvePlay } from "@/lib/plays/merge-edits";

export default async function PlayDesignerPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ lib?: string; diagram?: string; kind?: string; custom?: string }>;
}) {
  const { teamId } = await params;
  const { lib, diagram: diagramId, kind, custom } = await searchParams;
  const supabase = await createClient();

  const [{ data: { user } }, { data: team }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.schema("hoops").from("teams").select("id").eq("id", teamId).maybeSingle(),
  ]);

  if (!user) redirect("/login");
  if (!team) notFound();

  if (custom) {
    const saved = custom === "new" ? null : await getCustomPlay(supabase.schema("hoops"), teamId, custom);
    if (custom !== "new" && !saved) notFound();
    return (
      <PlayDesigner
        teamId={teamId}
        initialFrames={saved?.frames}
        initialPlayName={saved?.name}
        initialVs={saved?.vs}
        initialAbout={saved?.about}
        initialKeys={saved?.keys}
        customPlay={{ id: saved?.id ?? null, category: saved?.category ?? "man" }}
      />
    );
  }

  if (diagramId || kind === "drill" || kind === "board") {
    const saved = diagramId ? await getDiagram(supabase.schema("hoops"), teamId, diagramId) : null;
    if (diagramId && !saved) notFound();
    return (
      <PlayDesigner
        teamId={teamId}
        initialFrames={saved?.frames}
        initialPlayName={saved?.name ?? (kind === "board" ? "New diagram" : "New drill")}
        initialAbout={saved?.about}
        initialKeys={saved?.keys}
        diagram={{ id: saved?.id ?? null, kind: saved?.kind ?? (kind === "board" ? "board" : "drill"), tags: saved?.tags ?? [], minutes: saved?.minutes ?? null, court: saved?.court ?? "half" }}
      />
    );
  }

  const hoops = supabase.schema("hoops");
  const foundPlay = lib ? LIBRARY_PLAYS.find((p) => p.id === lib) : undefined;
  const basePlay = foundPlay && (await getDeletedLibraryIds(hoops)).includes(foundPlay.id) ? undefined : foundPlay;
  const [master, edit] = basePlay
    ? await Promise.all([getMasterOverride(hoops, basePlay.id), getPlayEdit(hoops, teamId, basePlay.id)])
    : [null, null];
  const libraryPlay = basePlay ? resolvePlay(basePlay, master, edit) : undefined;

  return (
    <PlayDesigner
      teamId={teamId}
      libraryPlayId={libraryPlay?.id}
      initialFrames={libraryPlay?.frames}
      initialPlayName={libraryPlay?.name}
      initialVs={libraryPlay?.vs}
      initialAbout={libraryPlay?.about}
      initialKeys={libraryPlay?.keys}
    />
  );
}
