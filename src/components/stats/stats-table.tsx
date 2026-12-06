"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { derive, pct, signed, view, type CountingKey, type ViewMode } from "@/lib/stats/derive";
import type { StatLine } from "@/lib/stats/game";
import { Segmented } from "./chips";
import { GuideButton } from "./term";

export interface StatRow {
  id: string;
  jersey: string;
  name: string;
  line: StatLine;
  href?: string;
}

interface Col {
  key: string;
  label: string;
  title: string;
  value: (l: StatLine, mode: ViewMode) => number | null;
  text: (l: StatLine, mode: ViewMode) => string;
  /** Lower is better (turnovers): sorts ascending first. */
  lowGood?: boolean;
}

const n = (v: number | null, mode: ViewMode) => (v === null ? "–" : mode === "total" ? String(Math.round(v)) : v.toFixed(1));

const counter = (key: CountingKey, label: string, title: string, lowGood?: boolean): Col => ({
  key,
  label,
  title,
  lowGood,
  value: (l, m) => view(l, key, m),
  text: (l, m) => n(view(l, key, m), m),
});

const made = (m: CountingKey, a: CountingKey, label: string, title: string): Col => ({
  key: m,
  label,
  title,
  value: (l, mode) => view(l, m, mode),
  text: (l, mode) => {
    const x = view(l, m, mode);
    const y = view(l, a, mode);
    return x === null || y === null ? "–" : mode === "total" ? `${x}-${y}` : `${x.toFixed(1)}-${y.toFixed(1)}`;
  },
});

const rate = (key: string, label: string, title: string, f: (l: StatLine) => number | null, digits = 0): Col => ({
  key,
  label,
  title,
  value: (l) => f(l),
  text: (l) => pct(f(l), digits),
});

