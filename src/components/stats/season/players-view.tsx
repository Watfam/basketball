"use client";

import Link from "next/link";
import { useState } from "react";
import type { StatLine } from "@/lib/stats/game";
import { Term } from "../term";
import { Seg } from "./controls";
import { Jt } from "./jt";
import { PlayerCard } from "./player-card";
import { c1, mins, pc, sg, sg1, tint, tone } from "./format";

export interface PlayerRow {
  id: string;
  jersey: string;
  name: string;
  line: StatLine;
  href: string;
}

export interface PlayerPeriod {
  id: string;
  label: string;
  rows: PlayerRow[];
  team: StatLine;
  /** Opponent totals, or null where they can't be shown (a situation filter is on). */
  opp: StatLine | null;
}

interface Col {
  k: string;
  l: string;
  t?: string;
  bold?: boolean;
  /** Left rule, to group the shooting columns. */
  gs?: boolean;
  /** Hidden in Team view. */
  tv?: boolean;
  /** Sort value. */
  sv: (l: StatLine, n: number, nt: number, pg: boolean) => number;
  f: (l: StatLine, n: number, nt: number, pg: boolean) => string;
}

const cnt = (v: number, n: number, pg: boolean) => (pg ? c1(v / n) : String(v));
const pair = (a: number, b: number, n: number, pg: boolean) => (pg ? `${c1(a / n)}-${c1(b / n)}` : `${a}-${b}`);
const rate = (a: number, b: number) => (b ? a / b : -1);

const COLS: Col[] = [
  { k: "gp", l: "GP", t: "gp", sv: (l) => l.gp, f: (l) => String(l.gp) },
  { k: "min", l: "MIN", t: "min", tv: true, sv: (l, _n, nt, pg) => (pg ? (nt > 0 ? l.sec / nt : 0) : l.sec), f: (l, _n, nt, pg) => (l.sec ? mins(pg ? l.sec / Math.max(1, nt) : l.sec) : "–") },
  { k: "pts", l: "PTS", t: "pts", bold: true, sv: (l, n, _nt, pg) => (pg ? l.pts / n : l.pts), f: (l, n, _nt, pg) => cnt(l.pts, n, pg) },
  { k: "reb", l: "REB", t: "reb", sv: (l, n, _nt, pg) => (l.oreb + l.dreb) / (pg ? n : 1), f: (l, n, _nt, pg) => cnt(l.oreb + l.dreb, n, pg) },
  { k: "rebp", l: "REB%", t: "rebpct", sv: (l) => rate(l.oreb + l.dreb, l.ro + l.rd), f: (l) => pc(l.oreb + l.dreb, l.ro + l.rd) },
  { k: "ast", l: "AST", t: "ast", sv: (l, n, _nt, pg) => l.ast / (pg ? n : 1), f: (l, n, _nt, pg) => cnt(l.ast, n, pg) },
  { k: "stl", l: "STL", t: "stl", sv: (l, n, _nt, pg) => l.stl / (pg ? n : 1), f: (l, n, _nt, pg) => cnt(l.stl, n, pg) },
  { k: "blk", l: "BLK", t: "blk", sv: (l, n, _nt, pg) => l.blk / (pg ? n : 1), f: (l, n, _nt, pg) => cnt(l.blk, n, pg) },
  { k: "tov", l: "TOV", t: "tov", sv: (l, n, _nt, pg) => l.tov / (pg ? n : 1), f: (l, n, _nt, pg) => cnt(l.tov, n, pg) },
  { k: "fg", l: "FG", t: "fg", gs: true, sv: (l) => l.fgm, f: (l, n, _nt, pg) => pair(l.fgm, l.fga, n, pg) },
  { k: "fgp", l: "FG%", t: "fgpct", sv: (l) => rate(l.fgm, l.fga), f: (l) => pc(l.fgm, l.fga) },
  { k: "tp", l: "3P", sv: (l) => l.tpm, f: (l, n, _nt, pg) => pair(l.tpm, l.tpa, n, pg) },
  { k: "tpp", l: "3P%", t: "tppct", sv: (l) => rate(l.tpm, l.tpa), f: (l) => pc(l.tpm, l.tpa) },
  { k: "ft", l: "FT", sv: (l) => l.ftm, f: (l, n, _nt, pg) => pair(l.ftm, l.fta, n, pg) },
  { k: "ftp", l: "FT%", t: "ftpct", sv: (l) => rate(l.ftm, l.fta), f: (l) => pc(l.ftm, l.fta) },
  { k: "efg", l: "eFG%", t: "efg", sv: (l) => (l.fga ? (l.fgm + 0.5 * l.tpm) / l.fga : -1), f: (l) => (l.fga ? `${Math.round(((l.fgm + 0.5 * l.tpm) / l.fga) * 100)}%` : "–") },
  { k: "pm", l: "+/-", t: "pm", gs: true, tv: true, sv: (l, _n, nt, pg) => (l.sec ? (l.pf - l.pa) / (pg && nt > 0 ? nt : 1) : -999), f: () => "" },
];

