"use client";

import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Span } from "@/lib/stats/timeline";
import { secLabel } from "@/lib/stats/timeline";
import { timeLabel } from "@/lib/stats/describe";
import { KILL_SHOT } from "@/lib/stats/team-stats";
import type { PeriodId } from "@/lib/stats/periods";
import { useTeamView } from "../stats-frame";
import { Seg } from "../season/controls";
import { tintColor } from "../season/format";
import { clamp, flowIdx, scoreAt, type GameModel, type Sel } from "./model";

export type Mode = "win" | "scrub";
export const SPEEDS = [
  [60, "Slow"],
  [20, "Fast"],
  [8, "Turbo"],
] as const;

interface Geo {
  W: number;
  H: number;
  nar: boolean;
  L: number;
  R: number;
  PW: number;
  ROW: number;
  top: number;
  sH: number;
  lH: number;
  wH: number;
  sT: number;
  lT: number;
  wT: number;
  rT: number;
  rows: number;
  maxScore: number;
  LR: number;
}

const n1 = (v: number) => Math.round(v * 10) / 10;

function geo(m: GameModel, W: number, tv: boolean): Geo {
  const nar = W < 600;
  const L = nar ? 34 : 116;
  const R = nar ? 30 : 40;
  const ROW = nar ? 17 : 21;
  const top = 34;
  const sH = nar ? 70 : 86;
  const lH = nar ? 130 : 160;
  const wH = nar ? 44 : 54;
  const gap = 18;
  const sT = top;
  const lT = sT + sH + gap + 6;
  const wT = lT + lH + gap + 6;
  const rT = wT + wH + gap + 22;
  const rows = tv ? 0 : m.rotation.length;
  const flow = m.data.flow;
  const maxScore = Math.max(10, Math.ceil(Math.max(...flow.map((f) => Math.max(f.us, f.opp))) / 10) * 10);
  const maxLead = Math.max(8, ...flow.map((f) => Math.abs(f.us - f.opp)));
  const LR = Math.ceil((maxLead + 1) / 5) * 5;
  return { W, nar, L, R, PW: W - L - R, ROW, top, sH, lH, wH, sT, lT, wT, rT, rows, maxScore, LR, H: rT + rows * ROW + (rows ? 8 : 0) };
}

const lastName = (n: string) => (n.replace(/^\S+\s/, "") || n).slice(0, 12);

interface LayerProps {
  m: GameModel;
  g: Geo;
  selRun: number | null;
  selPer: PeriodId | null;
  picked: string[];
  found: Span[];
}

