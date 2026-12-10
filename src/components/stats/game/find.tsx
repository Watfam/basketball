"use client";

import { memo, useMemo } from "react";
import { rangeLabel, runTags, windowStats, type Span } from "@/lib/stats/timeline";
import { KILL_SHOT } from "@/lib/stats/team-stats";
import { useTeamView } from "../stats-frame";
import { Seg } from "../season/controls";
import { Jt } from "../season/jt";
import { sg, tintColor } from "../season/format";
import { jerseyTag, mmss, type GameModel, type Sel } from "./model";

export type FindTab = "runs" | "lineups" | "dry";
export type RunFilter = "all" | "them" | "us" | "kill";

const lastName = (n: string) => n.replace(/^\S+\s/, "") || n;
const MAX_PICK = 5;

export interface FindProps {
  m: GameModel;
  sel: Sel | null;
  tab: FindTab;
  onTab: (t: FindTab) => void;
  runFilter: RunFilter;
  onRunFilter: (f: RunFilter) => void;
  picked: string[];
  found: Span[];
  onRun: (i: number) => void;
  onFive: (ids: string[]) => void;
  onPick: (id: string) => void;
  onStretch: (i: number) => void;
  onAllStretches: () => void;
  onDrought: (i: number) => void;
}

/** Jump the chart to a run, to every minute a group shared the floor, or to a dry spell. */
export const Find = memo(function Find(p: FindProps) {
  const { m, sel, picked, found } = p;
  const { data, tl } = m;
  const { usName, oppName } = data;
  const tv = useTeamView();
  const tab: FindTab = tv && p.tab === "lineups" ? "runs" : p.tab;
  const nameOf = (id: string) => data.players.find((x) => x.id === id);

  const runWs = useMemo(() => data.runs.map((_, i) => windowStats(tl, [m.runSpans[i]])), [data.runs, tl, m.runSpans]);
  const runList = useMemo(
    () =>
      data.runs
        .map((r, i) => ({ r, i }))
        .filter(({ r }) => (p.runFilter === "all" ? true : p.runFilter === "kill" ? r.pts >= KILL_SHOT : p.runFilter === "us" ? r.side === 0 : r.side === 1))
        .sort((a, b) => b.r.pts - a.r.pts || a.i - b.i),
    [data.runs, p.runFilter],
  );
  const foundWs = useMemo(() => (found.length ? windowStats(tl, found) : null), [tl, found]);
  const netBy = useMemo(() => Object.fromEntries(m.rotation.map((r) => [r.id, r.net])), [m.rotation]);
  const narrowed = sel?.kind === "lineup" && sel.spans.length === 1 && found.length > 1;

  const tabs: [FindTab, string][] = [
    ["runs", `Runs (${data.runs.length})`],
    ...(tv ? [] : ([["lineups", "Lineups"]] as [FindTab, string][])),
    ["dry", "Dry spells"],
  ];

  return (
    <div className="panel">
      <div className="head2">
        <Seg<FindTab> label="Find a moment by" value={tab} onChange={p.onTab} options={tabs} />
        {tab === "runs" && (
          <Seg<RunFilter>
            label="Which runs"
            value={p.runFilter}
            onChange={p.onRunFilter}
            options={[
              ["all", "All"],
              ["them", "Their runs"],
              ["us", "Our runs"],
              ["kill", `Kill shots (${KILL_SHOT}+)`],
            ]}
          />
        )}
      </div>

      {tab === "runs" &&
        (runList.length === 0 ? (
          <div className="empty">No runs like that in this game.</div>
        ) : (
          runList.map(({ r, i }) => {
            const ws = runWs[i];
            const top = Object.entries(ws.players)
              .filter(([, l]) => l.sec > 0)
              .sort((a, b) => b[1].sec - a[1].sec)
              .slice(0, 5);
            const kill = r.pts >= KILL_SHOT;
            const nm = r.side === 0 ? usName : oppName;
            return (
              <button key={i} type="button" className="runrow" aria-pressed={sel?.kind === "run" && sel.run === i} onClick={() => p.onRun(i)}>
                <span className={`runbadge ${r.side === 0 ? "us" : "them"}${kill ? " kill" : ""}`}>
                  {r.pts}-0<small>{nm.slice(0, 4).toUpperCase()}</small>
                </span>
                <span>
                  <span className="t">
                    {nm} · {rangeLabel(tl, m.flowSec[Math.max(0, r.from - 1)], m.flowSec[r.to])}
                    {kill && <span className={`tag k${r.side === 1 ? " t2" : ""}`}>Kill shot</span>}
                  </span>
                  <span className="d" style={{ display: "block" }}>
                    {runTags(ws, r.side, usName, oppName).join(" · ")}
                  </span>
                  {top.length > 0 && (
                    <span className="mini tv-hide">
                      {top.map(([id, l]) => {
                        const pl = nameOf(id);
                        return pl ? <Jt key={id} sm jersey={pl.jersey} name={pl.name} tint={tintColor(l.pf - l.pa, 8)} /> : null;
                      })}
                      <span className="mute">most minutes</span>
                    </span>
                  )}
                </span>
              </button>
            );
          })
        ))}

      {tab === "lineups" && (
        <>
          {m.fives.length === 0 ? (
            <div className="empty">Needs a game clock. This game was tracked without one.</div>
          ) : (
            <>
              <p className="lbl pad" style={{ paddingBottom: 0 }}>
                Most-used fives · tap one to see when they played
              </p>
              <div className="fives">
                {m.fives.map((f) => {
                  const on = picked.length === f.players.length && f.players.every((id) => picked.includes(id));
                  return (
                    <button key={f.key} type="button" className="five" aria-pressed={on} onClick={() => p.onFive(on ? [] : f.players)}>
                      <span className="jts">
                        {f.players.map((id) => {
                          const pl = nameOf(id);
                          return pl ? <Jt key={id} sm jersey={pl.jersey} name={pl.name} tint={tintColor(netBy[id] ?? 0, 9)} /> : null;
                        })}
                      </span>
                      <span className="m">
                        <span>{mmss(f.sec)} together</span>
                        <b className={f.net > 0 ? "pos" : f.net < 0 ? "neg" : ""}>{sg(f.net)}</b>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="builder">
                <p className="lbl">Or build a group · {picked.length} of up to {MAX_PICK} chosen. One player works too</p>
                <div className="row">
                  {m.rotation.map((r) => {
                    const pl = nameOf(r.id);
                    if (!pl) return null;
                    const on = picked.includes(r.id);
                    return (
                      <button key={r.id} type="button" className="pick-btn" aria-pressed={on} disabled={!on && picked.length >= MAX_PICK} onClick={() => p.onPick(r.id)}>
                        <Jt sm pick={on} jersey={pl.jersey} tint={on ? undefined : tintColor(r.net, 9)} />
                        {lastName(pl.name)}
                      </button>
                    );
                  })}
                </div>
              </div>
              {picked.length > 0 &&
                (found.length === 0 || !foundWs ? (
                  <div className="found">
                    <div className="top">That group was never on the floor together.</div>
                  </div>
                ) : (
                  <div className="found">
                    <div className="top">
                      <span>
                        <b>
                          Together for {mmss(foundWs.sec)} in {found.length} stretch{found.length === 1 ? "" : "es"}
                        </b>{" "}
                        · {foundWs.us.pts}-{foundWs.opp.pts} ({sg(foundWs.us.pts - foundWs.opp.pts)})
                      </span>
                      {narrowed ? (
                        <button type="button" className="lk" onClick={p.onAllStretches}>
                          Back to all {found.length} stretches
                        </button>
                      ) : (
                        <span className="mute">Everything below now shows this group</span>
                      )}
                    </div>
                    {found.map((sp, i) => {
                      const w = windowStats(tl, [sp]);
                      const d = w.us.pts - w.opp.pts;
                      return (
                        <button key={i} type="button" className="s" onClick={() => p.onStretch(i)}>
                          <span>{rangeLabel(tl, sp.s0, sp.s1)}</span>
                          <span>{mmss(sp.s1 - sp.s0)}</span>
                          <span>
                            {w.us.pts}-{w.opp.pts} ({sg(d)})
                          </span>
                        </button>
                      );
                    })}
                    <p className="fn pad" style={{ margin: 0 }}>
                      Hatched on the rotation lane. Tap one stretch to read just that one. {jerseyTag(data.players, picked)}
                    </p>
                  </div>
                ))}
            </>
          )}
        </>
      )}

      {tab === "dry" &&
        (data.droughts.length === 0 ? (
          <div className="empty">{m.clocked ? "No scoreless stretch of 3 minutes or more." : "Needs a game clock. This game was tracked without one."}</div>
        ) : (
          <>
            <p className="lbl pad" style={{ paddingBottom: 6 }}>
              Stretches of 3+ minutes without an {usName} score
            </p>
            {data.droughts.map((d, i) => {
              const sp = m.droughtSpans[i];
              const five = d.lineups[0];
              return (
                <button key={i} type="button" className="runrow" aria-pressed={sel?.kind === "drought" && sel.run === i} onClick={() => p.onDrought(i)}>
                  <span className="runbadge ink">
                    {mmss(d.sec)}
                    <small>NO SCORE</small>
                  </span>
                  <span>
                    <span className="t">
                      {usName} · {rangeLabel(tl, sp.s0, sp.s1)}
                    </span>
                    <span className="d" style={{ display: "block" }}>
                      {d.fgm} of {d.fga} shooting, {d.tov} turnover{d.tov === 1 ? "" : "s"}; {oppName} scored {d.oppPts}.
                    </span>
                    {five && (
                      <span className="mini tv-hide">
                        {five.players.map((id) => {
                          const pl = nameOf(id);
                          return pl ? <Jt key={id} sm jersey={pl.jersey} name={pl.name} /> : null;
                        })}
                        <span className="mute">most-used five, {mmss(five.sec)}</span>
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </>
        ))}
    </div>
  );
});
