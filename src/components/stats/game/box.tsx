"use client";

import Link from "next/link";
import { memo, useMemo, useState } from "react";
import { emptyLine, type StatLine } from "@/lib/stats/game";
import type { WindowStats } from "@/lib/stats/timeline";
import type { PeriodId } from "@/lib/stats/periods";
import { pct } from "@/lib/stats/derive";
import { Term } from "../term";
import { useStatsFrame, useTeamView } from "../stats-frame";
import { Seg } from "../season/controls";
import { Jt } from "../season/jt";
import { sg, tint, tintColor } from "../season/format";
import { mmss, type GameModel } from "./model";

const BOX_TABS: PeriodId[] = ["all", "q1", "q2", "q3", "q4", "h1", "h2", "ot"];

const div = (a: number, b: number) => (b > 0 ? a / b : null);

interface C {
  k: string;
  l: string;
  t?: string;
  gs?: boolean;
  bold?: boolean;
  clk?: boolean;
  get: (l: StatLine) => number | null;
  show: (l: StatLine, v: number | null) => string;
}

const num = (l: StatLine, v: number | null) => (v === null ? "–" : String(v));
const rate = (l: StatLine, v: number | null) => (v === null ? "–" : pct(v, 0));
const made = (a: (l: StatLine) => number, b: (l: StatLine) => number) => (l: StatLine) => `${a(l)}-${b(l)}`;

const COLS: C[] = [
  { k: "sec", l: "MIN", t: "min", clk: true, get: (l) => (l.sec > 0 ? l.sec : null), show: (_, v) => (v === null ? "–" : mmss(v)) },
  { k: "pts", l: "PTS", t: "pts", bold: true, get: (l) => l.pts, show: num },
  { k: "reb", l: "REB", t: "reb", get: (l) => l.oreb + l.dreb, show: num },
  { k: "rbp", l: "REB%", t: "rebpct", get: (l) => div(l.oreb + l.dreb, l.ro + l.rd), show: rate },
  { k: "ast", l: "AST", t: "ast", get: (l) => l.ast, show: num },
  { k: "stl", l: "STL", t: "stl", get: (l) => l.stl, show: num },
  { k: "blk", l: "BLK", t: "blk", get: (l) => l.blk, show: num },
  { k: "tov", l: "TO", t: "tov", get: (l) => l.tov, show: num },
  { k: "fg", l: "FG", t: "fg", gs: true, get: (l) => l.fgm, show: (l) => made((x) => x.fgm, (x) => x.fga)(l) },
  { k: "fgp", l: "FG%", t: "fgpct", get: (l) => div(l.fgm, l.fga), show: rate },
  { k: "tp", l: "3P", t: "fg", get: (l) => l.tpm, show: (l) => made((x) => x.tpm, (x) => x.tpa)(l) },
  { k: "tpp", l: "3P%", t: "tppct", get: (l) => div(l.tpm, l.tpa), show: rate },
  { k: "ft", l: "FT", get: (l) => l.ftm, show: (l) => made((x) => x.ftm, (x) => x.fta)(l) },
  { k: "ftp", l: "FT%", t: "ftpct", get: (l) => div(l.ftm, l.fta), show: rate },
  { k: "efg", l: "eFG%", t: "efg", gs: true, get: (l) => div(l.fgm + 0.5 * l.tpm, l.fga), show: rate },
  { k: "ts", l: "TS%", t: "ts", get: (l) => div(l.pts, 2 * (l.fga + 0.44 * l.fta)), show: rate },
  { k: "tor", l: "TO%", t: "tovpct", get: (l) => div(l.tov, l.tp), show: rate },
  { k: "pm", l: "+/-", t: "pm", gs: true, clk: true, get: (l) => (l.pf || l.pa ? l.pf - l.pa : null), show: (_, v) => (v === null ? "–" : sg(v)) },
];

