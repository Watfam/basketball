"use client";

import { KILL_SHOT } from "@/lib/stats/team-stats";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { FlowPoint, Run } from "@/lib/stats/game";
import type { GameLog } from "@/lib/stats/types";
import { describeEvent, momentLabel, periodEdges, periodLabel, pointAt, timeLabel, totalSeconds, winProbAt } from "@/lib/stats/describe";
import { Segmented } from "./chips";

const PAD_L = 34;
const PAD_R = 10;
const PANEL_GAP = 26;
const H_SCORE = 130;
const H_LEAD = 84;
const H_WP = 100;
const TOP = 20;
const H_TOTAL = TOP + H_SCORE + PANEL_GAP + H_LEAD + PANEL_GAP + H_WP + 22;

const US = "var(--accent)";
const OPP = "var(--foreground-mute)";

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(360);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(280, Math.floor(el.clientWidth))));
    ro.observe(el);
    setW(Math.max(280, Math.floor(el.clientWidth)));
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const pctText = (p: number) => `${Math.round(p * 100)}%`;

export function GameFlow({ log, flow, runs, teamName, opponent }: { log: GameLog; flow: FlowPoint[]; runs: Run[]; teamName: string; opponent: string }) {
  const [t, setT] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [dur, setDur] = useState<"20" | "60" | "8">("20");
  const [wrapRef, W] = useWidth();
  const uid = useId().replace(/:/g, "");
  const dragging = useRef(false);

  const total = totalSeconds(log) || 1;
  const edges = useMemo(() => periodEdges(log), [log]);
  const PW = W - PAD_L - PAD_R;
  const x = useCallback((tt: number) => PAD_L + tt * PW, [PW]);

  const idx = pointAt(flow, t);
  const cur = flow[idx];
  const final = flow[flow.length - 1];
  const atEnd = idx === flow.length - 1;

  // The live lead and win chance at an arbitrary moment: last score, with the clock still running.
  const wpNow = atEnd ? final.wp : winProbAt(log, cur.us - cur.opp, t * total);

  // Playback.
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  });
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    let pos = tRef.current;
    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      pos = Math.min(1, pos + dt / Number(dur));
      setT(pos);
      if (pos >= 1) setPlaying(false);
      else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, dur]);

  const toggle = () => {
    if (!playing && t >= 1) setT(0);
    setPlaying((p) => !p);
  };
  const jump = (k: number) => {
    setPlaying(false);
    setT(flow[Math.max(0, Math.min(flow.length - 1, k))].t);
  };

  // Scales.
  const maxScore = Math.max(10, ...flow.map((p) => Math.max(p.us, p.opp)));
  const scoreTop = Math.ceil(maxScore / 10) * 10;
  const yScore = (v: number) => TOP + H_SCORE - (v / scoreTop) * H_SCORE;
  const leadTop = TOP + H_SCORE + PANEL_GAP;
  const maxLead = Math.max(8, ...flow.map((p) => Math.abs(p.us - p.opp)));
  const leadRange = Math.ceil(maxLead / 4) * 4;
  const yLead = (v: number) => leadTop + H_LEAD / 2 - (v / leadRange) * (H_LEAD / 2);
  const wpTop = leadTop + H_LEAD + PANEL_GAP;
  const yWp = (p: number) => wpTop + H_WP - p * H_WP;

  // Paths.
  const scorePath = (key: "us" | "opp") => {
    let d = `M${x(0)},${yScore(0)}`;
    let prev = 0;
    for (let k = 1; k < flow.length; k++) {
      d += `H${x(flow[k].t)}V${yScore(flow[k][key])}`;
      prev = flow[k][key];
    }
    return d + `H${x(1)}` + (prev ? "" : "");
  };

  const leadPaths = useMemo(() => {
    const zero = yLead(0);
    let line = `M${x(0)},${zero}`;
    let prev = 0;
    for (let k = 1; k < flow.length; k++) {
      const v = flow[k].us - flow[k].opp;
      line += `H${x(flow[k].t)}V${yLead(v)}`;
      prev = v;
    }
    line += `H${x(1)}`;
    const area = `${line}V${zero}H${x(0)}Z`;
    return { area, last: prev };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow, PW, leadRange]);

  const trend = useMemo(() => {
    const N = 120;
    const win = 120 / total;
    const lead = (tt: number) => {
      const f = flow[pointAt(flow, Math.max(0, tt))];
      return f.us - f.opp;
    };
    let d = "";
    for (let k = 0; k <= N; k++) {
      const tt = k / N;
      let sum = 0;
      let n = 0;
      for (let j = 0; j <= 6; j++) {
        sum += lead(Math.max(0, tt - (win * j) / 6));
        n++;
      }
      d += `${k === 0 ? "M" : "L"}${x(tt)},${yLead(sum / n)}`;
    }
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow, PW, leadRange, total]);

  const wpPath = useMemo(() => {
    const pts: [number, number][] = [[0, 0.5]];
    for (let k = 0; k < flow.length - 1; k++) {
      const a = flow[k];
      const b = flow[k + 1];
      const lead = a.us - a.opp;
      const span = b.sec - a.sec;
      const steps = Math.max(1, Math.min(24, Math.ceil(span / 20)));
      for (let s = 0; s < steps; s++) {
        const frac = s / steps;
        const sec = a.sec + span * frac;
        pts.push([a.t + (b.t - a.t) * frac, k === 0 && s === 0 ? 0.5 : winProbAt(log, lead, sec)]);
      }
      pts.push([b.t, b.wp]);
    }
    pts.push([1, final.wp]);
    const line = pts.map(([tt, p], k) => `${k === 0 ? "M" : "L"}${x(tt)},${yWp(p)}`).join("");
    return { line, area: `${line}V${yWp(0.5)}H${x(0)}Z` };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow, log, PW]);

  const onPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const tt = Math.max(0, Math.min(1, (e.clientX - r.left - PAD_L) / PW));
    setPlaying(false);
    setT(tt);
  };

  const feed = useMemo(() => {
    const rows: number[] = [];
    for (let k = idx; k >= 1 && rows.length < 8; k--) rows.push(k);
    return rows;
  }, [idx]);

  const swings = useMemo(
    () =>
      flow
        .map((p, k) => ({ p, k }))
        .filter(({ k }) => k > 0)
        .sort((a, b) => Math.abs(b.p.dwp) - Math.abs(a.p.dwp))
        .slice(0, 5),
    [flow],
  );

  const lead = cur.us - cur.opp;
  const leaderText = lead === 0 ? "Tied" : lead > 0 ? `${teamName} +${lead}` : `${opponent} +${-lead}`;
  const lastPlay = idx > 0 ? describeEvent(log, log.events[cur.i]) : "Tip-off";
  const curX = x(t);
  const curLead = cur.us - cur.opp;

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">
              {t >= 1 ? "Final" : momentLabel(log, t)}
              {playing && <span className="ml-2 text-accent">Replaying</span>}
            </p>
            <p className="mt-1 flex items-baseline gap-3 font-display leading-none text-foreground tabular-nums">
              <span className="text-4xl text-accent">{cur.us}</span>
              <span className="text-xl text-foreground-mute">–</span>
              <span className="text-4xl">{cur.opp}</span>
            </p>
            <p className="mt-1.5 text-xs font-bold text-foreground-dim">
              {teamName} vs {opponent} · {leaderText}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">{teamName} win chance</p>
            <p className="font-display text-4xl leading-none text-foreground tabular-nums">{pctText(wpNow)}</p>
            <div className="mt-1.5 h-1.5 w-28 overflow-hidden rounded-full bg-raised">
              <div className="h-full rounded-full" style={{ width: `${wpNow * 100}%`, background: US }} />
            </div>
          </div>
        </div>
        <p className="mt-3 truncate text-xs text-foreground-dim">
          <span className="font-bold text-foreground">Last score:</span> {lastPlay}
          {idx > 0 && ` (${timeLabel(log, cur)})`}
        </p>
      </div>

      <div ref={wrapRef} className="rounded-2xl border border-line bg-surface p-1">
        <svg
          width={W}
          height={H_TOTAL}
          viewBox={`0 0 ${W} ${H_TOTAL}`}
          className="block max-w-full touch-pan-y select-none"
          role="img"
          aria-label={`Game flow: score, lead and win probability. ${teamName} ${final.us}, ${opponent} ${final.opp}.`}
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            onPointer(e);
          }}
          onPointerMove={(e) => dragging.current && onPointer(e)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
        >
          <defs>
            <clipPath id={`${uid}-pos`}>
              <rect x={PAD_L} y={leadTop} width={PW} height={H_LEAD / 2} />
            </clipPath>
            <clipPath id={`${uid}-neg`}>
              <rect x={PAD_L} y={leadTop + H_LEAD / 2} width={PW} height={H_LEAD / 2} />
            </clipPath>
            <clipPath id={`${uid}-wpu`}>
              <rect x={PAD_L} y={wpTop} width={PW} height={H_WP / 2} />
            </clipPath>
            <clipPath id={`${uid}-wpd`}>
              <rect x={PAD_L} y={wpTop + H_WP / 2} width={PW} height={H_WP / 2} />
            </clipPath>
          </defs>

          {/* Panel titles */}
          <g fontSize={10} fontWeight={800} style={{ fill: "var(--foreground-mute)" }} letterSpacing={1}>
            <text x={PAD_L} y={TOP - 8}>SCORE</text>
            <text x={PAD_L} y={leadTop - 8}>LEAD</text>
            <text x={PAD_L} y={wpTop - 8}>{`${teamName.toUpperCase()} WIN CHANCE`}</text>
          </g>

          {/* Quarter bands + labels */}
          {edges.slice(0, -1).map((e0, k) => {
            const e1 = edges[k + 1];
            return (
              <g key={k}>
                {k > 0 && (
                  <line x1={x(e0)} x2={x(e0)} y1={TOP} y2={wpTop + H_WP} strokeDasharray="2 3" style={{ stroke: "var(--line-strong)" }} />
                )}
                <text x={(x(e0) + x(e1)) / 2} y={wpTop + H_WP + 15} textAnchor="middle" fontSize={10} fontWeight={800} style={{ fill: "var(--foreground-mute)" }}>
                  {periodLabel(k + 1)}
                </text>
              </g>
            );
          })}

          {/* Score panel */}
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={PAD_L} x2={W - PAD_R} y1={yScore(scoreTop * f)} y2={yScore(scoreTop * f)} style={{ stroke: "var(--line)" }} />
              <text x={PAD_L - 6} y={yScore(scoreTop * f) + 3} textAnchor="end" fontSize={10} style={{ fill: "var(--foreground-mute)" }}>
                {Math.round(scoreTop * f)}
              </text>
            </g>
          ))}
          <path d={scorePath("opp")} fill="none" strokeWidth={2.2} strokeLinejoin="round" style={{ stroke: OPP }} />
          <path d={scorePath("us")} fill="none" strokeWidth={2.6} strokeLinejoin="round" style={{ stroke: US }} />

          {/* Lead panel */}
          {runs.map((r, k) => {
            const x0 = x(flow[Math.max(0, r.from - 1)].t);
            const x1 = x(flow[r.to].t);
            return (
              <g key={k}>
                <rect x={x0} y={leadTop} width={Math.max(2, x1 - x0)} height={H_LEAD} style={{ fill: r.side === 0 ? US : OPP }} opacity={r.pts >= KILL_SHOT ? 0.3 : 0.13} />
                {x1 - x0 > 20 && (
                  <text x={(x0 + x1) / 2} y={leadTop + 11} textAnchor="middle" fontSize={9} fontWeight={800} style={{ fill: r.side === 0 ? US : OPP }}>
                    {r.pts}-0{r.pts >= KILL_SHOT ? "!" : ""}
                  </text>
                )}
              </g>
            );
          })}
          <path d={leadPaths.area} clipPath={`url(#${uid}-pos)`} style={{ fill: US }} opacity={0.5} />
          <path d={leadPaths.area} clipPath={`url(#${uid}-neg)`} style={{ fill: OPP }} opacity={0.5} />
          <line x1={PAD_L} x2={W - PAD_R} y1={yLead(0)} y2={yLead(0)} style={{ stroke: "var(--line-strong)" }} />
          <path d={trend} fill="none" strokeWidth={1.8} strokeDasharray="4 3" style={{ stroke: "var(--foreground)" }} />
          {[leadRange, -leadRange].map((v) => (
            <text key={v} x={PAD_L - 6} y={yLead(v) + 3} textAnchor="end" fontSize={10} style={{ fill: "var(--foreground-mute)" }}>
              {v > 0 ? `+${v}` : v}
            </text>
          ))}
          <text x={PAD_L - 6} y={yLead(0) + 3} textAnchor="end" fontSize={10} style={{ fill: "var(--foreground-mute)" }}>0</text>

          {/* Win-probability panel */}
          {[0, 0.5, 1].map((p) => (
            <g key={p}>
              <line x1={PAD_L} x2={W - PAD_R} y1={yWp(p)} y2={yWp(p)} style={{ stroke: p === 0.5 ? "var(--line-strong)" : "var(--line)" }} />
              <text x={PAD_L - 6} y={yWp(p) + 3} textAnchor="end" fontSize={10} style={{ fill: "var(--foreground-mute)" }}>
                {Math.round(p * 100)}
              </text>
            </g>
          ))}
          <path d={wpPath.area} clipPath={`url(#${uid}-wpu)`} style={{ fill: US }} opacity={0.35} />
          <path d={wpPath.area} clipPath={`url(#${uid}-wpd)`} style={{ fill: OPP }} opacity={0.35} />
          <path d={wpPath.line} fill="none" strokeWidth={2} strokeLinejoin="round" style={{ stroke: "var(--foreground)" }} />

          {/* Cursor */}
          <line x1={curX} x2={curX} y1={TOP} y2={wpTop + H_WP} strokeWidth={1.5} style={{ stroke: "var(--foreground)" }} />
          <circle cx={curX} cy={yScore(cur.us)} r={4} style={{ fill: US, stroke: "var(--surface)" }} strokeWidth={1.5} />
          <circle cx={curX} cy={yScore(cur.opp)} r={4} style={{ fill: OPP, stroke: "var(--surface)" }} strokeWidth={1.5} />
          <circle cx={curX} cy={yLead(curLead)} r={4} style={{ fill: "var(--foreground)", stroke: "var(--surface)" }} strokeWidth={1.5} />
          <circle cx={curX} cy={yWp(wpNow)} r={4} style={{ fill: "var(--foreground)", stroke: "var(--surface)" }} strokeWidth={1.5} />
        </svg>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 pb-2 pt-1 text-[11px] font-bold text-foreground-mute">
          <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4" style={{ background: US }} />{teamName}</span>
          <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4" style={{ background: OPP }} />{opponent}</span>
          <span className="flex items-center gap-1.5"><span className="inline-block w-4 border-t-2 border-dashed border-foreground" />Lead trend (2 min)</span>
          <span>Shaded: scoring runs of 6+. Darker, with !, is a kill shot ({KILL_SHOT}-0)</span>
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => jump(idx - 1)} aria-label="Previous score" className="min-h-10 min-w-10 rounded-lg border border-line px-3 text-sm font-extrabold text-foreground hover:bg-raised">
            ‹
          </button>
          <button type="button" onClick={toggle} className="min-h-10 min-w-20 rounded-lg bg-foreground px-4 text-sm font-extrabold text-background">
            {playing ? "Pause" : t >= 1 ? "Replay" : "Play"}
          </button>
          <button type="button" onClick={() => jump(idx + 1)} aria-label="Next score" className="min-h-10 min-w-10 rounded-lg border border-line px-3 text-sm font-extrabold text-foreground hover:bg-raised">
            ›
          </button>
          <div className="ml-auto">
            <Segmented<"20" | "60" | "8">
              label="Replay speed"
              value={dur}
              onChange={setDur}
              options={[
                { value: "60", label: "Slow" },
                { value: "20", label: "Fast" },
                { value: "8", label: "Turbo" },
              ]}
            />
          </div>
        </div>
        <input
          type="range"
          min={0}
          max={flow.length - 1}
          value={idx}
          onChange={(e) => jump(Number(e.target.value))}
          aria-label="Scrub through the scoring plays"
          className="mt-3 w-full accent-[var(--accent)]"
        />
        <p className="mt-1 text-[11px] font-semibold text-foreground-mute">Drag across the chart, slide here, or use the arrows to step one score at a time.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-line bg-surface">
          <p className="border-b border-line px-4 py-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">Scoring so far</p>
          {feed.length === 0 ? (
            <p className="px-4 py-3 text-sm text-foreground-mute">Nothing yet. Press play.</p>
          ) : (
            <ul>
              {feed.map((k) => {
                const p = flow[k];
                const ours = p.us > flow[k - 1].us;
                return (
                  <li key={k} className="border-b border-line last:border-0">
                    <button type="button" onClick={() => jump(k)} className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left hover:bg-raised">
                      <span className="w-14 shrink-0 text-[11px] font-bold text-foreground-mute">{timeLabel(log, p)}</span>
                      <span className="min-w-0 flex-1 truncate text-xs font-bold" style={{ color: ours ? US : "var(--foreground-dim)" }}>
                        {describeEvent(log, log.events[p.i])}
                      </span>
                      <span className="shrink-0 text-xs font-extrabold text-foreground tabular-nums">
                        {p.us}-{p.opp}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="rounded-2xl border border-line bg-surface">
          <p className="border-b border-line px-4 py-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">Biggest swings in win chance</p>
          <ul>
            {swings.map(({ p, k }) => (
              <li key={k} className="border-b border-line last:border-0">
                <button type="button" onClick={() => jump(k)} className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left hover:bg-raised">
                  <span className="w-14 shrink-0 text-[11px] font-bold text-foreground-mute">{timeLabel(log, p)}</span>
                  <span className="min-w-0 flex-1 truncate text-xs font-bold text-foreground-dim">{describeEvent(log, log.events[p.i])}</span>
                  <span className={`shrink-0 text-xs font-extrabold tabular-nums ${p.dwp >= 0 ? "text-data-positive" : "text-danger"}`}>
                    {p.dwp >= 0 ? "+" : ""}
                    {(p.dwp * 100).toFixed(0)}%
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
