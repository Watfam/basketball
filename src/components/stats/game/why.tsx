"use client";

import { memo, type CSSProperties } from "react";
import { explainWindow, type WindowStats } from "@/lib/stats/timeline";
import type { PeriodId } from "@/lib/stats/periods";
import { Term } from "../term";
import { pct } from "@/lib/stats/derive";
import { sideOf, type GameModel, type Sel, type Side } from "./model";

const WHY_TABS: PeriodId[] = ["all", "q1", "q2", "q3", "q4", "h1", "h2", "ot"];

const seg = (v: number, bg: string, hatched?: boolean) =>
  v > 0 ? (
    <div key={bg + v} className={hatched ? "h" : undefined} style={{ flex: v, background: bg }}>
      {v >= 2 ? v : ""}
    </div>
  ) : null;

const mixed = (c: string, k: number) => `color-mix(in srgb, ${c} ${k}%, var(--surface))`;

function MixCard({ s, name, ink, c, ws, side, usName, oppName, run }: { s: Side; name: string; ink: string; c: string; ws: WindowStats; side: 0 | 1; usName: string; oppName: string; run: boolean }) {
  const half = Math.max(0, s.pts - s.offTov - s.second);
  const how = explainWindow(ws, side, usName, oppName);
  return (
    <div>
      <h4 style={{ color: ink }}>
        {name} scoring{run ? " · the run" : ""}
      </h4>
      <div className="legend">
        <span>Twos / threes / free throws</span>
      </div>
      <div className="stack" role="img" aria-label={`${s.two} on twos, ${s.three} on threes, ${s.ft} at the line`}>
        {seg(s.two, c)}
        {seg(s.three, mixed(c, 68))}
        {seg(s.ft, mixed(c, 38))}
      </div>
      <div className="legend">
        <span>{s.two / 2} twos</span>
        <span>{s.three / 3} threes</span>
        <span>{s.ft} free throws</span>
      </div>
      <div className="legend" style={{ marginTop: 12 }}>
        <span>Where it came from</span>
      </div>
      <div className="stack" role="img" aria-label={`${s.offTov} off turnovers, ${s.second} second chance, ${half} half court`}>
        {seg(s.offTov, c)}
        {seg(s.second, mixed(c, 62))}
        {seg(half, mixed(c, 38), true)}
      </div>
      <div className="legend">
        <span>{s.offTov} off turnovers</span>
        <span>{s.second} second chance</span>
        <span>{half} half court</span>
      </div>
      <ul style={{ marginTop: 10 }}>
        {how.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

/** Who won the stretch you picked and why, in numbers and in words. */
export const Why = memo(function Why({ m, ws, sel, selId, onPeriod }: { m: GameModel; ws: WindowStats; sel: Sel | null; selId: PeriodId | null; onPeriod: (id: PeriodId) => void }) {
  const { usName, oppName } = m.data;
  const us = sideOf(ws, 0);
  const them = sideOf(ws, 1);
  const run = sel?.side != null ? sel.side : null;
  const d = ws.us.pts - ws.opp.pts;
  const custom = selId === null;
  const customLabel = sel ? sel.label : "Game so far";
  const where = sel === null ? "game so far" : selId === "all" ? "full game" : sel.label;

  const sideNum = (s: 0 | 1) => (run === null ? (s === 0 ? ws.us.pts : ws.opp.pts) : run === s ? (s === 0 ? us.pts : them.pts) : 0);
  const winner = d >= 0 ? 0 : 1;
  const how = explainWindow(ws, run ?? winner, usName, oppName);
  const wName = (run ?? winner) === 0 ? usName : oppName;
  const last = how[how.length - 1] ?? "";

  let chipCls = "even";
  let chipTxt = "Even";
  let text: string;
  if (run !== null) {
    chipCls = run === 0 ? "pos" : "neg";
    chipTxt = `${wName} ${sideNum(run)}-0 run`;
    text = `${wName} ran off ${sideNum(run)} straight. ${last} ${how[1] ?? ""}`.trim();
  } else {
    const span = sel === null ? "the game so far" : selId === "all" ? "the game" : sel.kind === "period" ? `the ${sel.label}` : "this stretch";
    chipCls = d > 0 ? "pos" : d < 0 ? "neg" : "even";
    chipTxt = d > 0 ? `Won by ${d}` : d < 0 ? `Lost by ${-d}` : "Even";
    text = d === 0 ? `Even. ${how[1] ?? ""} ${last}`.trim() : `${wName} won ${span} by ${Math.abs(d)}. ${how[1] ?? ""} ${last}`.trim();
  }

  const rows: { n: string; term?: string; a: string; b: string; av: number; bv: number }[] = [
    { n: "Points", term: "pts", a: String(us.pts), b: String(them.pts), av: us.pts, bv: them.pts },
    { n: "Field goals", term: "fg", a: `${us.fgm}-${us.fga}`, b: `${them.fgm}-${them.fga}`, av: us.fgm, bv: them.fgm },
    { n: "Threes", a: `${us.tpm}-${us.tpa}`, b: `${them.tpm}-${them.tpa}`, av: us.tpm, bv: them.tpm },
    { n: "Free throws", a: `${us.ftm}-${us.fta}`, b: `${them.ftm}-${them.fta}`, av: us.ftm, bv: them.ftm },
    { n: "Effective FG%", term: "efg", a: pct(us.fga ? (us.fgm + 0.5 * us.tpm) / us.fga : null), b: pct(them.fga ? (them.fgm + 0.5 * them.tpm) / them.fga : null), av: us.fga ? (us.fgm + 0.5 * us.tpm) / us.fga : 0, bv: them.fga ? (them.fgm + 0.5 * them.tpm) / them.fga : 0 },
    { n: "Turnovers", term: "tov", a: String(us.tov), b: String(them.tov), av: us.tov, bv: them.tov },
    { n: "Off. rebounds", term: "oreb", a: String(us.oreb), b: String(them.oreb), av: us.oreb, bv: them.oreb },
    { n: "Steals", term: "stl", a: String(us.stl), b: String(them.stl), av: us.stl, bv: them.stl },
    { n: "Points off turnovers", term: "offtov", a: String(us.offTov), b: String(them.offTov), av: us.offTov, bv: them.offTov },
    { n: "Second-chance points", term: "secondchance", a: String(us.second), b: String(them.second), av: us.second, bv: them.second },
  ];
  const width = (v: number, o: number): CSSProperties => ({ width: `${(v / (Math.max(v, o) || 1)) * 100}%` });
  const tabs = WHY_TABS.filter((id) => m.per[id]);
  const order: (0 | 1)[] = run === 1 ? [1, 0] : [0, 1];

  return (
    <div className="panel">
      <div className="head2">
        <div className="tabs" role="group" aria-label="What drove it, by period">
          {tabs.map((id) => (
            <button key={id} type="button" aria-pressed={selId === id} onClick={() => onPeriod(id)}>
              {id === "all" ? "Full game" : m.per[id].label}
            </button>
          ))}
          {custom && (
            <button type="button" aria-pressed tabIndex={-1} style={{ cursor: "default" }}>
              {customLabel}
            </button>
          )}
        </div>
      </div>
      <p className="fn pad" style={{ margin: 0, paddingBottom: 0 }}>
        Both teams, {where}. Pick a quarter or half; the box score and team numbers follow.
      </p>
      <div className="verdict">
        <div className="sb">
          <div>
            <small style={{ color: "var(--us-ink)" }}>{usName}</small>
            <b style={{ color: "var(--us-ink)" }}>{sideNum(0)}</b>
          </div>
          <i>–</i>
          <div>
            <small style={{ color: "var(--them-ink)" }}>{oppName}</small>
            <b style={{ color: "var(--them-ink)" }}>{sideNum(1)}</b>
          </div>
          <span className={`chip ${chipCls}`}>{chipTxt}</span>
        </div>
        <p>{text}</p>
      </div>
      <div className="cmp">
        <div className="hd">
          <span style={{ color: "var(--us-ink)" }}>{usName}</span>
          <span style={{ color: "var(--them-ink)" }}>{oppName}</span>
        </div>
        {rows.map((r) => (
          <div className="cr" key={r.n}>
            <span className="v">{r.a}</span>
            <span className="n">{r.term ? <Term k={r.term}>{r.n}</Term> : r.n}</span>
            <span className="v r">{r.b}</span>
            <div className="b">
              <i>
                <u style={width(r.av, r.bv)} />
              </i>
              <i>
                <u style={width(r.bv, r.av)} />
              </i>
            </div>
          </div>
        ))}
      </div>
      <div className="mix">
        {order.map((s) => (
          <MixCard
            key={s}
            s={s === 0 ? us : them}
            name={s === 0 ? usName : oppName}
            ink={s === 0 ? "var(--us-ink)" : "var(--them-ink)"}
            c={s === 0 ? "var(--us)" : "var(--them)"}
            ws={ws}
            side={s}
            usName={usName}
            oppName={oppName}
            run={run === s}
          />
        ))}
      </div>
    </div>
  );
});