/** Everything that doesn't change while you scrub: the panels, flags, rotation lane and quarter labels. */
const Layer = memo(function Layer({ m, g, selRun, selPer, picked, found }: LayerProps) {
  const { data, tl, total, flowSec, rotation } = m;
  const { flow, runs, usName, oppName } = data;
  const { L, R, PW, ROW, sH, lH, wH, sT, lT, wT, rT, H, nar, top, maxScore, LR, rows } = g;
  const X = (s: number) => n1(L + (s / total) * PW);
  const yS = (v: number) => n1(sT + sH - (v / maxScore) * sH);
  const yL = (v: number) => n1(lT + lH / 2 - (v / LR) * (lH / 2));
  const yW = (v: number) => n1(wT + wH - v * wH);
  const last = flow[flow.length - 1];
  const nameOf = (id: string) => data.players.find((p) => p.id === id);

  const paths = useMemo(() => {
    const step = (get: (i: number) => number, y: (v: number) => number, start: number) => {
      let d = `M${X(0)},${y(start)}`;
      for (let i = 0; i < flow.length; i++) {
        if (start === 0 && i === 0) continue;
        d += `H${X(flowSec[i])}V${y(get(i))}`;
      }
      return d + `H${X(total)}`;
    };
    const us = step((i) => flow[i].us, yS, 0);
    const opp = step((i) => flow[i].opp, yS, 0);
    const lead = step((i) => flow[i].us - flow[i].opp, yL, 0);
    const wp = step((i) => flow[i].wp, yW, 0.5);
    let trend = "";
    for (let sec = 0; sec <= total; sec += 10) {
      let sum = 0;
      let c = 0;
      for (let u = Math.max(0, sec - 120); u <= sec; u += 10) {
        const f = flow[flowIdx(flowSec, u)];
        sum += f.us - f.opp;
        c++;
      }
      trend += `${sec ? "L" : "M"}${X(sec)},${yL(sum / c)}`;
    }
    return { us, opp, lead, wp, trend };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow, flowSec, total, g.W, g.maxScore, g.LR, g.sH, g.lH, g.wH]);

  const zero = yL(0);
  const quarters = Array.from({ length: tl.log.periods }, (_, q) => ({ q, a: tl.base[q] ?? 0, b: (tl.base[q] ?? 0) + (tl.log.periodLen[q] ?? 0) }));
  const label = (t: string, y: number) =>
    nar ? (
      <text x={L + 5} y={y + 11} fontSize={9.5} fontWeight={800} letterSpacing={1.3} fill="var(--mute)">
        {t}
      </text>
    ) : (
      <text x={L - 6} y={y - 5} textAnchor="end" fontSize={9.5} fontWeight={800} letterSpacing={1.3} fill="var(--mute)">
        {t}
      </text>
    );

  return (
    <>
      <defs>
        <clipPath id="hlcUp"><rect x={L} y={lT} width={PW} height={lH / 2} /></clipPath>
        <clipPath id="hlcDn"><rect x={L} y={lT + lH / 2} width={PW} height={lH / 2} /></clipPath>
        <clipPath id="hlwUp"><rect x={L} y={wT} width={PW} height={wH / 2} /></clipPath>
        <clipPath id="hlwDn"><rect x={L} y={wT + wH / 2} width={PW} height={wH / 2} /></clipPath>
      </defs>

      {quarters.map(({ q, a, b }) => {
        const id = (q < 4 ? `q${q + 1}` : "ot") as PeriodId;
        const name = q < 4 ? `Q${q + 1}` : tl.log.periods > 5 ? `OT${q - 3}` : "OT";
        const clickable = !!m.per[id] && (q < 4 || q === 4);
        const on = selPer === id;
        const x0 = X(a);
        const x1 = X(b);
        return (
          <g key={q}>
            <rect x={x0} y={top - 14} width={x1 - x0} height={H - top + 10} fill="var(--ink)" opacity={q % 2 ? 0.035 : 0} />
            <g data-per={clickable ? id : undefined} style={{ cursor: clickable ? "pointer" : "default" }} role={clickable ? "button" : undefined} tabIndex={clickable ? 0 : undefined} aria-label={clickable ? `Read ${name}` : undefined}>
              <rect x={x0} y={top - 14} width={x1 - x0} height={16} fill="transparent" />
              <text x={x0 + 6} y={top - 3} fontSize={10.5} fontWeight={800} letterSpacing={1.4} fill={on ? "var(--ink)" : "var(--mute)"} textDecoration={on ? "underline" : "none"}>
                {name}
              </text>
            </g>
          </g>
        );
      })}

      {[0, maxScore / 2, maxScore].map((v) => (
        <g key={v}>
          <line x1={L} x2={g.W - R} y1={yS(v)} y2={yS(v)} stroke="var(--ink)" strokeOpacity={v ? 0.08 : 0.2} />
          <text x={L - 6} y={yS(v) + 3} textAnchor="end" fontSize={10} fill="var(--mute)">{v}</text>
        </g>
      ))}
      <path d={`${paths.opp}V${yS(0)}H${X(0)}Z`} fill="var(--them)" opacity={0.1} />
      <path d={`${paths.us}V${yS(0)}H${X(0)}Z`} fill="var(--us)" opacity={0.12} />
      <path d={paths.opp} fill="none" stroke="var(--them)" strokeWidth={2.2} strokeLinejoin="round" />
      <path d={paths.us} fill="none" stroke="var(--us)" strokeWidth={2.6} strokeLinejoin="round" />
      <text x={g.W - R + 5} y={yS(last.us) + 4} fontSize={13} fontWeight={800} fill="var(--us-ink)">{last.us}</text>
      <text x={g.W - R + 5} y={yS(last.opp) + 4} fontSize={13} fontWeight={800} fill="var(--them-ink)">{last.opp}</text>
      {label("SCORE", sT)}

      {[LR, LR / 2, 0, -LR / 2, -LR].map((v) => (
        <g key={v}>
          <line x1={L} x2={g.W - R} y1={yL(v)} y2={yL(v)} stroke="var(--ink)" strokeOpacity={v ? 0.07 : 0.3} strokeDasharray={v ? "2 4" : undefined} />
          <text x={L - 6} y={yL(v) + 3} textAnchor="end" fontSize={10} fill="var(--mute)">{v > 0 ? `+${v}` : v}</text>
        </g>
      ))}
      {runs.map((r, k) => {
        const sp = m.runSpans[k];
        return <rect key={k} x={X(sp.s0)} y={lT} width={Math.max(2, X(sp.s1) - X(sp.s0))} height={lH} fill={r.side === 1 ? "var(--them)" : "var(--us)"} opacity={r.pts >= KILL_SHOT ? 0.2 : 0.1} />;
      })}
      <path d={`${paths.lead}V${zero}H${X(0)}Z`} clipPath="url(#hlcUp)" fill="var(--us)" opacity={0.3} />
      <path d={`${paths.lead}V${zero}H${X(0)}Z`} clipPath="url(#hlcDn)" fill="var(--them)" opacity={0.3} />
      <path d={paths.lead} fill="none" stroke="var(--ink)" strokeWidth={1.5} strokeLinejoin="round" />
      <path d={paths.trend} fill="none" stroke="var(--ink)" strokeWidth={1.4} strokeDasharray="4 3" opacity={0.6} />
      {flow.map((f, i) => {
        if (i === 0) return null;
        const a = flow[i - 1];
        const du = f.us - a.us;
        const dop = f.opp - a.opp;
        const d = du || dop;
        if (!d) return null;
        return (
          <circle key={i} cx={X(flowSec[i])} cy={yL(f.us - f.opp)} r={1.4 + d * 0.7} fill={du ? "var(--us)" : "var(--them)"} stroke="var(--surface)" strokeWidth={1}>
            <title>{`${du ? usName : oppName} +${d} · ${timeLabel(data.log, f)}`}</title>
          </circle>
        );
      })}
      {!nar && (
        <>
          <text x={L - 6} y={yL(LR * 0.75) + 3} textAnchor="end" fontSize={8.5} fontWeight={800} letterSpacing={1} fill="var(--us-ink)">{usName.toUpperCase()} AHEAD</text>
          <text x={L - 6} y={yL(-LR * 0.75) + 3} textAnchor="end" fontSize={8.5} fontWeight={800} letterSpacing={1} fill="var(--them-ink)">{oppName.toUpperCase()} AHEAD</text>
        </>
      )}
      {label("LEAD", lT)}

      {runs.map((r, k) => {
        const sp = m.runSpans[k];
        const cx = (X(sp.s0) + X(sp.s1)) / 2;
        const kill = r.pts >= KILL_SHOT;
        const w = kill ? 56 : 42;
        const y = r.side === 1 ? lT + lH - 26 : lT + 6;
        const on = selRun === k;
        return (
          <g key={k} data-run={k} tabIndex={0} role="button" style={{ cursor: "pointer" }} aria-label={`${r.side === 1 ? oppName : usName} ${r.pts}-0 run`}>
            <rect x={cx - w / 2} y={y} width={w} height={20} rx={3} fill={r.side === 1 ? "var(--them)" : "var(--us)"} stroke={on ? "var(--ink)" : "none"} strokeWidth={2.2} />
            <text x={cx} y={y + 14} textAnchor="middle" fontSize={11} fontWeight={800} fill="var(--surface)">{`${r.pts}-0${kill ? " ★" : ""}`}</text>
          </g>
        );
      })}

      {[1, 0.5, 0].map((v) => (
        <g key={v}>
          <line x1={L} x2={g.W - R} y1={yW(v)} y2={yW(v)} stroke="var(--ink)" strokeOpacity={v === 0.5 ? 0.3 : 0.07} />
          <text x={L - 6} y={yW(v) + 3} textAnchor="end" fontSize={10} fill="var(--mute)">{`${Math.round(v * 100)}%`}</text>
        </g>
      ))}
      <path d={`${paths.wp}V${yW(0.5)}H${X(0)}Z`} clipPath="url(#hlwUp)" fill="var(--us)" opacity={0.7} />
      <path d={`${paths.wp}V${yW(0.5)}H${X(0)}Z`} clipPath="url(#hlwDn)" fill="var(--them)" opacity={0.7} />
      <path d={paths.wp} fill="none" stroke="var(--ink)" strokeWidth={1.2} />
      {label("WIN CHANCE", wT)}

      {rows > 0 && (
        <>
          <text x={L} y={rT - 8} fontSize={10} fontWeight={800} letterSpacing={1.3} fill="var(--mute)">
            {`ON THE FLOOR · bars are stints, coloured by the score while that player was in${nar ? "" : " · tap a jersey to build a group"}`}
          </text>
          {rotation.map((r, k) => {
            const pl = nameOf(r.id);
            if (!pl) return null;
            const y = rT + k * ROW;
            const isP = picked.includes(r.id);
            return (
              <g key={r.id}>
                {k % 2 === 0 && <rect x={L} y={y} width={PW} height={ROW} fill="var(--ink)" opacity={0.035} />}
                <g data-jt={r.id} tabIndex={0} role="button" aria-pressed={isP} aria-label={`Add ${pl.name} to group`} style={{ cursor: "pointer" }}>
                  <rect x={nar ? 2 : L - 110} y={y + 1.5} width={nar ? 28 : 104} height={ROW - 3} rx={2} fill={isP ? "var(--ink)" : "var(--surface)"} stroke={isP ? "var(--ink)" : "var(--line)"} />
                  <text x={nar ? 16 : L - 110 + 17} y={y + ROW / 2 + 4.5} textAnchor="middle" fontFamily="var(--display)" fontSize={nar ? 13 : 15} fill={isP ? "var(--surface)" : "var(--ink)"}>{pl.jersey}</text>
                  {!nar && (
                    <text x={L - 110 + 34} y={y + ROW / 2 + 4} fontSize={10.5} fontWeight={800} fill={isP ? "var(--surface)" : "var(--ink)"}>{lastName(pl.name)}</text>
                  )}
                </g>
                {r.bars.map((b, i) => (
                  <rect key={i} x={X(b.s0)} y={y + 3} width={Math.max(1.5, X(b.s1) - X(b.s0) - 1)} height={ROW - 6} rx={1.5} style={{ fill: tintColor(b.net, 9) }}>
                    <title>{`#${pl.jersey} ${pl.name} · ${secLabel(tl, b.s0)} · ${b.net > 0 ? "+" : ""}${b.net}`}</title>
                  </rect>
                ))}
                <text x={g.W - R + 5} y={y + ROW / 2 + 4} fontSize={11} fontWeight={800} fill={r.net > 0 ? "var(--good-ink)" : r.net < 0 ? "var(--bad-ink)" : "var(--mute)"}>
                  {r.net > 0 ? `+${r.net}` : r.net}
                </text>
              </g>
            );
          })}
          <defs>
            <pattern id="hlfnd" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width={2} height={6} fill="var(--ink)" opacity={0.18} />
            </pattern>
          </defs>
          {found.map((sp, i) => (
            <rect key={i} x={X(sp.s0)} y={rT - 2} width={Math.max(2, X(sp.s1) - X(sp.s0))} height={rows * ROW + 4} fill="url(#hlfnd)" stroke="var(--ink)" strokeWidth={1} rx={3} pointerEvents="none" />
          ))}
        </>
      )}
    </>
  );
});

