import Link from "next/link";
import { StatsControls, TeamViewStrip } from "../stats-frame";
import { GameFilter, type FilterGame } from "../game-filter";
import { SituationFilter } from "../situation-filter";
import { describeSituation, isActive, type Situation } from "@/lib/stats/situation";

export const SEASON_TABS = [
  { id: "overview", label: "Overview" },
  { id: "trends", label: "Trends" },
  { id: "games", label: "Games" },
  { id: "periods", label: "Periods" },
  { id: "players", label: "Players" },
  { id: "lineups", label: "Lineups" },
  { id: "shots", label: "Shots" },
] as const;
export type SeasonTab = (typeof SEASON_TABS)[number]["id"];

/** Tabs whose numbers can be limited to chosen games, and the ones that can also be limited by situation. */
export const NEEDS_GAMES: SeasonTab[] = ["periods", "players", "lineups", "shots"];
export const NEEDS_SITUATION: SeasonTab[] = ["players", "lineups", "shots"];

/** Old tab names still bookmarked somewhere. */
export function normalizeTab(raw: string | undefined): SeasonTab {
  if (raw === "quarters") return "periods";
  if (raw === "builder") return "lineups";
  return SEASON_TABS.some((t) => t.id === raw) ? (raw as SeasonTab) : "overview";
}

/** The page's top rows: who and how many games, the Team view and Stat guide controls, the section tabs and the filters. */
export function SeasonChrome({
  base,
  teamName,
  gamesTracked,
  tab,
  gamesParam,
  situation,
  filterGames,
  selected,
  situationNote,
}: {
  base: string;
  teamName: string;
  gamesTracked: number;
  tab: SeasonTab;
  gamesParam: string | undefined;
  situation: Situation;
  filterGames: FilterGame[];
  selected: string[];
  situationNote?: string;
}) {
  const hrefFor = (t: SeasonTab) => {
    const q = new URLSearchParams();
    if (t !== "overview") q.set("tab", t);
    if (NEEDS_GAMES.includes(t) && gamesParam) q.set("games", gamesParam);
    if (NEEDS_SITUATION.includes(t)) {
      if (situation.importance !== "all") q.set("sit", situation.importance);
      if (situation.lead !== "all") q.set("lead", situation.lead);
    }
    const s = q.toString();
    return s ? `${base}?${s}` : base;
  };
  const needGames = NEEDS_GAMES.includes(tab);
  const needSit = NEEDS_SITUATION.includes(tab);

  const n = filterGames.length;
  const gameNote = selected.length === 0 || selected.length === n ? null : selected.length === 1 ? (filterGames.find((g) => g.key === selected[0])?.short ?? "1 game") : `${selected.length} of ${n} games`;
  const sitNote = isActive(situation) ? describeSituation(situation) : null;
  const filterParts = [needGames ? gameNote : null, needSit ? sitNote : null].filter(Boolean);
  const filtersActive = filterParts.length > 0;

  return (
    <>
      <div className="top2">
        <div className="brand">
          <span>
            Season stats · {gamesTracked} {gamesTracked === 1 ? "game" : "games"} tracked
          </span>
          <b>{teamName}</b>
        </div>
        <StatsControls />
      </div>
      <div className="stick">
        <nav className="tabbar" aria-label="Stats sections">
          {SEASON_TABS.map((t) => (
            <Link key={t.id} href={hrefFor(t.id)} scroll={false} aria-current={tab === t.id ? "page" : undefined} className={t.id === "lineups" ? "tv-hide" : undefined}>
              {t.label}
            </Link>
          ))}
        </nav>
        {(needGames || needSit) && (
          <details className="fbar" open={filtersActive || undefined}>
            <summary>
              <span className="lbl">Filters</span>
              {filtersActive ? <b>{filterParts.join(" · ")}</b> : <span className="mute">All games, all situations</span>}
            </summary>
            <div className="fbar-b">
              {needGames && <GameFilter games={filterGames} selected={selected} path={base} />}
              {needSit && <SituationFilter situation={situation} path={base} tab={tab} summary={situationNote} />}
            </div>
          </details>
        )}
        <TeamViewStrip />
      </div>
    </>
  );
}
