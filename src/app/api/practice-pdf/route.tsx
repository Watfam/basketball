/** The printable practice plan for one saved plan — drills with clock times, the shape of the practice, and the team splits. */
import { NextRequest, NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { createClient } from "@/lib/supabase/server";
import { TEAM_BRANDING } from "@/lib/plays/export/branding";
import { LOGO_DATA_URI } from "@/lib/plays/export/generated/player-bundle";
import { TEAM_FOCUS_AREAS } from "@/lib/basketball/taxonomy";
import { cleanBlocks, parsePracticeMeta, type PracticeBlock } from "@/lib/basketball/practice";
import { getDiagramsByIds } from "@/lib/plays/diagram-store";
import { PracticeDocument } from "@/lib/basketball/pdf/practice-document";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const teamId = searchParams.get("teamId");
  const planId = searchParams.get("planId");
  if (!teamId || !planId) return new NextResponse("Missing teamId or planId.", { status: 400 });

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
  if (!allowed) return new NextResponse("Only a coach on this team can download the practice plan.", { status: 403 });

  const { data: plan } = await hoops.from("practice_plans").select("*").eq("id", planId).eq("team_id", teamId).maybeSingle();
  if (!plan) return new NextResponse("Practice plan not found.", { status: 404 });

  const focusLabels = ((plan.focus_areas ?? []) as string[]).map((f) => TEAM_FOCUS_AREAS.find((t) => t.value === f)?.label ?? f);
  const blocks = cleanBlocks((plan.blocks ?? []) as PracticeBlock[]);
  const diagramRows = await getDiagramsByIds(hoops, teamId, blocks.map((b) => b.diagramId ?? ""));
  const diagrams = Object.fromEntries(Object.values(diagramRows).map((d) => [d.id, { frames: d.frames, court: d.court, keys: d.keys }]));
  const buffer = await renderToBuffer(
    <PracticeDocument
      data={{
        teamName: TEAM_BRANDING.name,
        teamSubtitle: TEAM_BRANDING.subtitle,
        logoDataUri: LOGO_DATA_URI,
        title: plan.title,
        practiceDate: plan.practice_date,
        focusLabels,
        blocks,
        diagrams,
        meta: parsePracticeMeta(plan.meta),
        generatedAt: new Date().toISOString(),
      }}
    />
  );
  const slug = plan.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "practice";
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="practice-${slug}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
