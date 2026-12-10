"use client";

import { useState } from "react";
import type { StatLine } from "@/lib/stats/game";
import type { PeriodColumn } from "@/lib/stats/periods";
import { Term } from "../term";
import { Seg } from "./controls";
import { c1, sg, sg1, tint } from "./format";

type Sd = "us" | "opp";
interface Row {
  key: string;
  label: string;
  term?: string;
  kind: "n" | "p";
  fn: (t: StatLine, c: PeriodColumn, sd: Sd) => number | null;
  /** Opponent assists are not logged, so that side is blank. */
  noOpp?: boolean;
  /** Lower is better, for the margin colouring. */
  low?: boolean;
}

const efg = (t: StatLine) => (t.fga ? (t.fgm + 0.5 * t.tpm) / t.fga : null);
const poss = (t: StatLine) => t.fga - t.oreb + t.tov + 0.44 * t.fta;

const GROUPS: [string, Row[]][] = [
  [
    "Scoring",
    [
      { key: "pts", label: "Points", term: "pts", kind: "n", fn: (t) => t.pts },
      { key: "efg", label: "eFG%", term: "efg", kind: "p", fn: efg },
      { key: "fg", label: "FG%", term: "fgpct", kind: "p", fn: (t) => (t.fga ? t.fgm / t.fga : null) },
      { key: "tp", label: "3P%", term: "tppct", kind: "p", fn: (t) => (t.tpa ? t.tpm / t.tpa : null) },
      { key: "ft", label: "FT%", term: "ftpct", kind: "p", fn: (t) => (t.fta ? t.ftm / t.fta : null) },
      { key: "fga", label: "Shots taken", kind: "n", fn: (t) => t.fga },
      { key: "fta", label: "Free throws taken", kind: "n", fn: (t) => t.fta },
    ],
  ],
  [
    "Boards",
    [
      { key: "reb", label: "Rebounds", term: "reb", kind: "n", fn: (t) => t.oreb + t.dreb },
      { key: "oreb", label: "Offensive rebounds", term: "oreb", kind: "n", fn: (t) => t.oreb },
    ],
  ],
  [
    "Ball and defense",
    [
      { key: "ast", label: "Assists", term: "ast", kind: "n", fn: (t) => t.ast, noOpp: true },
      { key: "stl", label: "Steals", term: "stl", kind: "n", fn: (t) => t.stl },
      { key: "blk", label: "Blocks", term: "blk", kind: "n", fn: (t) => t.blk },
      { key: "tov", label: "Turnovers", term: "tov", kind: "n", fn: (t) => t.tov, low: true },
      { key: "poss", label: "Possessions", term: "poss", kind: "n", fn: (t) => poss(t) },
    ],
  ],
  [
    "Chances created",
    [
      { key: "sc", label: "Second-chance points", term: "secondchance", kind: "n", fn: (_t, c, sd) => c.chance[sd].second },
      { key: "pot", label: "Points off turnovers", term: "offtov", kind: "n", fn: (_t, c, sd) => c.chance[sd].offTov },
    ],
  ],
];

const HEAD: Record<string, string> = { q1: "Q1", q2: "Q2", q3: "Q3", q4: "Q4", h1: "1st half", h2: "2nd half", ot: "OT", all: "Game" };

type View = "both" | "us" | "opp" | "mg";

