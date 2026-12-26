import { redirect } from "next/navigation";

export default async function HighlightsRedirect({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  redirect(`/teams/${teamId}/film/reels`);
}
