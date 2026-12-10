"use client";

import { Fragment, memo, useState } from "react";
import type { WindowStats } from "@/lib/stats/timeline";
import type { PeriodId } from "@/lib/stats/periods";
import { pct, possessions, signed } from "@/lib/stats/derive";
import { Term } from "../term";
import { Seg } from "../season/controls";
import { sideOf, type GameModel, type Side } from "./model";

type Mode = "both" | "us" | "opp" | "mg";

interface Row {
  label: string;
  term?: string;
  key?: boolean;
  /** Number compared between the teams. */
  f: (s: Side, t: Side) => number | null;
  show?: (s: Side, v: number | null) => string;
  /** 1 means higher wins the row, -1 lower, 0 neither. */
  d: 1 | -1 | 0;
  kind: "n" | "pp" | "two";
  fmt?: (v: number) => string;
  /** The other team's number isn't tracked. */
  oppDash?: boolean;
}

const div = (a: number, b: number) => (b > 0 ? a / b : null);
const n0 = (v: number) => String(Math.round(v));
const p0 = (v: number) => pct(v, 0);
const p1 = (v: number) => pct(v, 1);
const f1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1);

const GROUPS: { name: string; sub?: string; rows: Row[] }[] = [
  { name: "Score", rows: [{ label: "Points", term: "pts", key: true, f: (s) => s.pts, d: 1, kind: "n", fmt: n0 }] },
  {
    name: "Four factors",
    sub: "what decides most games",
    rows: [
      { label: "Shooting, eFG%", term: "efg", key: true, f: (s) => div(s.fgm + 0.5 * s.tpm, s.fga), d: 1, kind: "pp", fmt: p1 },
      { label: "Ball security, turnover rate", term: "tovpct", key: true, f: (s) => div(s.tov, s.fga + 0.44 * s.fta + s.tov), d: -1, kind: "pp", fmt: p1 },
      { label: "Second chances, off. reb %", term: "orbpct", key: true, f: (s, t) => div(s.oreb, s.oreb + t.dreb), d: 1, kind: "pp", fmt: p1 },
      { label: "Getting to the line, FTA per FGA", term: "ftr", key: true, f: (s) => div(s.fta, s.fga), d: 1, kind: "two", fmt: (v) => v.toFixed(2) },
    ],
  },
  {
    name: "Shooting",
    rows: [
      { label: "Field goals", term: "fg", f: (s) => s.fgm, show: (s) => `${s.fgm}-${s.fga}`, d: 1, kind: "n" },
      { label: "FG%", term: "fgpct", f: (s) => div(s.fgm, s.fga), d: 1, kind: "pp", fmt: p0 },
      { label: "Threes", f: (s) => s.tpm, show: (s) => `${s.tpm}-${s.tpa}`, d: 1, kind: "n" },
      { label: "3P%", term: "tppct", f: (s) => div(s.tpm, s.tpa), d: 1, kind: "pp", fmt: p0 },
      { label: "Free throws", f: (s) => s.ftm, show: (s) => `${s.ftm}-${s.fta}`, d: 1, kind: "n" },
      { label: "FT%", term: "ftpct", f: (s) => div(s.ftm, s.fta), d: 1, kind: "pp", fmt: p0 },
    ],
  },
  {
    name: "Possessions and where points came from",
    rows: [
      { label: "Possessions", term: "poss", f: (s) => possessions(s), d: 0, kind: "n", fmt: n0 },
      { label: "Points per 100", term: "ortg", f: (s) => div(s.pts * 100, possessions(s)), d: 1, kind: "n", fmt: f1 },
      { label: "Points off turnovers", term: "offtov", f: (s) => s.offTov, d: 1, kind: "n", fmt: n0 },
      { label: "Second-chance points", term: "secondchance", f: (s) => s.second, d: 1, kind: "n", fmt: n0 },
    ],
  },
  {
    name: "Everything else",
    rows: [
      { label: "Rebounds", term: "reb", f: (s) => s.oreb + s.dreb, d: 1, kind: "n", fmt: n0 },
      { label: "Offensive rebounds", term: "oreb", f: (s) => s.oreb, d: 1, kind: "n", fmt: n0 },
      { label: "Assists", term: "ast", f: (s) => s.ast, d: 1, kind: "n", fmt: n0, oppDash: true },
      { label: "Turnovers", term: "tov", f: (s) => s.tov, d: -1, kind: "n", fmt: n0 },
      { label: "Steals", term: "stl", f: (s) => s.stl, d: 1, kind: "n", fmt: n0 },
      { label: "Blocks", term: "blk", f: (s) => s.blk, d: 1, kind: "n", fmt: n0 },
    ],
  },
];

