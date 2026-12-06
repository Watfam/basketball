"use client";

import { useState } from "react";
import { derive, pct, signed, tovRate } from "@/lib/stats/derive";
import type { StatLine } from "@/lib/stats/game";
import { Segmented } from "./chips";
import { StatsTable, type StatRow } from "./stats-table";
import { Term } from "./term";

export interface TeamColumn {
  id: string;
  label: string;
  games: number;
  us: StatLine;
  opp: StatLine;
  chance: { us: { second: number; offTov: number }; opp: { second: number; offTov: number } };
}

type Side = "us" | "opp" | "diff";
type Fmt = "count" | "pct" | "dec";

interface Metric {
  key: string;
  label: string;
  term?: string;
  good: "high" | "low" | null;
  fmt: Fmt;
  num: (l: StatLine, o: StatLine) => number | null;
  /** Shown as made-attempted for a single side. */
  made?: [keyof StatLine, keyof StatLine];
  /** A decimal that is still a total, so per-game mode divides it by games. */
  total?: boolean;
}

const poss = (l: StatLine) => l.fga - l.oreb + l.tov + 0.44 * l.fta;

const METRICS: Metric[] = [
  { key: "fg", label: "FG", good: "high", fmt: "count", num: (l) => l.fgm, made: ["fgm", "fga"] },
  { key: "fg%", label: "FG%", good: "high", fmt: "pct", num: (l) => derive(l).fgPct },
  { key: "tp", label: "3P", good: "high", fmt: "count", num: (l) => l.tpm, made: ["tpm", "tpa"] },
  { key: "tp%", label: "3P%", term: "tppct", good: "high", fmt: "pct", num: (l) => derive(l).tpPct },
  { key: "ft", label: "FT", good: "high", fmt: "count", num: (l) => l.ftm, made: ["ftm", "fta"] },
  { key: "ft%", label: "FT%", term: "ftpct", good: "high", fmt: "pct", num: (l) => derive(l).ftPct },
  { key: "efg", label: "eFG%", term: "efg", good: "high", fmt: "pct", num: (l) => derive(l).efg },
  { key: "oreb", label: "Off. rebounds", term: "oreb", good: "high", fmt: "count", num: (l) => l.oreb },
  { key: "reb", label: "Rebounds", term: "reb", good: "high", fmt: "count", num: (l) => l.oreb + l.dreb },
  { key: "ast", label: "Assists", term: "ast", good: "high", fmt: "count", num: (l) => l.ast },
  { key: "tov", label: "Turnovers", term: "tov", good: "low", fmt: "count", num: (l) => l.tov },
  { key: "tov%", label: "Turnover rate", term: "tovpct", good: "low", fmt: "pct", num: (l) => tovRate(l) },
  { key: "stl", label: "Steals", term: "stl", good: "high", fmt: "count", num: (l) => l.stl },
  { key: "blk", label: "Blocks", term: "blk", good: "high", fmt: "count", num: (l) => l.blk },
  { key: "poss", label: "Possessions", term: "poss", good: null, fmt: "dec", total: true, num: (l) => poss(l) },
  { key: "ortg", label: "Points per 100", term: "ortg", good: "high", fmt: "dec", num: (l) => (poss(l) > 0 ? (l.pts / poss(l)) * 100 : null) },
];

const GROUP_START = new Set(["h1", "ot", "all"]);

function tone(v: number, good: Metric["good"]) {
  if (v === 0 || good === null) return "text-foreground-dim";
  return (good === "high" ? v > 0 : v < 0) ? "text-data-positive" : "text-danger";
}

