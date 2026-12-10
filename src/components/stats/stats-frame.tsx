"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { GLOSSARY, GUIDE_GROUPS } from "@/lib/stats/glossary";
import { haptic } from "@/lib/haptics";

export const TEAM_VIEW_COOKIE = "stats.teamView";

interface Frame {
  teamView: boolean;
  setTeamView: (on: boolean) => void;
  openGuide: (term?: string | null) => void;
}

const FrameCtx = createContext<Frame | null>(null);

/** The stats frame this component sits in, or null on a screen outside it. */
export const useStatsFrame = () => useContext(FrameCtx);

/** True when Team view is on: minutes, plus-minus, rotation and lineups stay off the screen. */
export const useTeamView = () => useContext(FrameCtx)?.teamView ?? false;

/**
 * Wraps every stats screen: scopes the chalk styles (.hl), holds the Team view switch (a cookie, so the server
 * renders it with no flash) and hosts the one searchable Stat guide that every term in the stats opens.
 */
export function StatsFrame({ initialTeamView, children }: { initialTeamView: boolean; children: ReactNode }) {
  const [teamView, setTv] = useState(initialTeamView);
  const [guide, setGuide] = useState<{ term: string | null } | null>(null);

  const setTeamView = useCallback((on: boolean) => {
    setTv(on);
    try {
      document.cookie = `${TEAM_VIEW_COOKIE}=${on ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
    } catch {}
  }, []);
  const openGuide = useCallback((term?: string | null) => setGuide({ term: term ?? null }), []);
  const value = useMemo(() => ({ teamView, setTeamView, openGuide }), [teamView, setTeamView, openGuide]);
  const root = useRef<HTMLDivElement>(null);

  // The screen's own top bar is sticky; the section tabs and the game window bar stick just below it.
  useEffect(() => {
    const el = root.current;
    const bar = el?.querySelector<HTMLElement>("header.sticky");
    if (!el || !bar) return;
    const set = () => el.style.setProperty("--hl-top", `${bar.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    return () => ro.disconnect();
  }, []);

  return (
    <FrameCtx.Provider value={value}>
      <div ref={root} className="hl flex flex-1 flex-col" data-tv={teamView ? "1" : undefined}>
        {children}
        {guide && <GuideSheet term={guide.term} onClose={() => setGuide(null)} />}
      </div>
    </FrameCtx.Provider>
  );
}

/** Team view switch, Stat guide button and the "Team view on" strip. Sits at the top of a stats screen. */
export function StatsControls() {
  const f = useStatsFrame();
  if (!f) return null;
  const { teamView, setTeamView, openGuide } = f;
  return (
    <>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={teamView}
          className="tv-sw"
          onClick={() => {
            haptic("tap");
            setTeamView(!teamView);
          }}
        >
          <i className="kn" />
          <span>
            Team view<small>Hides minutes and +/-</small>
          </span>
        </button>
        <button type="button" className="gbtn" onClick={() => openGuide(null)}>
          Stat guide
        </button>
      </div>
    </>
  );
}

export function TeamViewStrip() {
  const f = useStatsFrame();
  if (!f || !f.teamView) return null;
  return (
    <div className="tvstrip" role="status">
      <b>Team view on</b>
      <span>Minutes, plus-minus, rotation and lineups are hidden everywhere. Safe to put on the screen.</span>
      <button type="button" onClick={() => f.setTeamView(false)}>
        Turn off
      </button>
    </div>
  );
}

function GuideSheet({ term, onClose }: { term: string | null; onClose: () => void }) {
  const [q, setQ] = useState("");
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  useEffect(() => {
    if (term) bodyRef.current?.querySelector(`[data-term="${term}"]`)?.scrollIntoView({ block: "center" });
  }, [term]);

  const needle = q.trim().toLowerCase();
  const seen = new Set(GUIDE_GROUPS.flatMap(([, ks]) => ks));
  const groups: [string, string[]][] = [...GUIDE_GROUPS, ["Other", Object.keys(GLOSSARY).filter((k) => !seen.has(k))]];
  const shown = groups
    .map(([title, ks]) => [title, ks.filter((k) => GLOSSARY[k] && (!needle || `${GLOSSARY[k].name} ${GLOSSARY[k].plain}`.toLowerCase().includes(needle)))] as const)
    .filter(([, ks]) => ks.length > 0);

  return (
    <div className="sheet">
      <div className="scrim" onClick={onClose} />
      <aside role="dialog" aria-label="Stat guide" aria-modal="true">
        <header>
          <h2>Stat guide</h2>
          <button type="button" className="gbtn" ref={closeRef} onClick={onClose}>
            Close
          </button>
        </header>
        <div className="sin">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a stat, for example eFG%" aria-label="Search the stat guide" />
        </div>
        <div className="gbody" ref={bodyRef}>
          {shown.length === 0 ? (
            <p className="fn">No stat matches that search.</p>
          ) : (
            shown.map(([title, ks]) => (
              <div key={title}>
                <div className="gg">{title}</div>
                {ks.map((k) => {
                  const g = GLOSSARY[k];
                  return (
                    <div key={k} className={`gt${term === k ? " on" : ""}`} data-term={k}>
                      <h4>{g.name}</h4>
                      <p>{g.plain}</p>
                      {g.formula && <div className="fm">{g.formula}</div>}
                      {g.guide && <div className="rd">{g.guide}</div>}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
