"use client";

import { useEffect, useRef, useState } from "react";
import { TREND_GROUPS, type MetricTrend, type TeamTrends, type TrendGame } from "@/lib/stats/team-trends";
import { Section } from "./section";
import { c1, dlabel, firstWord } from "./format";

const show = (m: Pick<MetricTrend, "fmt">, v: number | null) => (v === null ? "–" : m.fmt === "pct" ? `${Math.round(v * 100)}%` : c1(v));
const short = (g: TrendGame) => {
  const w = firstWord(g.opponent);
  return `${g.location === "away" ? "@" : ""}${w.length > 8 ? `${w.slice(0, 7)}.` : w}`;
};

/** A tick step of 1, 2 or 5 times a power of ten that lands about four gridlines in the range. */
function niceStep(range: number): number {
  const rough = range / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const f = rough / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
}

const H = 236;
const TOP = 30;
const BASE = H - 52;
const LEFT = 40;
const COL = 54;

function Chart({ m, games }: { m: MetricTrend; games: TrendGame[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [m.key, games.length]);

  const nums = [...m.values, ...m.rolling, m.season].filter((v): v is number => v !== null);
  if (nums.length === 0) return <div className="empty">Nothing to chart for this stat yet.</div>;
  let lo = Math.min(...nums);
  let hi = Math.max(...nums);
  if (hi - lo < (m.fmt === "pct" ? 0.04 : 2)) {
    const mid = (hi + lo) / 2;
    lo = mid - (m.fmt === "pct" ? 0.02 : 1);
    hi = mid + (m.fmt === "pct" ? 0.02 : 1);
  }
  const step = niceStep(hi - lo);
  let dLo = Math.floor(lo / step) * step;
  let dHi = Math.ceil(hi / step) * step;
  if (m.fmt === "pct") {
    dLo = Math.max(0, dLo);
    dHi = Math.min(1, dHi);
  } else dLo = Math.max(0, dLo);
  const ticks: number[] = [];
  for (let t = dLo; t <= dHi + step / 1000; t += step) ticks.push(Math.round(t / step) * step);

  const W = Math.max(340, LEFT + games.length * COL + 16);
  const y = (v: number) => BASE - ((v - dLo) / (dHi - dLo)) * (BASE - TOP);
  const x = (i: number) => LEFT + i * COL + COL / 2;
  const roll = m.rolling.map((v, i) => (v === null ? null : { x: x(i), y: y(v) })).filter((p): p is { x: number; y: number } => p !== null);
  const path = m.values.map((v, i) => (v === null ? null : { x: x(i), y: y(v) })).filter((p): p is { x: number; y: number } => p !== null);
  const dense = games.length > 12;

  return (
    <div className="trscroll" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} style={{ minWidth: W }} className="block" role="img" aria-label={`${m.label} in each game, season ${show(m, m.season)}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={LEFT - 4} x2={W} y1={y(t)} y2={y(t)} style={{ stroke: "var(--line)" }} />
            <text x={LEFT - 8} y={y(t) + 3.5} textAnchor="end" fontSize={10} fontWeight={700} style={{ fill: "var(--mute)" }}>
              {show(m, t)}
            </text>
          </g>
        ))}
        {m.season !== null && (
          <g>
            <line x1={LEFT - 4} x2={W} y1={y(m.season)} y2={y(m.season)} strokeDasharray="5 4" strokeWidth={1.4} style={{ stroke: "var(--dim)" }} />
            <text x={W - 4} y={y(m.season) - 5} textAnchor="end" fontSize={10} fontWeight={800} style={{ fill: "var(--dim)" }}>
              season {show(m, m.season)}
            </text>
          </g>
        )}
        {path.length > 1 && <polyline points={path.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" strokeWidth={1.2} style={{ stroke: "var(--line2)" }} />}
        {roll.length > 1 && <polyline points={roll.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" strokeWidth={2.6} strokeLinejoin="round" strokeLinecap="round" style={{ stroke: "var(--ink)" }} />}
        {games.map((g, i) => {
          const v = m.values[i];
          const fill = g.result === "W" ? "var(--good)" : g.result === "L" ? "var(--bad)" : "var(--mute)";
          return (
            <g key={g.key}>
              {v === null ? (
                <text x={x(i)} y={BASE - 6} textAnchor="middle" fontSize={11} style={{ fill: "var(--mute)" }}>
                  –
                </text>
              ) : (
                <>
                  <circle cx={x(i)} cy={y(v)} r={5.5} strokeWidth={2} style={{ fill, stroke: "var(--surface)" }} />
                  <text x={x(i)} y={y(v) - 10} textAnchor="middle" fontSize={dense ? 10 : 11.5} fontWeight={800} style={{ fill: "var(--ink)", paintOrder: "stroke", stroke: "var(--surface)", strokeWidth: 3 }}>
                    {show(m, v)}
                  </text>
                </>
              )}
              <text x={x(i)} y={BASE + 16} textAnchor="middle" fontSize={10} fontWeight={800} style={{ fill: "var(--dim)" }}>
                {short(g)}
              </text>
              <text x={x(i)} y={BASE + 29} textAnchor="middle" fontSize={9.5} style={{ fill: "var(--mute)" }}>
                {dlabel(g.date)}
              </text>
              <text x={x(i)} y={BASE + 42} textAnchor="middle" fontSize={9.5} fontWeight={800} style={{ fill: g.result === "W" ? "var(--good-ink)" : g.result === "L" ? "var(--bad-ink)" : "var(--mute)" }}>
                {g.result} {g.us}-{g.opp}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Spark({ m }: { m: MetricTrend }) {
  const nums = m.values.filter((v): v is number => v !== null);
  if (nums.length < 2) return <svg viewBox="0 0 100 26" className="spark" aria-hidden />;
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);
  const span = hi - lo || 1;
  const n = m.values.length;
  const px = (i: number) => 3 + (i / (n - 1)) * 94;
  const py = (v: number) => 23 - ((v - lo) / span) * 20;
  const pts = m.values.map((v, i) => (v === null ? null : { x: px(i), y: py(v) })).filter((p): p is { x: number; y: number } => p !== null);
  const last = pts[pts.length - 1];
  return (
    <svg viewBox="0 0 100 26" className="spark" aria-hidden preserveAspectRatio="none">
      <polyline points={pts.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" strokeWidth={1.6} strokeLinejoin="round" style={{ stroke: "var(--dim)" }} vectorEffect="non-scaling-stroke" />
      <circle cx={last.x} cy={last.y} r={2.4} style={{ fill: "var(--ink)" }} />
    </svg>
  );
}

function Move({ m, long }: { m: MetricTrend; long?: boolean }) {
  if (m.move === null) return <span className="mv">{long ? "Needs 5 games to call a direction" : ""}</span>;
  if (m.move === "steady") return <span className="mv">{long ? `Steady: last 3 ${show(m, m.recent)}, before ${show(m, m.before)}` : "steady"}</span>;
  const arrow = m.move === "up" ? "▲" : "▼";
  const cls = m.better ? "dchip pos" : "dchip neg";
  return (
    <span className="mv">
      <span className={cls}>
        {arrow} {show(m, m.recent)}
      </span>
      <span className="mute"> {long ? `last 3, against ${show(m, m.before)} before` : "last 3"}</span>
    </span>
  );
}

export function TrendsView({ data, teamName }: { data: TeamTrends; teamName: string }) {
  const [sel, setSel] = useState("fg");
  const panel = useRef<HTMLDivElement>(null);
  const { games, metrics } = data;
  const m = metrics.find((x) => x.key === sel) ?? metrics[0];

  if (games.length < 2) {
    return (
      <Section first id="tr" title="Trends" note="Game by game, oldest to newest.">
        <div className="panel">
          <div className="empty">Trends start with the second game. {teamName} has {games.length} logged so far.</div>
        </div>
      </Section>
    );
  }

  const pick = (key: string) => {
    setSel(key);
    const el = panel.current;
    if (el && el.getBoundingClientRect().top < 70) el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };

  return (
    <Section first id="tr" title="Trends" note={`${teamName}, every game, oldest to newest. Tap any stat below to chart it.`}>
      <div className="panel trc" ref={panel}>
        <div className="trh">
          <div>
            <span className="lbl">{TREND_GROUPS.find((g) => g.id === m.group)?.label}</span>
            <h3>{m.label}</h3>
          </div>
          <div className="trv">
            <b>{show(m, m.season)}</b>
            <span>season</span>
          </div>
        </div>
        <p className="trhint">
          {m.hint} <Move m={m} long />
        </p>
        <Chart m={m} games={games} />
        <p className="trkey">
          <span><i className="dw" /> win</span>
          <span><i className="dl" /> loss</span>
          <span><i className="rl" /> 3-game average</span>
          <span><i className="av" /> season</span>
        </p>
      </div>

      {TREND_GROUPS.map((grp) => (
        <div key={grp.id}>
          <div className="sub-h">
            <h3>{grp.label}</h3>
            <p className="note">{grp.note}</p>
          </div>
          <div className="tgrid">
            {metrics
              .filter((x) => x.group === grp.id)
              .map((x) => (
                <button key={x.key} type="button" className="tt" aria-pressed={x.key === m.key} onClick={() => pick(x.key)}>
                  <span className="lbl">{x.label}</span>
                  <b>{show(x, x.season)}</b>
                  <Spark m={x} />
                  <Move m={x} />
                </button>
              ))}
          </div>
        </div>
      ))}
      <p className="fn">
        Percentages are weighted by attempts, so a 2-for-2 night does not count the same as 8-for-20. The arrow compares the last three games with every game before them, and only shows when the gap is bigger than the normal game-to-game noise would produce on its own. Green is good for us, red is not.
      </p>
    </Section>
  );
}
