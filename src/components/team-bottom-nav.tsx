"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { TEAM_TABS, TEAM_MORE_TABS, activeTeamTab, isImmersiveTeamRoute } from "@/lib/basketball/team-nav";
import { haptic } from "@/lib/haptics";
import { Sheet, PickLink } from "@/components/ui/sheet";

export function TabIcon({ tab, className }: { tab: string; className?: string }) {
  const common = {
    className,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (tab) {
    case "roster":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5V12l3 2" />
        </svg>
      );
    case "practice":
      return (
        <svg {...common}>
          <rect x="4" y="5" width="16" height="15" rx="3" />
          <path d="M8 3v4M16 3v4M4 10h16" />
        </svg>
      );
    case "games":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 3.5v17M3.5 12h17M5.5 6.2c3 2.2 10 2.2 13 0M5.5 17.8c3-2.2 10-2.2 13 0" />
        </svg>
      );
    case "history":
      return (
        <svg {...common}>
          <path d="M4 19V9M10 19V5M16 19v-7M22 19H2" />
        </svg>
      );
    case "stats":
      return (
        <svg {...common}>
          <path d="M3 3v18h18" />
          <path d="M7 15l4-5 3 3 5-7" />
        </svg>
      );
    case "plays":
      return (
        <svg {...common}>
          <circle cx="6" cy="18" r="2.2" />
          <circle cx="18" cy="6" r="2.2" fill="currentColor" stroke="none" />
          <path d="M8 16.5 15.5 8.5" strokeDasharray="2.2 2" />
        </svg>
      );
    case "highlights":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="3" />
          <path d="m10.5 9.5 4 2.5-4 2.5z" fill="currentColor" stroke="none" />
        </svg>
      );
    case "more":
      return (
        <svg {...common}>
          <circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
          <circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="6" />
          <path d="m20 20-4-4" />
        </svg>
      );
  }
}

/**
 * The team area's persistent bottom bar. Every destination a coach opens
 * a team for is one tap from anywhere, replacing the two-tap trip back
 * through the hub's tile grid.
 *
 * Hides itself on Run Practice — that screen is meant to be read across
 * a gym, and a nav bar there is both visual noise and one mis-tap away
 * from dumping the coach out mid-practice.
 */
export function TeamBottomNav({ teamId }: { teamId: string }) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const [moreOpener, setMoreOpener] = useState<HTMLElement | null>(null);
  const navRef = useRef<HTMLElement>(null);

  // Publishes this bar's REAL rendered height (safe-area padding included) as a CSS variable, so
  // any other sticky bar meant to sit directly above it (the playbook export footer, so far) can
  // read the actual number instead of a hand-tuned rem guess that drifts out of sync with this
  // nav's own padding/safe-area and leaves a gap once it does.
  //
  // useLayoutEffect, not useEffect: useEffect fires AFTER the browser's first paint, so that first
  // frame — the one most likely to get screenshotted, since it's what's on screen the instant a
  // screen opens — would paint with the fallback value, a real (if small) gap, not the true height.
  // useLayoutEffect runs before that first paint, so the real value is what ever actually renders.
  useLayoutEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const publish = () => document.documentElement.style.setProperty("--team-bottom-nav-height", `${el.offsetHeight}px`);
    publish();
    const ro = new ResizeObserver(publish);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (isImmersiveTeamRoute(pathname)) return null;

  const active = activeTeamTab(pathname, teamId);
  const moreActive = TEAM_MORE_TABS.some((tab) => tab.key === active);

  return (
    <nav
      ref={navRef}
      aria-label="Team"
      className="sticky bottom-0 z-20 border-t border-line bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <div className="mx-auto flex w-full max-w-lg px-1.5 py-1.5">
        {TEAM_TABS.map((tab) => {
          const isActive = active === tab.key;
          return (
            <Link
              key={tab.key}
              href={tab.href(teamId)}
              onClick={() => haptic("tap")}
              aria-current={isActive ? "page" : undefined}
              className={`flex flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-extrabold uppercase tracking-[0.08em] transition-colors ${
                isActive
                  ? "bg-accent/10 text-accent"
                  : "text-foreground-mute hover:text-foreground-dim"
              }`}
            >
              <TabIcon tab={tab.key} className="h-5 w-5" />
              {tab.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={(e) => {
            haptic("tap");
            setMoreOpener(e.currentTarget);
            setMoreOpen(true);
          }}
          aria-haspopup="dialog"
          aria-current={moreActive ? "page" : undefined}
          className={`flex flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-extrabold uppercase tracking-[0.08em] transition-colors ${
            moreActive ? "bg-accent/10 text-accent" : "text-foreground-mute hover:text-foreground-dim"
          }`}
        >
          <TabIcon tab="more" className="h-5 w-5" />
          More
        </button>
      </div>

      {moreOpen && (
        <Sheet title="More" onClose={() => setMoreOpen(false)} opener={moreOpener}>
          <div className="space-y-1.5">
            {TEAM_MORE_TABS.map((tab) => (
              <PickLink key={tab.key} href={tab.href(teamId)} selected={active === tab.key} title={tab.label} />
            ))}
          </div>
        </Sheet>
      )}
    </nav>
  );
}