/** Our and their numbers for each quarter and half, side by side across the page. */
export function PeriodTeamTable({ columns, usName, oppName, showModes }: { columns: TeamColumn[]; usName: string; oppName: string; showModes: boolean }) {
  const [side, setSide] = useState<Side>("us");
  const [perGame, setPerGame] = useState(showModes);

  const scale = (v: number, c: TeamColumn) => (perGame && c.games > 0 ? v / c.games : v);
  const count = (v: number, c: TeamColumn) => (perGame ? scale(v, c).toFixed(1) : String(Math.round(v)));

  const cell = (m: Metric, c: TeamColumn): { text: string; cls: string } => {
    if (c.games === 0) return { text: "–", cls: "text-foreground-mute" };
    if (side === "diff") {
      const a = m.num(c.us, c.opp);
      const b = m.num(c.opp, c.us);
      if (a === null || b === null) return { text: "–", cls: "text-foreground-mute" };
      const d = a - b;
      if (m.fmt === "pct") {
        const p = d * 100;
        return { text: `${p > 0 ? "+" : ""}${p.toFixed(1)}`, cls: tone(d, m.good) };
      }
      const s = m.fmt === "count" || m.total ? scale(d, c) : d;
      const shown = m.fmt === "count" && !perGame ? signed(Math.round(s)) : `${s > 0 ? "+" : ""}${s.toFixed(1)}`;
      return { text: shown, cls: tone(d, m.good) };
    }
    const l = side === "us" ? c.us : c.opp;
    const o = side === "us" ? c.opp : c.us;
    if (m.made) {
      return { text: `${count(l[m.made[0]], c)}-${count(l[m.made[1]], c)}`, cls: "text-foreground" };
    }
    const v = m.num(l, o);
    if (v === null) return { text: "–", cls: "text-foreground-mute" };
    if (m.fmt === "pct") return { text: pct(v, m.key === "efg" || m.key === "fg%" ? 1 : 0), cls: "text-foreground" };
    if (m.fmt === "dec") return { text: (m.total ? scale(v, c) : v).toFixed(1), cls: "text-foreground" };
    return { text: count(v, c), cls: "text-foreground" };
  };

  const th = (c: TeamColumn) => (
    <th
      key={c.id}
      scope="col"
      className={`whitespace-nowrap px-2.5 py-2 text-right text-[10px] font-extrabold uppercase tracking-wider text-foreground-mute ${GROUP_START.has(c.id) ? "border-l border-line" : ""} ${c.id === "all" ? "bg-raised" : ""}`}
    >
      {c.label}
    </th>
  );

  const net = (c: TeamColumn) => {
    const d = c.us.pts - c.opp.pts;
    return c.games === 0 ? 0 : perGame ? d / c.games : d;
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<Side>
          label="Which team"
          value={side}
          onChange={setSide}
          options={[
            { value: "us", label: usName },
            { value: "opp", label: oppName },
            { value: "diff", label: "Difference" },
          ]}
        />
        {showModes && (
          <Segmented<"game" | "total">
            label="Totals or per game"
            value={perGame ? "game" : "total"}
            onChange={(v) => setPerGame(v === "game")}
            options={[
              { value: "game", label: "Per game" },
              { value: "total", label: "Totals" },
            ]}
          />
        )}
      </div>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[620px] border-collapse tabular-nums">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-[1] bg-surface px-3 py-2 text-left text-[10px] font-extrabold uppercase tracking-wider text-foreground-mute">
                {side === "us" ? usName : side === "opp" ? oppName : "Us minus them"}
              </th>
              {columns.map(th)}
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-line">
              <th scope="row" className="sticky left-0 z-[1] bg-surface px-3 py-2 text-left text-xs font-extrabold text-foreground">Score</th>
              {columns.map((c) => (
                <td key={c.id} className={`whitespace-nowrap px-2.5 py-2 text-right text-xs font-extrabold text-foreground ${GROUP_START.has(c.id) ? "border-l border-line" : ""} ${c.id === "all" ? "bg-raised" : ""}`}>
                  {c.games === 0 ? "–" : `${count(c.us.pts, c)}-${count(c.opp.pts, c)}`}
                </td>
              ))}
            </tr>
            <tr className="border-t border-line">
              <th scope="row" className="sticky left-0 z-[1] bg-surface px-3 py-2 text-left text-xs font-extrabold text-foreground">Net points</th>
              {columns.map((c) => {
                const v = net(c);
                return (
                  <td key={c.id} className={`whitespace-nowrap px-2.5 py-2 text-right text-xs font-extrabold ${c.games === 0 ? "text-foreground-mute" : tone(v, "high")} ${GROUP_START.has(c.id) ? "border-l border-line" : ""} ${c.id === "all" ? "bg-raised" : ""}`}>
                    {c.games === 0 ? "–" : perGame ? `${v > 0 ? "+" : ""}${v.toFixed(1)}` : signed(Math.round(v))}
                  </td>
                );
              })}
            </tr>
            {(
              [
                { key: "second", label: "2nd-chance points", term: "secondchance" },
                { key: "offTov", label: "Points off turnovers", term: "offtov" },
              ] as const
            ).map((m) => (
              <tr key={m.key} className="border-t border-line">
                <th scope="row" className="sticky left-0 z-[1] whitespace-nowrap bg-surface px-3 py-2 text-left text-xs font-bold text-foreground-dim">
                  <Term k={m.term}>{m.label}</Term>
                </th>
                {columns.map((c) => {
                  const u = c.chance.us[m.key];
                  const o = c.chance.opp[m.key];
                  const v = side === "us" ? u : side === "opp" ? o : u - o;
                  const shown = c.games === 0 ? "–" : side === "diff" ? (perGame ? `${v > 0 ? "+" : ""}${scale(v, c).toFixed(1)}` : signed(v)) : count(v, c);
                  return (
                    <td key={c.id} className={`whitespace-nowrap px-2.5 py-2 text-right text-xs ${side === "diff" && c.games > 0 ? tone(v, "high") : "text-foreground"} ${GROUP_START.has(c.id) ? "border-l border-line" : ""} ${c.id === "all" ? "bg-raised font-extrabold" : ""}`}>
                      {shown}
                    </td>
                  );
                })}
              </tr>
            ))}
            {METRICS.map((m) => (
              <tr key={m.key} className="border-t border-line">
                <th scope="row" className="sticky left-0 z-[1] whitespace-nowrap bg-surface px-3 py-2 text-left text-xs font-bold text-foreground-dim">
                  {m.term ? <Term k={m.term}>{m.label}</Term> : m.label}
                </th>
                {columns.map((c) => {
                  const x = cell(m, c);
                  return (
                    <td key={c.id} className={`whitespace-nowrap px-2.5 py-2 text-right text-xs ${x.cls} ${GROUP_START.has(c.id) ? "border-l border-line" : ""} ${c.id === "all" ? "bg-raised font-extrabold" : ""}`}>
                      {x.text}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-foreground-mute">
        {side === "diff" ? "Green is better for us, red is worse. Shooting percentages are shown as points of difference. " : ""}
        {perGame ? "Per game averages over the games that reached that period. " : ""}
        Possessions are estimated from shots, turnovers and free throws.
      </p>
    </div>
  );
}

export interface BoxPeriod {
  id: string;
  label: string;
  rows: StatRow[];
  team: StatLine;
  us: number;
  opp: number;
  games: number;
}

/** Player box score for a quarter, a half, or the whole game, chosen from one row of buttons. */
export function PeriodBox({
  periods,
  usName,
  oppName,
  modes,
  untimed,
  initial = "all",
}: {
  periods: BoxPeriod[];
  usName: string;
  oppName: string;
  modes: boolean;
  untimed: boolean;
  initial?: string;
}) {
  const [id, setId] = useState(initial);
  const p = periods.find((x) => x.id === id) ?? periods[periods.length - 1];
  const net = p.us - p.opp;
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <Segmented<string> label="Period" value={p.id} onChange={setId} options={periods.map((x) => ({ value: x.id, label: x.label }))} />
      </div>
      <p className="text-xs font-bold text-foreground-dim">
        {p.label}: {usName} <span className="text-foreground">{p.us}</span> - {oppName} <span className="text-foreground">{p.opp}</span>{" "}
        <span className={net > 0 ? "text-data-positive" : net < 0 ? "text-danger" : ""}>({signed(net)})</span>
        {modes && p.games > 0 ? <span className="text-foreground-mute"> over {p.games} {p.games === 1 ? "game" : "games"}</span> : null}
      </p>
      {p.rows.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface px-4 py-6 text-center text-sm text-foreground-dim">No plays were logged in {p.label}.</p>
      ) : (
        <StatsTable rows={p.rows} teamRow={{ id: "team", jersey: "", name: "Team", line: p.team }} hideModes={!modes} initialMode={modes ? "game" : "total"} showGp={modes} />
      )}
      {untimed && p.id !== "all" && (
        <p className="text-[11px] text-foreground-mute">Games tracked without a game clock have no minutes or plus-minus for a single quarter or half.</p>
      )}
    </div>
  );
}
