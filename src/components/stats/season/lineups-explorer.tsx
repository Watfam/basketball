"use client";

import { useMemo, useState } from "react";
import {
  FOCUSES,
  METRICS,
  MIN_SEC,
  bestFit,
  focusOf,
  focusScores,
  groupHistory,
  metricValue,
  playerStat,
  project,
  typical,
  type BuilderData,
  type BuilderPlayer,
  type Focus,
  type LiteLineup,
  type Metric,
  type MetricKey,
} from "@/lib/stats/builder";
import { Term } from "../term";
import { Seg } from "./controls";
import { Jt } from "./jt";
import { c1, mins, sg1, tint } from "./format";

/** One five- or two-player group, with the quarter-by-quarter margin the rows show. */
export interface GroupRow extends LiteLineup {
  netByQuarter: number[];
}

export interface Who {
  jersey: string;
  name: string;
}

type Tab = "best" | "pairs" | "build";
type SortKey = "net" | "time" | "off" | "def";

const SIZE = 5;
const TOP = 12;
const last = (name: string) => name.split(" ").slice(-1)[0] ?? name;
const whole = (sec: number) => Math.max(1, Math.round(sec / 60));

const SORTS: readonly (readonly [SortKey, string])[] = [
  ["net", "Net rating"],
  ["time", "Time together"],
  ["off", "Offense"],
  ["def", "Defense"],
];
const MINS: readonly (readonly [number, string])[] = [
  [0, "Any"],
  [120, "2 min"],
  [300, "5 min"],
  [600, "10 min"],
];

const nullLast = (a: number | null, b: number | null, dir: 1 | -1) => (a === null ? (b === null ? 0 : 1) : b === null ? -1 : dir * (b - a));

function order(rows: GroupRow[], by: SortKey): GroupRow[] {
  const f: Record<SortKey, (a: GroupRow, b: GroupRow) => number> = {
    net: (a, b) => nullLast(a.net, b.net, 1),
    time: (a, b) => b.sec - a.sec || b.possUs - a.possUs,
    off: (a, b) => nullLast(a.ortg, b.ortg, 1),
    def: (a, b) => nullLast(a.drtg, b.drtg, -1),
  };
  return [...rows].sort((a, b) => f[by](a, b) || b.sec - a.sec || b.possUs - a.possUs);
}

const netText = (v: number | null) => (v === null ? "–" : v > 0 ? `+${Math.round(v)}` : String(Math.round(v)));

function Jerseys({ ids, who }: { ids: string[]; who: Record<string, Who> }) {
  return (
    <span className="jts">
      {ids.map((id) => (
        <Jt key={id} sm jersey={who[id]?.jersey ?? "?"} name={who[id]?.name} />
      ))}
    </span>
  );
}

function RowBody({ r, who, hint }: { r: GroupRow; who: Record<string, Who>; hint?: string }) {
  return (
    <>
      <Jerseys ids={r.players} who={who} />
      <span className="lm">
        <b>{r.sec > 0 ? mins(r.sec) : "–"}</b>
        <small>together</small>
      </span>
      <span className="ln" style={{ ...(r.net === null ? {} : tint(r.net, 30)), padding: "6px 4px", textAlign: "center", opacity: r.possUs < 10 ? 0.6 : 1 }}>
        <b>{netText(r.net)}</b>
        <small style={{ color: "inherit", opacity: 0.8 }}>NET /100</small>
      </span>
      <span className="lo">
        {r.pf}-{r.pa} in {r.games} {r.games === 1 ? "game" : "games"} · offense {r.ortg === null ? "–" : Math.round(r.ortg)} · defense {r.drtg === null ? "–" : Math.round(r.drtg)}
        {hint && (
          <>
            <br />
            <span className="try">{hint}</span>
          </>
        )}
      </span>
      <span className="lq">
        {r.netByQuarter.slice(0, 4).map((v, i) => (
          <span key={i} style={v === 0 ? undefined : tint(v, 10)}>
            {v === 0 ? "–" : sg1(v)}
          </span>
        ))}
      </span>
    </>
  );
}