type View = "cards" | "table";

/** Player cards or a sortable table, for the whole game or any single quarter or half. */
export function PlayersView({ periods, untimed, note }: { periods: PlayerPeriod[]; untimed: boolean; note?: string }) {
  const [per, setPer] = useState(periods[0]?.id ?? "all");
  const [view, setView] = useState<View>("cards");
  const [pg, setPg] = useState(true);
  const [sort, setSort] = useState("pts");
  const [dir, setDir] = useState(-1);
  const cur = periods.find((p) => p.id === per) ?? periods[0];
  if (!cur) return <div className="empty">No players match this window.</div>;

  const sortCol = COLS.find((c) => c.k === sort) ?? COLS[2];
  const nn = (l: StatLine) => Math.max(1, l.gp);
  const rows = cur.rows.slice().sort((a, b) => dir * (sortCol.sv(a.line, nn(a.line), a.line.timedGp, pg) - sortCol.sv(b.line, nn(b.line), b.line.timedGp, pg)) || b.line.pts - a.line.pts);
  const cards = cur.rows.slice().sort((a, b) => b.line.pts - a.line.pts);
  const tl = cur.team;
  const ol = cur.opp;
  const g = Math.max(1, tl.gp || 1);

  const sortBy = (k: string) => {
    if (k === sort) setDir(-dir);
    else {
      setSort(k);
      setDir(-1);
    }
  };

  return (
    <>
      <div className="bar">
        <div className="tabs" role="group" aria-label="Period">
          {periods.map((p) => (
            <button key={p.id} type="button" aria-pressed={p.id === cur.id} onClick={() => setPer(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="tools">
        <Seg<View>
          label="Cards or table"
          value={view}
          onChange={setView}
          options={[
            ["cards", "Cards"],
            ["table", "Table"],
          ]}
        />
        <span className="sp" />
        <Seg<number>
          label="Per game or total"
          value={pg ? 1 : 0}
          onChange={(v) => setPg(v === 1)}
          options={[
            [1, "Per game"],
            [0, "Total"],
          ]}
        />
      </div>

      {cur.rows.length === 0 ? (
        <div className="empty">No players match this window.</div>
      ) : view === "cards" ? (
        <>
          <div className="pgrid">
            {cards.map((r) => (
              <PlayerCard key={r.id} jersey={r.jersey} name={r.name} line={r.line} mode={pg ? "game" : "total"} href={r.href} />
            ))}
          </div>
          <p className="fn">
            Cards show {pg ? "per-game averages" : "totals"}.<span className="tv-hide"> The coloured band and corner number are plus-minus per game: green when the team outscored opponents with this player on the floor.</span> Underlined labels open their definition.
          </p>
        </>
      ) : (
        <>
          <div className="tbw">
            <table className="box">
              <thead>
                <tr>
                  <th className="hd pl">Player</th>
                  {COLS.map((c) => (
                    <th key={c.k} className={`hd${c.gs ? " gs" : ""}${sort === c.k ? " s" : ""}${c.tv ? " tv-hide" : ""}`}>
                      <span className="hd2">
                        {c.t ? <Term k={c.t}>{c.l}</Term> : c.l}
                        <button type="button" className={`srt${sort === c.k ? " s" : ""}`} aria-label={`Sort by ${c.l}`} onClick={() => sortBy(c.k)}>
                          {sort === c.k ? (dir < 0 ? "▼" : "▲") : "↕"}
                        </button>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const l = r.line;
                  const n = nn(l);
                  const nt = l.timedGp;
                  return (
                    <tr key={r.id}>
                      <td className="pl">
                        <Link href={r.href} style={{ display: "inline-flex", alignItems: "center" }}>
                          <Jt jersey={r.jersey} />
                          {r.name}
                        </Link>
                      </td>
                      {COLS.map((c) => {
                        const cls = `${c.bold ? "b" : ""}${c.gs ? " gs" : ""}${c.tv ? " tv-hide" : ""}`.trim();
                        if (c.k === "pm") {
                          if (!l.sec)
                            return (
                              <td key={c.k} className={`pm ${cls}`}>
                                –
                              </td>
                            );
                          const v = (l.pf - l.pa) / (pg && nt > 0 ? nt : 1);
                          return (
                            <td key={c.k} className={`pm ${v > 0 ? "pos" : v < 0 ? "neg" : ""} ${cls}`} style={tint(v, pg ? 8 : 15)}>
                              {pg ? sg1(v) : sg(Math.round(v))}
                            </td>
                          );
                        }
                        return (
                          <td key={c.k} className={cls || undefined}>
                            {c.f(l, n, nt, pg)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th className="pl">Evangel</th>
                  {COLS.map((c) => {
                    const cls = `${c.gs ? "gs" : ""}${c.tv ? " tv-hide" : ""}`.trim() || undefined;
                    if (c.k === "gp") return <td key={c.k}>{tl.gp || ""}</td>;
                    if (c.k === "min" || c.k === "rebp") return <td key={c.k} className={cls}>–</td>;
                    if (c.k === "pm") {
                      const v = (tl.pf - tl.pa) / (pg ? g : 1);
                      return (
                        <td key={c.k} className={`${tone(v)} ${cls ?? ""}`}>
                          {pg ? sg1(v) : sg(Math.round(v))}
                        </td>
                      );
                    }
                    return (
                      <td key={c.k} className={cls}>
                        {c.f(tl, g, g, pg)}
                      </td>
                    );
                  })}
                </tr>
                {ol && (
                  <tr className="opp">
                    <th className="pl">Opponent</th>
                    {COLS.map((c) => {
                      const cls = `${c.gs ? "gs" : ""}${c.tv ? " tv-hide" : ""}`.trim() || undefined;
                      if (c.k === "gp") return <td key={c.k}>{ol.gp || ""}</td>;
                      if (c.k === "min" || c.k === "pm" || c.k === "ast" || c.k === "rebp")
                        return (
                          <td key={c.k} className={cls}>
                            –
                          </td>
                        );
                      return (
                        <td key={c.k} className={cls}>
                          {c.f(ol, g, g, pg)}
                        </td>
                      );
                    })}
                  </tr>
                )}
              </tfoot>
            </table>
          </div>
          <p className="fn">
            Tap a column name for its definition, or the arrow to sort.<span className="tv-hide"> Plus-minus is team points scored minus allowed while the player was on the floor.</span>
            {ol ? " Opponent assists are not tracked." : ""}
          </p>
        </>
      )}
      {note && <p className="fn">{note}</p>}
      {untimed && <p className="fn tv-hide">Games tracked without a clock have no minutes or plus-minus, so those columns cover only the timed games.</p>}
    </>
  );
}