export interface ChartProps {
  m: GameModel;
  sel: Sel | null;
  t: number;
  playing: boolean;
  mode: Mode;
  speed: number;
  copied: boolean;
  picked: string[];
  found: Span[];
  onMode: (m: Mode) => void;
  onSpeed: (s: number) => void;
  onPlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onCopy: () => void;
  onSlide: (k: number) => void;
  onPeriod: (id: PeriodId) => void;
  onRun: (i: number) => void;
  onJersey: (id: string) => void;
  /** Dragging in scrub mode, or a plain tap: show the game up to this second. */
  onMoment: (sec: number) => void;
  /** Dragging a window. */
  onRange: (a: number, b: number) => void;
  onGrab: () => void;
}

/** Score, lead, win chance and who was on the floor on one clock, with the play tools and slider. */
export function GameChart(p: ChartProps) {
  const { m, sel, t } = p;
  const tv = useTeamView();
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(720);
  const drag = useRef<{ a: number; moved: boolean } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => setW(Math.max(320, Math.floor(el.clientWidth))), 60);
    });
    ro.observe(el);
    return () => {
      clearTimeout(timer);
      ro.disconnect();
    };
  }, []);

  const g = useMemo(() => geo(m, W, tv), [m, W, tv]);
  const X = (s: number) => g.L + (s / m.total) * g.PW;
  const secAt = (clientX: number) => {
    const r = svg.current!.getBoundingClientRect();
    return clamp(((clientX - r.left) / r.width * W - g.L) / g.PW, 0, 1) * m.total;
  };

  const spans = sel ? [...sel.spans].sort((a, b) => a.s0 - b.s0) : [];
  const showCursor = !sel || p.playing;

  const down = (ev: PointerEvent<SVGSVGElement>) => {
    const tgt = (ev.target as Element).closest("[data-per],[data-run],[data-jt]") as HTMLElement | SVGElement | null;
    if (tgt) {
      const d = tgt.dataset;
      if (d.per) p.onPeriod(d.per as PeriodId);
      else if (d.run != null) p.onRun(Number(d.run));
      else if (d.jt) p.onJersey(d.jt);
      return;
    }
    const r = svg.current!.getBoundingClientRect();
    if (((ev.clientX - r.left) / r.width) * W < g.L - 4) return;
    svg.current!.setPointerCapture(ev.pointerId);
    p.onGrab();
    const a = secAt(ev.clientX);
    drag.current = { a, moved: false };
    if (p.mode === "scrub") p.onMoment(a);
  };
  const move = (ev: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const s = secAt(ev.clientX);
    if (p.mode === "scrub") p.onMoment(s);
    else if (Math.abs(s - d.a) > 3) {
      d.moved = true;
      p.onRange(Math.min(d.a, s), Math.max(d.a, s));
    }
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (d && p.mode === "win" && !d.moved) p.onMoment(d.a);
  };
  const key = (ev: KeyboardEvent<SVGSVGElement>) => {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    const tgt = (ev.target as Element).closest("[data-per],[data-run],[data-jt]") as HTMLElement | SVGElement | null;
    if (!tgt) return;
    ev.preventDefault();
    const d = tgt.dataset;
    if (d.per) p.onPeriod(d.per as PeriodId);
    else if (d.run != null) p.onRun(Number(d.run));
    else if (d.jt) p.onJersey(d.jt);
  };

  const cur = scoreAt(m, t);
  const f = m.data.flow[cur.k];
  const yS = (v: number) => g.sT + g.sH - (v / g.maxScore) * g.sH;
  const yL = (v: number) => g.lT + g.lH / 2 - (v / g.LR) * (g.lH / 2);
  const yW = (v: number) => g.wT + g.wH - v * g.wH;
  const txt = `${secLabel(m.tl, t)} · ${f.us}-${f.opp}`;
  const tw = txt.length * 6.4 + 14;
  const cx = X(t);
  const tx = clamp(cx - tw / 2, g.L, W - g.R - tw);
  const { usName, oppName } = m.data;
  const slideIdx = cur.k;

  return (
    <>
      <div className="tools" id="chartcard">
        <Seg<Mode>
          label="What dragging does"
          value={p.mode}
          onChange={p.onMode}
          options={[
            ["win", "Select a window"],
            ["scrub", "Scrub a moment"],
          ]}
        />
        <button type="button" className="btn ghost" aria-label="Previous score" onClick={p.onPrev}>
          &lsaquo;
        </button>
        <button type="button" className="btn play" onClick={p.onPlay}>
          {p.playing ? "Pause" : t >= m.total ? "Replay" : "Play"}
        </button>
        <button type="button" className="btn ghost" aria-label="Next score" onClick={p.onNext}>
          &rsaquo;
        </button>
        <button type="button" className="btn ghost" onClick={p.onCopy}>
          {p.copied ? "Link copied" : "Copy link to this spot"}
        </button>
        <Seg<number> className="sp" label="Replay speed" value={p.speed} onChange={p.onSpeed} options={SPEEDS} />
      </div>
      <div className="chartbox">
        <div id="chart" ref={box}>
          <svg
            ref={svg}
            className="fluid"
            viewBox={`0 0 ${W} ${g.H}`}
            width={W}
            height={g.H}
            role="group"
            aria-label="Score, lead, win chance and who was on the floor across the game"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onKeyDown={key}
            style={{ display: "block", maxWidth: "100%", touchAction: "pan-y" }}
          >
            <Layer m={m} g={g} selRun={sel?.kind === "run" ? sel.run : null} selPer={sel?.kind === "period" ? (sel.id ?? null) : null} picked={p.picked} found={p.found} />
            {sel && (
              <g pointerEvents="none">
                {(() => {
                  const out: React.ReactNode[] = [];
                  let c = 0;
                  const ov = (a: number, b: number, k: string) => (b > a ? out.push(<rect key={k} x={X(a)} y={g.top - 14} width={X(b) - X(a)} height={g.H - g.top + 10} fill="var(--page)" opacity={0.72} />) : null);
                  spans.forEach((q, i) => {
                    ov(c, q.s0, `o${i}`);
                    c = q.s1;
                  });
                  ov(c, m.total, "oe");
                  return out;
                })()}
                {spans.map((q, i) => (
                  <g key={i}>
                    <line x1={X(q.s0)} x2={X(q.s0)} y1={g.top - 14} y2={g.H - 4} stroke="var(--ink)" strokeWidth={1.5} />
                    <line x1={X(q.s1)} x2={X(q.s1)} y1={g.top - 14} y2={g.H - 4} stroke="var(--ink)" strokeWidth={1.5} />
                    {sel.kind !== "period" && (
                      <>
                        <rect x={X(q.s0) - 3} y={g.top - 14} width={6} height={14} rx={1} fill="var(--ink)" />
                        <rect x={X(q.s1) - 3} y={g.top - 14} width={6} height={14} rx={1} fill="var(--ink)" />
                      </>
                    )}
                  </g>
                ))}
              </g>
            )}
            {showCursor && (
              <g pointerEvents="none">
                <line x1={cx} x2={cx} y1={g.top - 14} y2={g.H - 4} stroke="var(--ink)" strokeWidth={2} />
                <circle cx={cx} cy={yS(f.us)} r={4.5} fill="var(--us)" stroke="var(--surface)" strokeWidth={2} />
                <circle cx={cx} cy={yS(f.opp)} r={4.5} fill="var(--them)" stroke="var(--surface)" strokeWidth={2} />
                <circle cx={cx} cy={yL(f.us - f.opp)} r={5} fill="var(--ink)" stroke="var(--surface)" strokeWidth={2} />
                <circle cx={cx} cy={yW(f.wp)} r={4.5} fill="var(--ink)" stroke="var(--surface)" strokeWidth={2} />
                <rect x={tx} y={g.top - 31} width={tw} height={18} rx={2} fill="var(--ink)" />
                <text x={tx + tw / 2} y={g.top - 18.5} textAnchor="middle" fontSize={11} fontWeight={800} fill="var(--surface)">{txt}</text>
              </g>
            )}
          </svg>
        </div>
        <div className="key">
          <span><i className="sw" style={{ background: "var(--us)" }} />Orange line: {usName}</span>
          <span><i className="sw" style={{ background: "var(--them)" }} />Blue line: {oppName}</span>
          <span><i className="sw" style={{ background: "var(--good)" }} />Green: a stretch or player that outscored the other side</span>
          <span><i className="sw" style={{ background: "var(--bad)" }} />Red: got outscored</span>
          <span>Deeper colour means a bigger margin. Flags are runs of 6+; a ring and ★ is a kill shot ({KILL_SHOT}-0).</span>
        </div>
        <div className="slider">
          <input type="range" min={0} max={m.data.flow.length - 1} value={slideIdx} onChange={(e) => p.onSlide(Number(e.target.value))} aria-label="Scrub through the scoring plays" />
          <p>{p.mode === "scrub" ? "Drag across the chart to see the game at that moment. The slider and arrows step one score at a time." : "Drag across the chart to pick a stretch, then read it below. The slider and arrows step one score at a time."}</p>
        </div>
      </div>
    </>
  );
}
