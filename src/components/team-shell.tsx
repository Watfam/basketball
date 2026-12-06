"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { TEAM_TABS, TEAM_MORE_TABS, activeTeamTab, isImmersiveTeamRoute } from "@/lib/basketball/team-nav";
import { haptic } from "@/lib/haptics";
import { BrandMark } from "@/components/brand";
import { TabIcon, TeamBottomNav } from "@/components/team-bottom-nav";

/**
 * The team area's frame. On a phone it is just the bottom bar. From tablet width up (iPad, either
 * orientation) the bottom bar steps aside for a sidebar that lists every destination at once —
 * including the two that sit behind More on a phone — and the pages get a wider column.
 * The immersive screens (Run Practice, the play designer) draw edge to edge and take neither.
 */
export function TeamShell({ teamId, teamName, children }: { teamId: string; teamName: string; children: ReactNode }) {
  const pathname = usePathname();
  const immersive = isImmersiveTeamRoute(pathname);
  const active = activeTeamTab(pathname, teamId);

  return (
    <div data-team-shell className={`flex min-h-[100dvh] flex-1 flex-col ${immersive ? "" : "md:pl-60"}`}>
      {!immersive && (
        <aside
          aria-label="Team"
          className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r border-line bg-surface px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1.1rem,env(safe-area-inset-top))] md:flex"
        >
          <Link href="/coach" onClick={() => haptic("tap")} className="flex items-center gap-2.5 px-2" aria-label="Coach home">
            <BrandMark size={30} />
            <span className="min-w-0">
              <span className="block text-[10px] font-extrabold uppercase tracking-[0.18em] text-foreground-mute">Coach home</span>
              <span className="font-display block truncate text-lg uppercase leading-tight tracking-wide text-foreground">{teamName}</span>
            </span>
          </Link>

          <nav className="mt-6 flex flex-col gap-1">
            {TEAM_TABS.map((tab) => (
              <SideLink key={tab.key} href={tab.href(teamId)} label={tab.label} icon={tab.key} active={active === tab.key} />
            ))}
          </nav>

          <p className="mt-6 px-3 text-[10px] font-extrabold uppercase tracking-[0.18em] text-foreground-mute">Also</p>
          <nav className="mt-1.5 flex flex-col gap-1">
            {TEAM_MORE_TABS.map((tab) => (
              <SideLink key={tab.key} href={tab.href(teamId)} label={tab.label} icon={tab.key} active={active === tab.key} />
            ))}
          </nav>
        </aside>
      )}
      {!immersive && (
        // iOS 26 blurs the top of an installed web app unless a fixed, opaque bar spans (almost) the whole
        // width at the top. The page header sits beside the sidebar, so it is too narrow to count; this strip is not.
        <div
          aria-hidden
          className="pointer-events-none fixed inset-x-0 top-0 z-30 hidden h-3 bg-background md:block"
          style={{ backgroundImage: "linear-gradient(to right, var(--surface) 15rem, transparent 15rem)" }}
        />
      )}
      {children}
      <TeamBottomNav teamId={teamId} />
    </div>
  );
}

function SideLink({ href, label, icon, active }: { href: string; label: string; icon: string; active: boolean }) {
  return (
    <Link
      href={href}
      onClick={() => haptic("tap")}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 rounded-xl px-3 py-3 text-[13px] font-extrabold uppercase tracking-[0.08em] transition-colors ${
        active ? "bg-accent/10 text-accent" : "text-foreground-dim hover:bg-raised hover:text-foreground"
      }`}
    >
      <TabIcon tab={icon} className="h-5 w-5 shrink-0" />
      {label}
    </Link>
  );
}