interface Col {
  id: PeriodId | "win";
  label: string;
  ws: WindowStats;
  sel: boolean;
}

const cell = (r: Row, s: Side, v: number | null) => (v === null ? "–" : r.show ? r.show(s, v) : r.fmt ? r.fmt(v) : String(v));

function margin(r: Row, a: number | null, b: number | null): string {
  if (a === null || b === null) return "–";
  const df = a - b;
  if (r.kind === "pp") return signed(Math.round(df * 100));
  if (r.kind === "two") return (df > 0 ? "+" : "") + df.toFixed(2);
  return signed(Math.round(df * 10) / 10);
}

/** Every quarter and half side by side, both teams, one team, or the margin. */
export const TeamTable = memo(function TeamTable({ m, ws, selId, winLabel, onPeriod }: { m: GameModel; ws: WindowStats; selId: PeriodId | null; winLabel: string; onPeriod: (id: PeriodId) => void }) {
  const { usName, oppName } = m.data;
  const [mode, setMode] = useState<Mode>("both");
  const cols: Col[] = m.perList.map((p) => ({ id: p.id, label: p.id === "all" ? "Game" : p.short, ws: p.ws, sel: selId === p.id }));
  if (selId === null) cols.push({ id: "win", label: winLabel, ws, sel: true });

  return (
    <div className="panel">
      <div className="bar" style={{ marginTop: 0 }}>
        <Seg<Mode>
          label="Which team"
          value={mode}
          onChange={setMode}
          options={[
            ["both", "Both teams"],
            ["us", usName],
            ["opp", oppName],
            ["mg", "Margin"],
          ]}
        />
      </div>
      <div className="tbw">
        <table className="tm">
          <thead>
            <tr>
              <th className="pl" scope="col" />
              {cols.map((c) => (
                <th key={c.id} scope="col" className={`${c.sel ? "sel" : ""}${c.id === "win" ? " win" : ""}${c.id === "h1" || c.id === "all" || c.id === "win" ? " gs" : ""}`}>
                  <button type="button" onClick={() => c.id !== "win" && onPeriod(c.id)} aria-pressed={c.sel}>
                    {c.label}
                  </button>
                  <small>
                    {c.ws.us.pts}-{c.ws.opp.pts}
                  </small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {GROUPS.map((g) => (
              <Fragment key={g.name}>
                <tr className="grp">
                  <th className="pl" colSpan={cols.length + 1}>
                    {g.name}
                    {g.sub && <span>{g.sub}</span>}
                  </th>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.label}>
                    <th scope="row" className={`pl${r.key ? " k" : ""}`}>
                      {r.term ? <Term k={r.term}>{r.label}</Term> : r.label}
                    </th>
                    {cols.map((c) => {
                      const S = sideOf(c.ws, 0);
                      const T = sideOf(c.ws, 1);
                      const a = r.f(S, T);
                      const b = r.oppDash ? null : r.f(T, S);
                      const better = a === null || b === null || r.d === 0 ? 0 : (a - b) * r.d > 1e-9 ? 1 : (a - b) * r.d < -1e-9 ? -1 : 0;
                      const cls = `c${c.sel ? " sel" : ""}${c.id === "h1" || c.id === "all" || c.id === "win" ? " gs" : ""}${r.key ? " big" : ""}`;
                      if (mode === "mg") {
                        const w = better === 0 ? "" : better > 0 ? "u" : "o";
                        return (
                          <td key={c.id} className={cls}>
                            <span className={`${w} w`}>{r.oppDash ? "–" : margin(r, a, b)}</span>
                          </td>
                        );
                      }
                      const A = <span className={`u${better > 0 ? " w" : ""}`}>{cell(r, S, a)}</span>;
                      const B = <span className={`o${better < 0 ? " w" : ""}`}>{r.oppDash ? "–" : cell(r, T, b)}</span>;
                      return (
                        <td key={c.id} className={cls}>
                          {mode === "us" ? A : mode === "opp" ? B : (
                            <>
                              {A}
                              <span className="dot">·</span>
                              {B}
                            </>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="fn pad">
        {mode === "mg"
          ? `Margin is ${usName} minus ${oppName}, in percentage points for rates. Orange means ${usName} won the row. `
          : `${usName} in orange, ${oppName} in blue; the bolder number is the one that won that row. `}
        Possessions are estimated as FGA − off. rebounds + turnovers + 0.44 × FTA. {oppName} assists aren&apos;t tracked.
      </p>
    </div>
  );
});
