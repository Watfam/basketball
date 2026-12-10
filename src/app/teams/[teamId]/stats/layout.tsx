import { cookies } from "next/headers";
import { StatsFrame, TEAM_VIEW_COOKIE } from "@/components/stats/stats-frame";

export default async function StatsLayout({ children }: { children: React.ReactNode }) {
  const teamView = (await cookies()).get(TEAM_VIEW_COOKIE)?.value === "1";
  return <StatsFrame initialTeamView={teamView}>{children}</StatsFrame>;
}