/** Best groups and pairs, ranked, plus the builder that projects any five you pick. */
export function LineupsExplorer({
  rows,
  pairs,
  who,
  data,
  initial,
  initialFocus,
  where,
}: {
  rows: GroupRow[];
  pairs: GroupRow[];
  who: Record<string, Who>;
  data: BuilderData;
  initial: string[];
  initialFocus: Focus;
  where: string;
}) {
  const byId = useMemo(() => new Map(data.players.map((p) => [p.id, p])), [data.players]);
  const [tab, setTab] = useState<Tab>(() => (initial.length ? "build" : "best"));
  const [sort, setSort] = useState<SortKey>("net");
  const [minSec, setMinSec] = useState(120);
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<string[]>(() => initial.filter((id) => byId.has(id)).slice(0, SIZE));
  const [focus, setFocus] = useState<Focus>(initialFocus);
  const [win, setWin] = useState<"quarter" | "half" | "game">("quarter");

  const sync = (ids: string[], f: Focus) => {
    const url = new URL(window.location.href);
    if (ids.length) url.searchParams.set("p", ids.join(","));
    else url.searchParams.delete("p");
    if (f === "balanced") url.searchParams.delete("focus");
    else url.searchParams.set("focus", f);
    window.history.replaceState(null, "", url);
  };
  const choose = (ids: string[]) => {
    setPicked(ids);
    sync(ids, focus);
  };
  const toggle = (id: string) => choose(picked.includes(id) ? picked.filter((x) => x !== id) : picked.length < SIZE ? [...picked, id] : picked);
  const pickFocus = (f: Focus) => {
    setFocus(f);
    sync(picked, f);
  };
  const open = (ids: string[]) => {
    choose(ids.filter((id) => byId.has(id)).slice(0, SIZE));
    setTab("build");
  };

  const source = tab === "pairs" ? pairs : rows;
  const ranked = useMemo(() => order(source.filter((r) => r.sec >= minSec), sort), [source, minSec, sort]);
  const shown = all ? ranked : ranked.slice(0, TOP);

  const sec = win === "game" ? data.gameSec : win === "half" ? data.gameSec / 2 : data.gameSec / 4;
  const scores = useMemo(() => focusScores(data.players, focus, data.team), [data.players, focus, data.team]);
  const ordered = useMemo(
    () => [...data.players].sort((a, b) => (scores.has(b.id) ? 1 : 0) - (scores.has(a.id) ? 1 : 0) || (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) || b.sec - a.sec),
    [data.players, scores],
  );
  const group = picked.map((id) => byId.get(id)).filter((p): p is BuilderPlayer => !!p);
  const full = group.length === SIZE;
  const spec = focusOf(focus);
  const mine = useMemo(() => project(group, sec), [group, sec]);
  const ref = useMemo(() => typical(data.team, sec), [data.team, sec]);
  const history = useMemo(() => (full ? groupHistory(rows, picked) : null), [full, rows, picked]);

  return (
    <>
      <div className="bar">
        <div className="tabs" role="group" aria-label="Lineup view">
          {(
            [
              ["best", "Best groups"],
              ["pairs", "Pairs"],
              ["build", "Build a lineup"],
            ] as const
          ).map(([id, l]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {tab !== "build" ? (
        <>
          <div className="tools">
            <Seg<SortKey> label="Sort by" value={sort} onChange={setSort} options={SORTS} />
            <span className="sp" />
            <span className="lbl">At least</span>
            <Seg<number>
              label="Minimum time together"
              value={minSec}
              onChange={(v) => {
                setMinSec(v);
                setAll(false);
              }}
              options={MINS}
            />
          </div>
          <div className="panel">
            {shown.length === 0 ? (
              <div className="empty">
                {source.length === 0
                  ? `No ${tab === "pairs" ? "pairs" : "groups"} are logged in ${where}.`
                  : `No ${tab === "pairs" ? "pairs" : "groups"} have played ${minSec / 60} minutes together in this window. Lower the minimum above.`}
              </div>
            ) : (
              shown.map((r) => (
                <button key={r.key} type="button" className="lrow" onClick={() => open(r.players)}>
                  <RowBody r={r} who={who} hint={r.players.length === SIZE ? "Try in the builder" : "Open in the builder"} />
                </button>
              ))
            )}
          </div>
          {ranked.length > TOP && (
            <p className="fn">
              Showing {shown.length} of {ranked.length}.{" "}
              <button type="button" className="lk" onClick={() => setAll(!all)}>
                {all ? "Show the top 12" : `Show all ${ranked.length}`}
              </button>
            </p>
          )}
          <p className="fn">
            <Term k="netper100">Net</Term> is points scored minus allowed per 100 possessions. The four boxes are the net points in Q1 to Q4. A faded rating comes from under 10 possessions, so treat it as noise. Tap a row to load it in the builder.
          </p>
        </>
      ) : data.players.length === 0 ? (
        <div className="empty">The builder needs games tracked with a clock, so it knows how long each player was on the floor. None of {where} have one.</div>
      ) : (
        <>
          <div className="panel">
            <div className="builder">
              <p className="lbl" style={{ margin: "10px 0 0" }}>
                Pick up to five
              </p>
              <div className="row">
                {ordered.map((p) => {
                  const on = picked.includes(p.id);
                  return (
                    <button key={p.id} type="button" className="pick-btn" aria-pressed={on} disabled={!on && full} onClick={() => toggle(p.id)}>
                      <Jt sm pick jersey={p.jersey || "?"} name={p.name} />
                      {last(p.name)}
                      {p.sec < MIN_SEC && <small style={{ fontWeight: 600, opacity: 0.7 }}>&lt;{Math.round(MIN_SEC / 60)} min</small>}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="ctr">
              <span className="lbl">Fill the rest for</span>
              <Seg<Focus> label="Lineup focus" value={focus} onChange={pickFocus} options={FOCUSES.map((f) => [f.id, f.label] as const)} />
              <button type="button" className="btn" disabled={full || scores.size < SIZE} onClick={() => choose([...picked, ...bestFit(data.players, focus, picked, data.team, SIZE)])}>
                Fill
              </button>
              <button type="button" className="btn ghost" disabled={picked.length === 0} onClick={() => choose([])}>
                Clear
              </button>
            </div>
            <div className="ctr" style={{ paddingTop: 0 }}>
              <span className="lbl">Together for</span>
              <Seg<"quarter" | "half" | "game">
                label="How long they play"
                value={win}
                onChange={setWin}
                options={[
                  ["quarter", "A quarter"],
                  ["half", "A half"],
                  ["game", "A game"],
                ]}
              />
            </div>
            <div className="lead5">
              {group.map((p) => (
                <button key={p.id} type="button" className="jt-btn" aria-label={`Take ${p.name} out`} onClick={() => choose(picked.filter((x) => x !== p.id))} style={{ background: "none", border: 0, padding: 0 }}>
                  <Jt pick jersey={p.jersey || "?"} name={p.name} />
                </button>
              ))}
              <span style={{ fontSize: 12, marginLeft: 4, color: "var(--mute)" }}>
                {group.length} of {SIZE} · projected over {win === "game" ? "a game" : win === "half" ? "a half" : "a quarter"} ({mins(sec)})
              </span>
            </div>

            {full ? (
              <Projection mine={mine} typ={ref} focusKeys={Object.keys(spec.weights) as MetricKey[]} sec={sec} />
            ) : (
              <div className="empty">{group.length === 0 ? "Pick players, or press Fill to let the focus choose five." : `${SIZE - group.length} more to go. Pick them, or press Fill to let the focus choose.`}</div>
            )}
          </div>
          <p className="fn">
            {spec.blurb} Each player&apos;s own rates while on the floor, added up. The black tick is what the team does in the same time. Green beats it, red falls short. Players under {Math.round(MIN_SEC / 60)} minutes are never filled in for you. Based on {data.games} timed {data.games === 1 ? "game" : "games"} in {where}.
          </p>

          {full && history && (
            <>
              <div className="sub-h">
                <h3>What really happened</h3>
              </div>
              <div className="panel">
                {history.exact ? (
                  <div className="lrow" style={{ cursor: "default" }}>
                    <RowBody r={history.exact as GroupRow} who={who} />
                  </div>
                ) : (
                  <div className="empty">This exact five has not played together in this window.</div>
                )}
                {history.close.map((l) => (
                  <button key={l.key} type="button" className="lrow" onClick={() => open(l.players)}>
                    <RowBody r={l as GroupRow} who={who} hint={`Shares four players · ${l.sec > 0 ? `${whole(l.sec)} min` : `${Math.round(l.possUs)} poss`} together`} />
                  </button>
                ))}
              </div>
              {history.exact && history.exact.possUs < 10 && <p className="fn">That is under 10 possessions, so it is mostly noise.</p>}
              <Brings group={group} sec={sec} />
            </>
          )}
        </>
      )}
    </>
  );
}

const SHORT: Partial<Record<MetricKey, string>> = { pts: "PTS", reb: "REB", ast: "AST", stl: "STL", tov: "TOV" };
const SHOWN: MetricKey[] = ["pts", "efg", "oreb", "dreb", "ast", "stl", "blk", "tov", "pa", "net"];
const isPct = (m: Metric) => m.kind === "pct";

function Projection({ mine, typ, focusKeys, sec }: { mine: ReturnType<typeof project>; typ: ReturnType<typeof typical>; focusKeys: MetricKey[]; sec: number }) {
  const net = mine.pf - mine.pa;
  const refNet = typ.pf - typ.pa;
  const turn = mine.tov > typ.tov * 1.05 && mine.tov - typ.tov >= 0.5;
  return (
    <>
      <div className="pjh">
        <div>
          <b className={net > 0.05 ? "pos" : net < -0.05 ? "neg" : ""}>{sg1(net)}</b>
          <small>
            <Term k="pm">Projected plus / minus</Term>
          </small>
        </div>
        <p>
          Scores <b>{c1(mine.pf)}</b>, allows <b>{c1(mine.pa)}</b>
          <br />
          Team average over {mins(sec)}: <b>{sg1(refNet)}</b>
        </p>
      </div>
      {turn && (
        <p className="warnp">
          Ball security: about {c1(mine.tov)} turnovers over {mins(sec)}, {c1(mine.tov - typ.tov)} more than the team average. Each one is a possession given away.
        </p>
      )}
      <div className="proj">
        {SHOWN.map((k) => {
          const m = METRICS.find((x) => x.key === k);
          if (!m) return null;
          const a = metricValue(mine, k);
          const b = metricValue(typ, k);
          const pct = isPct(m);
          const d = a === null || b === null ? 0 : pct ? (a - b) * 100 : a - b;
          const flat = pct ? Math.abs(d) < 0.5 : Math.abs(d) < 0.05;
          const good = m.better === "high" ? d > 0 : d < 0;
          const color = a === null || b === null || flat ? "var(--mute)" : good ? "var(--good)" : "var(--bad)";
          const fmt = (v: number | null) => (v === null ? "–" : pct ? `${Math.round(v * 100)}%` : k === "net" ? sg1(v) : c1(v));
          let fill: React.CSSProperties = { display: "none" };
          let tick: number | null = null;
          if (a !== null) {
            if (k === "net") {
              const scale = Math.max(Math.abs(a), Math.abs(b ?? 0), 1) * 1.4;
              const w = (Math.abs(a) / scale) * 50;
              fill = { left: a >= 0 ? "50%" : `${50 - w}%`, width: `${w}%`, background: color };
              tick = b === null ? null : 50 + (b / scale) * 50;
            } else {
              const max = Math.max(a, b ?? 0) * 1.2;
              fill = { width: max > 0 ? `${Math.min(100, (a / max) * 100)}%` : "0%", background: color };
              tick = b !== null && max > 0 ? Math.min(100, (b / max) * 100) : null;
            }
          }
          const on = focusKeys.includes(k);
          return (
            <div className="pj" key={k}>
              <span className="n" style={on ? undefined : { fontWeight: 600, color: "var(--dim)" }}>
                {m.term ? <Term k={m.term}>{m.label}</Term> : m.label}
              </span>
              <span className="tr" aria-hidden>
                {k === "net" && <em className="mid" />}
                <i style={fill} />
                {tick !== null && <u style={{ left: `calc(${tick}% - 1px)` }} />}
              </span>
              <span className="v">
                {fmt(a)}
                <small>typical {fmt(b)}</small>
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}

function Brings({ group, sec }: { group: BuilderPlayer[]; sec: number }) {
  const keys = ["pts", "reb", "ast", "stl", "tov"] as MetricKey[];
  const rows = group.map((p) => ({ p, v: keys.map((k) => playerStat(p, k, sec) ?? 0) }));
  const top = keys.map((k, i) => {
    const col = rows.map((r) => r.v[i]);
    return k === "tov" ? Math.min(...col) : Math.max(...col);
  });
  return (
    <>
      <div className="sub-h">
        <h3>Who brings what</h3>
        <p className="note">Each player&apos;s rate over {mins(sec)} on the floor. The best in each column is bold.</p>
      </div>
      <div className="tbw">
        <table className="box">
          <thead>
            <tr>
              <th className="hd pl">Player</th>
              {keys.map((k) => (
                <th key={k} className="hd" style={{ padding: "11px 9px 6px" }}>
                  {SHORT[k]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, v }) => (
              <tr key={p.id}>
                <td className="pl">
                  <span style={{ display: "inline-flex", alignItems: "center" }}>
                    <Jt sm jersey={p.jersey || "?"} />
                    {last(p.name)}
                  </span>
                </td>
                {v.map((x, i) => (
                  <td key={keys[i]} className={x === top[i] ? "b" : undefined}>
                    {c1(x)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