/** Box score for whatever stretch of the game is picked: sortable table or cards. */
export const Box = memo(function Box({ m, ws, sel, selId, onPeriod }: { m: GameModel; ws: WindowStats; sel: { label: string } | null; selId: PeriodId | null; onPeriod: (id: PeriodId) => void }) {
  const { data } = m;
  const tv = useTeamView();
  const frame = useStatsFrame();
  const [view, setView] = useState<"table" | "cards">("table");
  const [sort, setSort] = useState<{ k: string; dir: 1 | -1 }>({ k: "sec", dir: -1 });
  const clocked = m.clocked;
  const boxMin = !clocked && !!data.lineSec && selId === "all";
  const showMin = !tv && (clocked || boxMin);
  const showPm = !tv && clocked;

  const rows = useMemo(() => {
    return data.players
      .map((p) => {
        const base = ws.players[p.id] ?? emptyLine();
        const l: StatLine = boxMin ? { ...base, sec: data.lineSec?.[p.id] ?? 0 } : base;
        return { p, l };
      })
      .filter(({ l }) => l.sec > 0 || l.pts || l.fga || l.fta || l.oreb || l.dreb || l.ast || l.stl || l.blk || l.tov);
  }, [data.players, data.lineSec, ws, boxMin]);

  const cols = COLS.filter((c) => (c.k === "sec" ? showMin : c.k === "pm" ? showPm : true));
  const sortKey = cols.some((c) => c.k === sort.k) ? sort.k : "pts";
  const sorted = useMemo(() => {
    const c = COLS.find((x) => x.k === sortKey) ?? COLS[1];
    return [...rows].sort((a, b) => {
      const x = c.get(a.l);
      const y = c.get(b.l);
      if (x === null && y === null) return b.l.pts - a.l.pts;
      if (x === null) return 1;
      if (y === null) return -1;
      return (x - y) * sort.dir || b.l.sec - a.l.sec || b.l.pts - a.l.pts;
    });
  }, [rows, sortKey, sort.dir]);

  const sortBy = (k: string) => setSort((s) => (s.k === k ? { k, dir: (s.dir * -1) as 1 | -1 } : { k, dir: -1 }));
  const tabs = BOX_TABS.filter((id) => m.per[id]);
  const cardRows = [...rows].sort((a, b) => (showMin ? b.l.sec - a.l.sec : b.l.pts - a.l.pts) || b.l.pts - a.l.pts);

  return (
    <div className="panel">
      <div className="bar" style={{ marginTop: 0 }}>
        <div className="tabs" role="group" aria-label="Box score period">
          {tabs.map((id) => (
            <button key={id} type="button" aria-pressed={selId === id} onClick={() => onPeriod(id)}>
              {id === "all" ? "Game" : m.per[id].label}
            </button>
          ))}
          {selId === null && (
            <button type="button" aria-pressed tabIndex={-1} style={{ cursor: "default" }}>
              {sel ? sel.label : "Game so far"}
            </button>
          )}
        </div>
        <Seg<"table" | "cards">
          label="Box score layout"
          value={view}
          onChange={setView}
          options={[
            ["table", "Table"],
            ["cards", "Cards"],
          ]}
        />
      </div>
      {rows.length === 0 ? (
        <div className="empty pad">No one has a stat in this stretch.</div>
      ) : view === "table" ? (
        <div className="tbw">
          <table className="box">
            <thead>
              <tr>
                <th className="hd pl">Player</th>
                {cols.map((c) => (
                  <th key={c.k} className={`hd${c.gs ? " gs" : ""}${sortKey === c.k ? " s" : ""}${c.clk ? " tv-hide" : ""}`}>
                    <span className="hd2">
                      {c.t ? <Term k={c.t}>{c.l}</Term> : c.l}
                      <button type="button" className={`srt${sortKey === c.k ? " s" : ""}`} aria-label={`Sort by ${c.l}`} onClick={() => sortBy(c.k)}>
                        {sortKey === c.k ? (sort.dir < 0 ? "▼" : "▲") : "↕"}
                      </button>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map(({ p, l }) => (
                <tr key={p.id}>
                  <td className="pl">
                    <Link href={p.href} style={{ display: "inline-flex", alignItems: "center" }}>
                      <Jt jersey={p.jersey} />
                      {p.name}
                    </Link>
                  </td>
                  {cols.map((c) => {
                    const v = c.get(l);
                    const cls = `${c.bold ? "b" : ""}${c.gs ? " gs" : ""}${c.clk ? " tv-hide" : ""}`.trim();
                    if (c.k === "pm")
                      return (
                        <td key={c.k} className={`pm ${v === null ? "" : v > 0 ? "pos" : v < 0 ? "neg" : ""} ${cls}`} style={v === null ? undefined : tint(v, 10)}>
                          {c.show(l, v)}
                        </td>
                      );
                    return (
                      <td key={c.k} className={cls || undefined}>
                        {c.show(l, v)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              {[
                { name: data.usName, l: ws.us, cls: undefined },
                { name: data.oppName, l: ws.opp, cls: "opp" },
              ].map((r) => (
                <tr key={r.name} className={r.cls}>
                  <th className="pl">{r.name}</th>
                  {cols.map((c) => {
                    const cls = `${c.gs ? "gs" : ""}${c.clk ? " tv-hide" : ""}`.trim();
                    if (c.clk) return <td key={c.k} className={cls} />;
                    return (
                      <td key={c.k} className={cls || undefined}>
                        {c.show(r.l, c.get(r.l))}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
      ) : (
        <div className="pgrid pad">
          {cardRows.map(({ p, l }) => {
            const pm = l.pf - l.pa;
            return (
              <div key={p.id} className="pcard" style={{ "--c": showPm ? tintColor(pm, 8) : "var(--neutral)" } as React.CSSProperties}>
                <div className="band" />
                <div className="in">
                  <div className="top">
                    <span className="num">{p.jersey}</span>
                    {showPm && <span className={`pm ${pm > 0 ? "pos" : pm < 0 ? "neg" : ""}`}>{sg(pm)}</span>}
                  </div>
                  <div className="nm">
                    <Link href={p.href}>{p.name}</Link>
                  </div>
                  <div className="big">
                    <div>
                      {l.pts}
                      <small>PTS</small>
                    </div>
                    <div>
                      {l.oreb + l.dreb}
                      <small>REB</small>
                    </div>
                    <div>
                      {l.ast}
                      <small>AST</small>
                    </div>
                  </div>
                  <dl>
                    <div>
                      <dt>FG</dt>
                      <dd>
                        {l.fgm}-{l.fga}
                      </dd>
                    </div>
                    <div>
                      <dt>3P</dt>
                      <dd>
                        {l.tpm}-{l.tpa}
                      </dd>
                    </div>
                    <div>
                      <dt>FT</dt>
                      <dd>
                        {l.ftm}-{l.fta}
                      </dd>
                    </div>
                    <div>
                      <dt>STL</dt>
                      <dd>{l.stl}</dd>
                    </div>
                    <div>
                      <dt>TO</dt>
                      <dd className={l.tov >= 3 ? "bad" : undefined}>{l.tov}</dd>
                    </div>
                    <div>
                      <dt>{showMin ? "MIN" : "BLK"}</dt>
                      <dd>{showMin ? mmss(l.sec) : l.blk}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="fn pad">
        {showPm && "Plus-minus is the score while that player was on the floor; the shading follows it. "}
        TS% = points ÷ (2 × (FGA + 0.44 × FTA)). TO% = his turnovers ÷ our possessions while he was on the floor. Tap a heading to sort, or the arrow beside it; the heading opens its definition.{" "}
        <button type="button" className="lk" onClick={() => frame?.openGuide(null)}>
          Open the Stat guide
        </button>
      </p>
    </div>
  );
});