/** Every quarter, half and the whole game side by side, for both teams or the margin between them. */
export function PeriodTable({ columns, oppName, single }: { columns: PeriodColumn[]; oppName: string; single: boolean }) {
  const [view, setView] = useState<View>("both");
  const [perGame, setPerGame] = useState(!single);
  const cols = columns.filter((c) => c.games > 0 && (c.id !== "ot" || c.us.pts + c.opp.pts > 0));
  const quarters = cols.filter((c) => /^q\d$|^ot$/.test(c.id));
  const div = (c: PeriodColumn) => (perGame ? Math.max(1, c.games) : 1);

  const scale = (r: Row) =>
    Math.max(
      1,
      ...quarters.map((c) => {
        const a = r.fn(c.us, c, "us");
        const b = r.noOpp ? null : r.fn(c.opp, c, "opp");
        return a === null || b === null ? 0 : Math.abs(a - b) / div(c);
      }),
    );

  const num = (v: number | null, r: Row, c: PeriodColumn) => (v === null ? "–" : r.kind === "p" ? `${Math.round(v * 100)}%` : c1(v / (r.kind === "n" ? div(c) : 1)));

  const cell = (r: Row, c: PeriodColumn, sc: number) => {
    const a = r.fn(c.us, c, "us");
    const b = r.noOpp ? null : r.fn(c.opp, c, "opp");
    if (view === "us") return { h: num(a, r, c) };
    if (view === "opp") return { h: num(b, r, c) };
    if (view === "both")
      return {
        h: (
          <>
            <span className="u">{num(a, r, c)}</span>
            <span className="dot">·</span>
            <span className="o">{num(b, r, c)}</span>
          </>
        ),
      };
    if (a === null || b === null) return { h: "–" };
    const d = a - b;
    const edge = (r.low ? -d : d) / (r.kind === "p" ? 1 : div(c));
    return { h: r.kind === "p" ? sg(Math.round(d * 100)) : sg1(d / div(c)), style: tint(edge, r.kind === "p" ? 0.2 : sc) };
  };

  return (
    <>
      <div className="tools">
        <Seg<View>
          label="Which team"
          value={view}
          onChange={setView}
          options={[
            ["both", "Both teams"],
            ["us", "Evangel"],
            ["opp", "Opponent"],
            ["mg", "Margin"],
          ]}
        />
        {!single && (
          <>
            <span className="sp" />
            <Seg<number>
              label="Per game or total"
              value={perGame ? 1 : 0}
              onChange={(v) => setPerGame(v === 1)}
              options={[
                [1, "Per game"],
                [0, "Total"],
              ]}
            />
          </>
        )}
      </div>
      <div className="tbw">
        <table className="tm">
          <thead>
            <tr>
              <th className="pl" style={{ borderBottom: "2px solid var(--ink)" }} />
              {cols.map((c) => (
                <th key={c.id} className={c.id === "all" ? "sel" : ""} style={{ padding: "11px 9px 6px", borderBottom: "2px solid var(--ink)" }}>
                  {HEAD[c.id] ?? c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {GROUPS.map(([g, rows]) => (
              <GroupRows key={g} title={g} rows={rows} cols={cols} cell={cell} scale={scale} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="fn">
        {view === "mg" ? "Margin is Evangel minus opponent; the colour shows who has the edge, so fewer turnovers reads green." : `Evangel in orange, ${single ? oppName : "opponent"} in blue.`} Opponent assists are not tracked.
        {single ? "" : perGame ? " Every number is an average over the games that reached that period." : ""}
      </p>
    </>
  );
}

function GroupRows({
  title,
  rows,
  cols,
  cell,
  scale,
}: {
  title: string;
  rows: Row[];
  cols: PeriodColumn[];
  cell: (r: Row, c: PeriodColumn, sc: number) => { h: React.ReactNode; style?: React.CSSProperties };
  scale: (r: Row) => number;
}) {
  return (
    <>
      <tr className="grp">
        <th colSpan={cols.length + 1}>{title}</th>
      </tr>
      {rows.map((r) => {
        const sc = scale(r);
        return (
          <tr key={r.key}>
            <th className="pl">{r.term ? <Term k={r.term}>{r.label}</Term> : r.label}</th>
            {cols.map((c) => {
              const x = cell(r, c, sc);
              return (
                <td key={c.id} className={c.id === "all" ? "sel" : ""} style={x.style}>
                  {x.h}
                </td>
              );
            })}
          </tr>
        );
      })}
    </>
  );
}
