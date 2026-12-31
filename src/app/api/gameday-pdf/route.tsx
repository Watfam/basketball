/** The one-page game-day sheet: the plays to run plus the opponent's scouting keys, for the bench. */
import { NextRequest, NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { createClient } from "@/lib/supabase/server";
import { LIBRARY_PLAYS, PLAY_CATEGORY_LABEL } from "@/lib/plays/library";
import { getMasterOverridesAll, getPlayEditsForTeam } from "@/lib/plays/play-edits-store";
import { mergeLibraryWithEdits } from "@/lib/plays/merge-edits";
import { getTeamHidden } from "@/lib/plays/hidden-store";
import { getDeletedLibraryIds } from "@/lib/plays/library-deletes-store";
import { getCustomPlaysByIds, toLibraryPlay } from "@/lib/plays/custom-play-store";
import { deriveDefenseType, deriveSetType } from "@/lib/plays/export/derive";
import { TEAM_BRANDING } from "@/lib/plays/export/branding";
import { LOGO_DATA_URI } from "@/lib/plays/export/generated/player-bundle";
import { stripDefense } from "@/lib/plays/export/strip-defense";
import type { ExportPlay } from "@/lib/plays/export/types";
import { parseScoutingNotes } from "@/lib/scouting/report";
import { GamedayDocument } from "@/lib/gameday/pdf-document";
import { GAMEDAY_MAX_PLAYS } from "@/lib/gameday/sheet";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const teamId = searchParams.get("teamId");
  const playIds = (searchParams.get("ids") ?? "").split(",").filter(Boolean).slice(0, GAMEDAY_MAX_PLAYS);
  const noteId = searchParams.get("noteId");
  if (!teamId) return new NextResponse("Missing teamId.", { status: 400 });
  if (!playIds.length) return new NextResponse("Select at least one play first.", { status: 400 });
  const hideSet = new Set((searchParams.get("hideDefense") ?? "").split(",").filter(Boolean));

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Not signed in.", { status: 401 });

  const hoops = supabase.schema("hoops");
  const { data: team } = await hoops.from("teams").select("owner_id").eq("id", teamId).maybeSingle();
  if (!team) return new NextResponse("Team not found.", { status: 404 });

  let allowed = team.owner_id === user.id;
  if (!allowed) {
    const { data: membership } = await hoops.from("team_members").select("role").eq("team_id", teamId).eq("user_id", user.id).maybeSingle();
    allowed = membership?.role === "coach" || membership?.role === "assistant_coach";
  }
  if (!allowed) return new NextResponse("Only a coach on this team can download the game-day sheet.", { status: 403 });

  const [masters, edits, hidden, deleted, customById] = await Promise.all([
    getMasterOverridesAll(hoops),
    getPlayEditsForTeam(hoops, teamId),
    getTeamHidden(hoops, teamId),
    getDeletedLibraryIds(hoops),
    getCustomPlaysByIds(hoops, teamId, playIds),
  ]);
  const hiddenSet = new Set(hidden);
  const deletedSet = new Set(deleted);
  const byId = new Map(
    mergeLibraryWithEdits(LIBRARY_PLAYS, masters, edits)
      .filter((p) => !hiddenSet.has(p.id) && !deletedSet.has(p.id))
      .map((p) => [p.id, p])
  );
  for (const row of Object.values(customById)) byId.set(row.id, toLibraryPlay(row));

  const plays: ExportPlay[] = [];
  for (const id of playIds) {
    const p = byId.get(id);
    if (!p) continue;
    plays.push({
      id: p.id,
      name: p.name,
      category: p.category,
      categoryLabel: PLAY_CATEGORY_LABEL[p.category],
      setType: deriveSetType(p.category),
      defenseType: deriveDefenseType(p.category, p.vs),
      vs: p.vs,
      about: p.about,
      keys: p.keys,
      frames: hideSet.has(id) ? stripDefense(p.frames) : p.frames,
    });
  }
  if (!plays.length) return new NextResponse("None of the selected plays could be found.", { status: 400 });

  let opponent: { name: string; doc: ReturnType<typeof parseScoutingNotes> } | null = null;
  let slug = "game-day";
  if (noteId) {
    const { data: note } = await hoops.from("scouting_notes").select("opponent_name, notes").eq("id", noteId).eq("team_id", teamId).maybeSingle();
    if (!note) return new NextResponse("Scouting note not found.", { status: 404 });
    opponent = { name: note.opponent_name, doc: parseScoutingNotes(note.notes) };
    slug = `game-day-${note.opponent_name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "opponent"}`;
  }

  const buffer = await renderToBuffer(
    <GamedayDocument data={{ teamName: TEAM_BRANDING.name, teamSubtitle: TEAM_BRANDING.subtitle, logoDataUri: LOGO_DATA_URI, plays, opponent }} />
  );
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${slug}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