const TIME_KEY = "stats.hideTime";
const TIME_EVENT = "stats-time-toggle";
const subscribeTime = (cb: () => void) => {
  window.addEventListener(TIME_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(TIME_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};
const readHideTime = () => {
  try {
    return localStorage.getItem(TIME_KEY) === "1";
  } catch {
    return false;
  }
};

const COLS: Col[] = [
  {
    key: "min",
    label: "MIN",
    title: "Minutes",
    value: (l, m) => (l.sec <= 0 ? null : m === "total" ? l.sec / 60 : m === "game" ? l.sec / 60 / Math.max(1, l.timedGp) : 24),
    text: (l, m) => (l.sec <= 0 ? "–" : m === "total" ? (l.sec / 60).toFixed(0) : m === "game" ? (l.sec / 60 / Math.max(1, l.timedGp)).toFixed(1) : "24"),
  },
  counter("pts", "PTS", "Points"),
  counter("reb", "REB", "Rebounds"),
  counter("ast", "AST", "Assists"),
  counter("stl", "STL", "Steals"),
  counter("blk", "BLK", "Blocks"),
  counter("tov", "TO", "Turnovers", true),
  made("fgm", "fga", "FG", "Field goals made-attempted"),
  rate("fg%", "FG%", "Field goal percentage", (l) => derive(l).fgPct),
  made("tpm", "tpa", "3P", "Three-pointers made-attempted"),
  rate("3p%", "3P%", "Three-point percentage", (l) => derive(l).tpPct),
  made("ftm", "fta", "FT", "Free throws made-attempted"),
  rate("ft%", "FT%", "Free throw percentage", (l) => derive(l).ftPct),
  rate("efg", "eFG%", "Effective field goal percentage: a three counts 1.5", (l) => derive(l).efg),
  rate("ts", "TS%", "True shooting percentage: scoring per shot including free throws", (l) => derive(l).ts),
  {
    key: "to%",
    label: "TO%",
    title: "Turnover rate: turnovers per team possession while he was on the floor",
    lowGood: true,
    value: (l) => derive(l).tovPct,
    text: (l) => pct(derive(l).tovPct),
  },
  {
    key: "pm",
    label: "+/-",
    title: "Team point margin while on the floor",
    value: (l, m) => view(l, "pm", m),
    text: (l, m) => {
      const v = view(l, "pm", m);
      return v === null ? "–" : m === "total" ? signed(Math.round(v)) : `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
    },
  },
];

const MODES: { value: ViewMode; label: string }[] = [
  { value: "game", label: "Per game" },
  { value: "total", label: "Totals" },
  { value: "per24", label: "Per 24 min" },
];

/** A sortable stat table with the total / per-game / per-24 switch. A player row links to the player page when it has one. */
export function StatsTable({
  rows,
  teamRow,
  initialMode = "game",
  hideModes = false,
  showGp = true,
  initialSort = "pts",
}: {
  rows: StatRow[];
  teamRow?: StatRow;
  initialMode?: ViewMode;
  hideModes?: boolean;
  showGp?: boolean;
  initialSort?: string;
}) {
  const [mode, setMode] = useState<ViewMode>(initialMode);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: initialSort, dir: -1 });

  const hideTime = useSyncExternalStore(subscribeTime, readHideTime, () => false);
  const showTime = !hideTime;
  const toggleTime = () => {
    try {
      localStorage.setItem(TIME_KEY, hideTime ? "0" : "1");
    } catch {}
    window.dispatchEvent(new Event(TIME_EVENT));
  };
  const cols = useMemo(() => (showTime ? COLS : COLS.filter((c) => c.key !== "min" && c.key !== "pm")), [showTime]);
  const sortKey = !showTime && (sort.key === "min" || sort.key === "pm") ? "pts" : sort.key;

  const sorted = useMemo(() => {
    const col = COLS.find((c) => c.key === sortKey) ?? COLS[1];
    return [...rows].sort((a, b) => {
      const av = col.value(a.line, mode);
      const bv = col.value(b.line, mode);
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      return (av - bv) * sort.dir || Number(a.jersey) - Number(b.jersey);
    });
  }, [rows, sort, mode, sortKey]);

  const head = (c: Col) => {
    const on = sortKey === c.key;
    return (
      <th key={c.key} scope="col" className="px-2 py-2 text-right" aria-sort={on ? (sort.dir === -1 ? "descending" : "ascending") : "none"}>
        <button
          type="button"
          title={c.title}
          onClick={() => setSort({ key: c.key, dir: on ? (sort.dir === 1 ? -1 : 1) : c.lowGood ? 1 : -1 })}
          className={`min-h-9 text-[10px] font-extrabold uppercase tracking-wider ${on ? "text-accent" : "text-foreground-mute"}`}
        >
          {c.label}
          {on && <span aria-hidden>{sort.dir === -1 ? "↓" : "↑"}</span>}
        </button>
      </th>
    );
  };

  const body = (r: StatRow, strong = false) => (
    <tr key={r.id} className={`border-t border-line ${strong ? "bg-raised font-extrabold" : ""}`}>
      <th scope="row" className={`sticky left-0 z-[1] whitespace-nowrap px-3 py-0 text-left ${strong ? "bg-raised" : "bg-surface"}`}>
        {r.href ? (
          <Link href={r.href} className="flex min-h-10 items-center gap-2 text-foreground hover:text-accent">
            <span className="w-6 text-right text-xs font-extrabold text-foreground-mute">{r.jersey}</span>
            <span className="text-sm font-bold">{r.name}</span>
          </Link>
        ) : (
          <span className="flex min-h-10 items-center gap-2">
            {r.jersey && <span className="w-6 text-right text-xs font-extrabold text-foreground-mute">{r.jersey}</span>}
            <span className="text-sm font-bold text-foreground">{r.name}</span>
          </span>
        )}
      </th>
      {showGp && <td className="px-2 text-right text-xs text-foreground-dim">{r.line.gp}</td>}
      {cols.map((c) => (
        <td key={c.key} className={`px-2 text-right text-xs ${sortKey === c.key ? "font-extrabold text-foreground" : "text-foreground-dim"}`}>
          {c.text(r.line, mode)}
        </td>
      ))}
    </tr>
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!hideModes ? <Segmented<ViewMode> label="Stat view" value={mode} onChange={setMode} options={MODES} /> : <span />}
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={showTime}
            onClick={toggleTime}
            className={`min-h-9 rounded-lg border px-3 text-xs font-bold ${showTime ? "border-line bg-surface text-foreground-dim hover:bg-raised" : "border-foreground bg-foreground text-background"}`}
          >
            {showTime ? "Hide MIN and +/-" : "Show MIN and +/-"}
          </button>
          <GuideButton />
        </div>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[640px] border-collapse tabular-nums">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-[1] bg-surface px-3 py-2 text-left text-[10px] font-extrabold uppercase tracking-wider text-foreground-mute">
                Player
              </th>
              {showGp && (
                <th scope="col" className="px-2 py-2 text-right text-[10px] font-extrabold uppercase tracking-wider text-foreground-mute" title="Games played">
                  GP
                </th>
              )}
              {cols.map(head)}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => body(r))}
            {teamRow && body(teamRow, true)}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-foreground-mute">
        TO% is a player&apos;s own turnovers as a share of the team&apos;s possessions while he was in, so it runs about a fifth of the team row, which counts every turnover.
      </p>
      {mode === "per24" && <p className="text-[11px] text-foreground-mute">Per 24 minutes uses minutes on the floor, so a player with very few minutes can swing a lot.</p>}
    </div>
  );
}

