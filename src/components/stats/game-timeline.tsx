"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { KILL_SHOT } from "@/lib/stats/team-stats";
import { emptyLine, type FlowPoint, type LineupLine, type Run, type Shot, type StatLine } from "@/lib/stats/game";
import type { GameLog } from "@/lib/stats/types";
import { describeEvent, periodEdges, periodLabel, pointAt, timeLabel, winProbAt } from "@/lib/stats/describe";
import { clock, pct, signed } from "@/lib/stats/derive";
import {
  buildTimeline,
  explainWindow,
  findLineup,
  floorAt,
  momentCode,
  parseMoment,
  rangeLabel,
  runTags,
  secLabel,
  spanByEvents,
  spanBySeconds,
  windowStats,
  type Span,
  type WindowStats,
} from "@/lib/stats/timeline";
import { Chip, ChipRow, Segmented } from "./chips";
import { ShotChart } from "./shot-chart";

const PAD_L = 34;
const PAD_R = 10;
const PANEL_GAP = 26;
const H_SCORE = 130;
const H_LEAD = 84;
const H_WP = 100;
const TOP = 20;
const ROW = 15;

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
const labelCls = "text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute";
const efg = (l: StatLine) => (l.fga ? (l.fgm + 0.5 * l.tpm) / l.fga : null);
const busy = (l: StatLine) => l.sec > 0 || l.fga + l.fta + l.oreb + l.dreb + l.ast + l.tov + l.stl + l.blk > 0;
const mmss = (sec: number) => clock(Math.round(sec));

export interface Sel {
  kind: "range" | "run" | "lineup";
  spans: Span[];
  label: string;
  side: 0 | 1 | null;
}

type Mode = "moment" | "range";
type FindTab = "runs" | "lineups";
type RunFilter = "all" | "theirs" | "ours" | "kill";

export function GameTimeline({
  log,
  flow,
  runs,
  shots,
  lineups,
  teamName,
  opponent,
}: {
  log: GameLog;
  flow: FlowPoint[];
  runs: Run[];
  shots: Shot[];
  lineups: LineupLine[];
  teamName: string;
  opponent: string;
}) {
  const tl = useMemo(() => buildTimeline(log), [log]);
  const total = tl.total || 1;
  const hasClock = log.hasClock && tl.stints.length > 0;

  const [sec, setSec] = useState(total);
  const [sel, setSel] = useState<Sel | null>(null);
  const [mode, setMode] = useState<Mode>("moment");
  const [playing, setPlaying] = useState(false);
  const [dur, setDur] = useState<"20" | "60" | "8">("20");
  const [picked, setPicked] = useState<string[]>([]);
  const [findTab, setFindTab] = useState<FindTab>("runs");
  const [runFilter, setRunFilter] = useState<RunFilter>("all");
  const [shotSide, setShotSide] = useState<"us" | "opp">("us");
  const [hydrated, setHydrated] = useState(false);
  const [copied, setCopied] = useState(false);
  const [wrapRef, W] = useWidth();
  const uid = useId().replace(/:/g, "");
  const drag = useRef<{ a: number } | null>(null);
  const inspectorRef = useRef<HTMLDivElement>(null);

  const meta = useMemo(() => new Map(log.players.map((p) => [p.id, p])), [log]);
  const tag = (id: string) => `#${meta.get(id)?.jersey ?? "?"}`;
  const fullName = (id: string) => {
    const p = meta.get(id);
    return p ? `#${p.jersey} ${p.name}` : id;
  };

  const edges = useMemo(() => periodEdges(log), [log]);
  const PW = W - PAD_L - PAD_R;
  const x = useCallback((tt: number) => PAD_L + tt * PW, [PW]);
  const xs = useCallback((s: number) => PAD_L + (s / total) * PW, [PW, total]);

  // Rotation lane: one row per player, busiest first.
  const rotation = useMemo(() => {
    if (!hasClock) return [];
    const bySec = new Map<string, { id: string; sec: number; stints: { s0: number; s1: number }[] }>();
    for (const st of tl.stints)
      for (const id of st.players) {
        const r = bySec.get(id) ?? { id, sec: 0, stints: [] };
        r.sec += st.s1 - st.s0;
        r.stints.push({ s0: st.s0, s1: st.s1 });
        bySec.set(id, r);
      }
    return [...bySec.values()].sort((a, b) => b.sec - a.sec);
  }, [tl, hasClock]);

  const chartH = TOP + H_SCORE + PANEL_GAP + H_LEAD + PANEL_GAP + H_WP;
  const laneTop = chartH + 40;
  const bottom = hasClock ? laneTop + rotation.length * ROW : chartH;
  const H_TOTAL = bottom + (hasClock ? 8 : 24);
  const leadTop = TOP + H_SCORE + PANEL_GAP;
  const wpTop = leadTop + H_LEAD + PANEL_GAP;

  const idx = pointAt(flow, sec / total);
  const cur = flow[idx];
  const final = flow[flow.length - 1];
  const atEnd = idx === flow.length - 1;
  const wpNow = atEnd ? final.wp : winProbAt(log, cur.us - cur.opp, sec);

  // What we are looking at: the moment so far, or the selected window.
  const spans = useMemo(() => (sel ? sel.spans : [spanBySeconds(tl, 0, sec)]), [sel, tl, sec]);
  const ws = useMemo(() => windowStats(tl, spans), [tl, spans]);
  const floor = useMemo(() => (hasClock && !sel ? floorAt(tl, sec) : []), [hasClock, sel, tl, sec]);

  // Playback.
  const secRef = useRef(sec);
  useEffect(() => {
    secRef.current = sec;
  });
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    let pos = secRef.current / total;
    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      pos = Math.min(1, pos + dt / Number(dur));
      setSec(pos * total);
      if (pos >= 1) setPlaying(false);
      else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, dur, total]);

  const toggle = () => {
    if (!playing) {
      setSel(null);
      if (sec >= total) setSec(0);
    }
    setPlaying((p) => !p);
  };
  const jump = (k: number) => {
    setPlaying(false);
    setSel(null);
    setSec(flow[Math.max(0, Math.min(flow.length - 1, k))].sec);
  };

  // Share links: ?t=Q3-2:41 for a moment, ?t=Q2-4:30~Q2-2:10 for a window.
  /* Reading the URL has to wait until mount so the server and first client render match. */
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("t");
    if (raw) {
      const [a, b] = raw.split("~");
      const sa = parseMoment(tl, a);
      const sb = b ? parseMoment(tl, b) : null;
      if (sa !== null && sb !== null && Math.abs(sb - sa) > 1) {
        const sp = spanBySeconds(tl, sa, sb);
        setMode("range");
        setSel({ kind: "range", spans: [sp], label: rangeLabel(tl, sp.s0, sp.s1), side: null });
        setSec(sp.s1);
      } else if (sa !== null) setSec(sa);
    }
    setHydrated(true);
  }, [tl]);
  /* eslint-enable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!hydrated || playing) return;
    const params = new URLSearchParams(window.location.search);
    params.delete("t");
    let q = params.toString();
    let code: string | null = null;
    if (sel && sel.kind !== "lineup" && sel.spans.length === 1) code = `${momentCode(tl, sel.spans[0].s0)}~${momentCode(tl, sel.spans[0].s1)}`;
    else if (!sel && sec < total - 0.5) code = momentCode(tl, sec);
    if (code) q += `${q ? "&" : ""}t=${code}`;
    const url = `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`;
    // Safari throws if replaceState runs more than ~100 times in 30s, so wait until the finger stops.
    const id = setTimeout(() => {
      try {
        window.history.replaceState(window.history.state, "", url);
      } catch {}
    }, 600);
    return () => clearTimeout(id);
  }, [hydrated, playing, sel, sec, tl, total]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link", window.location.href);
    }
  }

  // Selecting things from the lists below the chart.
  const reveal = () => requestAnimationFrame(() => inspectorRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  const pickSpans = (kind: Sel["kind"], sp: Span[], label: string, side: 0 | 1 | null) => {
    setPlaying(false);
    setSel({ kind, spans: sp, label, side });
    setSec(sp[sp.length - 1].s1);
    reveal();
  };
  const runInfo = useMemo(
    () =>
      runs.map((r) => {
        const sp = spanByEvents(tl, flow[r.from - 1].i + 1, flow[r.to].i + 1);
        return { r, sp, ws: windowStats(tl, [sp]) };
      }),
    [runs, flow, tl],
  );

  // Pointer: scrub, or drag out a window.
  const secAt = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left - PAD_L) / PW)) * total;
  };
  const rangeFrom = (a: number, b: number) => {
    const sp = spanBySeconds(tl, a, b);
    setSel({ kind: "range", spans: [sp], label: rangeLabel(tl, sp.s0, sp.s1), side: null });
    setSec(sp.s1);
  };
  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.clientX - e.currentTarget.getBoundingClientRect().left < PAD_L - 4) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const s = secAt(e);
    setPlaying(false);
    drag.current = { a: s };
    if (mode === "moment") {
      setSel(null);
      setSec(s);
    }
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    const s = secAt(e);
    if (mode === "moment") setSec(s);
    else rangeFrom(drag.current.a, s);
  };
  const onUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    drag.current = null;
    if (d && mode === "range" && Math.abs(secAt(e) - d.a) < 4) {
      setSel(null);
      setSec(d.a);
    }
  };

  // Scales and paths.
  const maxScore = Math.max(10, ...flow.map((p) => Math.max(p.us, p.opp)));
  const scoreTop = Math.ceil(maxScore / 10) * 10;
  const yScore = (v: number) => TOP + H_SCORE - (v / scoreTop) * H_SCORE;
  const maxLead = Math.max(8, ...flow.map((p) => Math.abs(p.us - p.opp)));
  const leadRange = Math.ceil(maxLead / 4) * 4;
  const yLead = (v: number) => leadTop + H_LEAD / 2 - (v / leadRange) * (H_LEAD / 2);
  const yWp = (p: number) => wpTop + H_WP - p * H_WP;

  const scorePath = (key: "us" | "opp") => {
    let d = `M${x(0)},${yScore(0)}`;
    for (let k = 1; k < flow.length; k++) d += `H${x(flow[k].t)}V${yScore(flow[k][key])}`;
    return d + `H${x(1)}`;
  };

  const leadPaths = useMemo(() => {
    const zero = yLead(0);
    let line = `M${x(0)},${zero}`;
    for (let k = 1; k < flow.length; k++) line += `H${x(flow[k].t)}V${yLead(flow[k].us - flow[k].opp)}`;
    line += `H${x(1)}`;
    return { area: `${line}V${zero}H${x(0)}Z` };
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
      for (let j = 0; j <= 6; j++) sum += lead(Math.max(0, tt - (win * j) / 6));
      d += `${k === 0 ? "M" : "L"}${x(tt)},${yLead(sum / 7)}`;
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
        pts.push([a.t + (b.t - a.t) * frac, k === 0 && s === 0 ? 0.5 : winProbAt(log, lead, a.sec + span * frac)]);
      }
      pts.push([b.t, b.wp]);
    }
    pts.push([1, final.wp]);
    const line = pts.map(([tt, p], k) => `${k === 0 ? "M" : "L"}${x(tt)},${yWp(p)}`).join("");
    return { line, area: `${line}V${yWp(0.5)}H${x(0)}Z` };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow, log, PW]);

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

  // Lineup finder.
  const found = useMemo(() => (hasClock ? findLineup(tl, picked) : []), [tl, picked, hasClock]);
  const foundStats = useMemo(() => windowStats(tl, found), [tl, found]);
  const foundEach = useMemo(() => found.map((sp) => windowStats(tl, [sp])), [tl, found]);
  const togglePick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((v) => v !== id) : p.length >= 5 ? p : [...p, id]));
  const topFives = useMemo(() => [...lineups].filter((l) => l.players.length === 5).sort((a, b) => b.sec - a.sec).slice(0, 5), [lineups]);

  // Header numbers.
  const single = spans.length === 1 ? spans[0] : null;
  const endPos = single ? single.p1 : 0;
  const lead = cur.us - cur.opp;
  const leaderText = lead === 0 ? "Tied" : lead > 0 ? `${teamName} +${lead}` : `${opponent} +${-lead}`;
  const lastPlay = idx > 0 ? describeEvent(log, log.events[cur.i]) : "Tip-off";
  const curX = xs(sec);
  const curLead = cur.us - cur.opp;
  const net = ws.us.pts - ws.opp.pts;
  const bandFill = (kind: Sel["kind"], side: 0 | 1 | null) => (kind === "lineup" ? US : side === 1 ? OPP : side === 0 ? US : "var(--foreground)");

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-line bg-surface p-4">
        {sel ? (
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className={labelCls}>
                {sel.kind === "run" ? "Scoring run" : sel.kind === "lineup" ? "Group on the floor" : "Selected window"} · {hasClock || spans.length === 1 ? mmss(ws.sec) : ""}
              </p>
              <p className="mt-1 text-sm font-extrabold text-foreground">{sel.label}</p>
              <p className="mt-1 flex items-baseline gap-3 font-display leading-none tabular-nums">
                <span className="text-4xl text-accent">{ws.us.pts}</span>
                <span className="text-xl text-foreground-mute">–</span>
                <span className="text-4xl text-foreground">{ws.opp.pts}</span>
                <span className={`text-lg font-extrabold ${net > 0 ? "text-data-positive" : net < 0 ? "text-danger" : "text-foreground-mute"}`}>{net === 0 ? "even" : signed(net)}</span>
              </p>
              <p className="mt-1.5 text-xs font-bold text-foreground-dim">
                {teamName} vs {opponent}
                {single && ` · score went ${tl.cumUs[single.p0]}-${tl.cumOpp[single.p0]} to ${tl.cumUs[endPos]}-${tl.cumOpp[endPos]}`}
              </p>
            </div>
            {single && (
              <div className="shrink-0 text-right">
                <p className={labelCls}>{teamName} win chance</p>
                <p className="font-display text-3xl leading-none text-foreground tabular-nums">
                  {pctText(winProbAt(log, tl.cumUs[single.p0] - tl.cumOpp[single.p0], single.s0))} → {pctText(winProbAt(log, tl.cumUs[endPos] - tl.cumOpp[endPos], single.s1))}
                </p>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className={labelCls}>
                  {sec >= total - 0.5 ? "Final" : secLabel(tl, sec)}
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
                <p className={labelCls}>{teamName} win chance</p>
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
          </>
        )}
      </div>

      <div ref={wrapRef} className="rounded-2xl border border-line bg-surface p-1">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-1 pt-2">
          <Segmented<Mode>
            label="What dragging on the chart does"
            value={mode}
            onChange={(m) => {
              setMode(m);
              if (m === "moment") setSel((s) => (s?.kind === "range" ? null : s));
            }}
            options={[
              { value: "moment", label: "Scrub a moment" },
              { value: "range", label: "Select a window" },
            ]}
          />
          {(sel || picked.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setSel(null);
                setPicked([]);
              }}
              className="min-h-9 rounded-lg border border-line px-3 text-xs font-extrabold text-foreground hover:bg-raised"
            >
              Clear
            </button>
          )}
        </div>
        <svg
          width={W}
          height={H_TOTAL}
          viewBox={`0 0 ${W} ${H_TOTAL}`}
          className="block max-w-full touch-pan-y select-none"
          role="img"
          aria-label={`Game timeline: score, lead, win probability${hasClock ? " and who was on the floor" : ""}. ${teamName} ${final.us}, ${opponent} ${final.opp}.`}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => (drag.current = null)}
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

          <g fontSize={10} fontWeight={800} style={{ fill: "var(--foreground-mute)" }} letterSpacing={1}>
            <text x={PAD_L} y={TOP - 8}>SCORE</text>
            <text x={PAD_L} y={leadTop - 8}>LEAD</text>
            <text x={PAD_L} y={wpTop - 8}>{`${teamName.toUpperCase()} WIN CHANCE`}</text>
            {hasClock && <text x={PAD_L} y={laneTop - 8}>ON THE FLOOR</text>}
          </g>

          {edges.slice(0, -1).map((e0, k) => {
            const e1 = edges[k + 1];
            return (
              <g key={k}>
                {k > 0 && <line x1={x(e0)} x2={x(e0)} y1={TOP} y2={bottom} strokeDasharray="2 3" style={{ stroke: "var(--line-strong)" }} />}
                <text x={(x(e0) + x(e1)) / 2} y={chartH + 15} textAnchor="middle" fontSize={10} fontWeight={800} style={{ fill: "var(--foreground-mute)" }}>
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

          {/* Rotation lane */}
          {hasClock &&
            rotation.map((r, k) => {
              const y = laneTop + k * ROW;
              const on = picked.includes(r.id);
              return (
                <g key={r.id}>
                  <rect x={PAD_L} y={y} width={PW} height={ROW} style={{ fill: k % 2 ? "transparent" : "var(--raised)" }} opacity={0.6} />
                  <text
                    x={PAD_L - 6}
                    y={y + ROW / 2 + 3}
                    textAnchor="end"
                    fontSize={10}
                    fontWeight={on ? 900 : 700}
                    style={{ fill: on ? "var(--accent)" : "var(--foreground-dim)", cursor: "pointer" }}
                    onClick={() => togglePick(r.id)}
                  >
                    {tag(r.id)}
                    <title>{`${fullName(r.id)}: tap to ${on ? "remove from" : "add to"} the lineup finder`}</title>
                  </text>
                  {r.stints.map((s, j) => (
                    <rect key={j} x={xs(s.s0)} y={y + 3} width={Math.max(1.5, xs(s.s1) - xs(s.s0))} height={ROW - 6} rx={2} style={{ fill: US }} opacity={on ? 1 : 0.55} />
                  ))}
                </g>
              );
            })}

          {/* Selected window and lineup finder bands */}
          {found.map((sp, k) => (
            <rect key={`f${k}`} x={xs(sp.s0)} y={TOP} width={Math.max(2, xs(sp.s1) - xs(sp.s0))} height={bottom - TOP} style={{ fill: "var(--accent)" }} opacity={0.12} pointerEvents="none" />
          ))}
          {sel &&
            sel.spans.map((sp, k) => (
              <g key={`s${k}`} pointerEvents="none">
                <rect x={xs(sp.s0)} y={TOP} width={Math.max(2, xs(sp.s1) - xs(sp.s0))} height={bottom - TOP} style={{ fill: bandFill(sel.kind, sel.side) }} opacity={0.14} />
                <line x1={xs(sp.s0)} x2={xs(sp.s0)} y1={TOP} y2={bottom} strokeWidth={1.5} style={{ stroke: "var(--foreground)" }} />
                <line x1={xs(sp.s1)} x2={xs(sp.s1)} y1={TOP} y2={bottom} strokeWidth={1.5} style={{ stroke: "var(--foreground)" }} />
              </g>
            ))}

          {/* Cursor */}
          {!sel && (
            <g pointerEvents="none">
              <line x1={curX} x2={curX} y1={TOP} y2={bottom} strokeWidth={1.5} style={{ stroke: "var(--foreground)" }} />
              <circle cx={curX} cy={yScore(cur.us)} r={4} style={{ fill: US, stroke: "var(--surface)" }} strokeWidth={1.5} />
              <circle cx={curX} cy={yScore(cur.opp)} r={4} style={{ fill: OPP, stroke: "var(--surface)" }} strokeWidth={1.5} />
              <circle cx={curX} cy={yLead(curLead)} r={4} style={{ fill: "var(--foreground)", stroke: "var(--surface)" }} strokeWidth={1.5} />
              <circle cx={curX} cy={yWp(wpNow)} r={4} style={{ fill: "var(--foreground)", stroke: "var(--surface)" }} strokeWidth={1.5} />
            </g>
          )}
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
            {playing ? "Pause" : sec >= total ? "Replay" : "Play"}
          </button>
          <button type="button" onClick={() => jump(idx + 1)} aria-label="Next score" className="min-h-10 min-w-10 rounded-lg border border-line px-3 text-sm font-extrabold text-foreground hover:bg-raised">
            ›
          </button>
          <button type="button" onClick={copyLink} className="min-h-10 rounded-lg border border-line px-3 text-xs font-extrabold text-foreground hover:bg-raised">
            {copied ? "Link copied" : "Copy link to this spot"}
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
        <p className="mt-1 text-[11px] font-semibold text-foreground-mute">
          {mode === "moment" ? "Drag across the chart to see the game at that moment." : "Drag across the chart to pick a stretch, then read it below."} The slider and arrows step one score at a time.
        </p>
      </div>

      {/* Find a moment */}
      <div className="rounded-2xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <p className={labelCls}>Find a moment</p>
          <Segmented<FindTab>
            label="What to search"
            value={findTab}
            onChange={setFindTab}
            options={[
              { value: "runs", label: `Runs (${runs.length})` },
              { value: "lineups", label: "Lineups" },
            ]}
          />
        </div>
        {findTab === "runs" ? (
          <RunList
            tl={tl}
            runInfo={runInfo}
            filter={runFilter}
            onFilter={setRunFilter}
            sel={sel}
            hasClock={hasClock}
            tag={tag}
            teamName={teamName}
            opponent={opponent}
            onPick={(r, sp) => pickSpans("run", [sp], `${r.side === 0 ? teamName : opponent} ${r.pts}-0 run, ${rangeLabel(tl, sp.s0, sp.s1)}`, r.side)}
          />
        ) : (
          <div className="space-y-3 p-4">
            {!hasClock ? (
              <p className="text-sm text-foreground-mute">Lineups need a game clock. This game was tracked without one, so who was on the floor isn&apos;t known.</p>
            ) : (
              <>
                {topFives.length > 0 && (
                  <ChipRow label="Most-used fives" hint="tap one to see when they played">
                    {topFives.map((l) => (
                      <Chip key={l.key} on={picked.length === 5 && l.players.every((p) => picked.includes(p))} onClick={() => setPicked([...l.players])} title={l.players.map(fullName).join(", ")}>
                        {l.players.map(tag).join(" ")} · {mmss(l.sec)} · {signed(l.pf - l.pa)}
                      </Chip>
                    ))}
                  </ChipRow>
                )}
                <ChipRow label="Or build a group" hint={`${picked.length} of up to 5 chosen. One player works too`}>
                  {rotation.map((r) => (
                    <Chip key={r.id} on={picked.includes(r.id)} onClick={() => togglePick(r.id)} title={fullName(r.id)}>
                      {fullName(r.id)}
                    </Chip>
                  ))}
                </ChipRow>
                {picked.length > 0 &&
                  (found.length === 0 ? (
                    <p className="text-sm font-bold text-foreground-dim">That group was never on the floor together.</p>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-bold text-foreground">
                          Together for {mmss(foundStats.sec)} in {found.length} stretch{found.length === 1 ? "" : "es"} ·{" "}
                          <span className={foundStats.us.pts - foundStats.opp.pts >= 0 ? "text-data-positive" : "text-danger"}>
                            {foundStats.us.pts}-{foundStats.opp.pts} ({signed(foundStats.us.pts - foundStats.opp.pts)})
                          </span>
                        </p>
                        <button
                          type="button"
                          onClick={() => pickSpans("lineup", found, `${picked.map(tag).join(" ")} together`, null)}
                          className="min-h-9 rounded-lg bg-foreground px-3 text-xs font-extrabold text-background"
                        >
                          Read all stretches together
                        </button>
                      </div>
                      <ul className="divide-y divide-line rounded-xl border border-line">
                        {found.map((sp, k) => {
                          const w = foundEach[k];
                          const d = w.us.pts - w.opp.pts;
                          return (
                            <li key={k}>
                              <button
                                type="button"
                                onClick={() => pickSpans("lineup", [sp], `${picked.map(tag).join(" ")}, ${rangeLabel(tl, sp.s0, sp.s1)}`, null)}
                                className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left hover:bg-raised"
                              >
                                <span className="min-w-0 flex-1 truncate text-xs font-bold text-foreground">{rangeLabel(tl, sp.s0, sp.s1)}</span>
                                <span className="shrink-0 text-[11px] font-bold text-foreground-mute">{mmss(w.sec)}</span>
                                <span className={`w-20 shrink-0 text-right text-xs font-extrabold tabular-nums ${d > 0 ? "text-data-positive" : d < 0 ? "text-danger" : "text-foreground-mute"}`}>
                                  {w.us.pts}-{w.opp.pts} ({signed(d)})
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                      <p className="text-[11px] font-semibold text-foreground-mute">The stretches are shaded on the chart.</p>
                    </div>
                  ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* What was happening */}
      <div ref={inspectorRef}>
        <Inspector
          tl={tl}
          ws={ws}
          sel={sel}
          floor={floor}
          sec={sec}
          hasClock={hasClock}
          teamName={teamName}
          opponent={opponent}
          shots={shots}
          shotSide={shotSide}
          onShotSide={setShotSide}
          fullName={fullName}
          tag={tag}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-line bg-surface">
          <p className={`border-b border-line px-4 py-2 ${labelCls}`}>Scoring so far</p>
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
          <p className={`border-b border-line px-4 py-2 ${labelCls}`}>Biggest swings in win chance</p>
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

export type RunRow = { r: Run; sp: Span; ws: WindowStats };

function RunList({
  tl,
  runInfo,
  filter,
  onFilter,
  sel,
  hasClock,
  tag,
  teamName,
  opponent,
  onPick,
}: {
  tl: ReturnType<typeof buildTimeline>;
  runInfo: RunRow[];
  filter: RunFilter;
  onFilter: (f: RunFilter) => void;
  sel: Sel | null;
  hasClock: boolean;
  tag: (id: string) => string;
  teamName: string;
  opponent: string;
  onPick: (r: Run, sp: Span) => void;
}) {
  const rows = runInfo.filter(({ r }) => (filter === "all" ? true : filter === "theirs" ? r.side === 1 : filter === "ours" ? r.side === 0 : r.pts >= KILL_SHOT));
  return (
    <div>
      <div className="px-4 pt-3">
        <Segmented<RunFilter>
          label="Which runs"
          value={filter}
          onChange={onFilter}
          options={[
            { value: "all", label: "All" },
            { value: "theirs", label: "Their runs" },
            { value: "ours", label: "Our runs" },
            { value: "kill", label: `Kill shots (${KILL_SHOT}+)` },
          ]}
        />
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-4 text-sm text-foreground-mute">No runs like that in this game.</p>
      ) : (
        <ul className="mt-2 max-h-96 divide-y divide-line overflow-y-auto border-t border-line">
          {rows.map(({ r, sp, ws }) => {
            const active = sel?.kind === "run" && sel.spans[0].p0 === sp.p0 && sel.spans[0].p1 === sp.p1;
            const mine = r.side === 0;
            const onFloor = hasClock
              ? Object.entries(ws.players)
                  .filter(([, l]) => l.sec > 0)
                  .sort((a, b) => b[1].sec - a[1].sec)
                  .slice(0, 5)
                  .map(([id]) => tag(id))
                  .join(" ")
              : "";
            return (
              <li key={sp.p0}>
                <button type="button" onClick={() => onPick(r, sp)} aria-pressed={active} className={`flex min-h-14 w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-raised ${active ? "bg-raised" : ""}`}>
                  <span
                    className="mt-0.5 w-14 shrink-0 rounded-lg py-1 text-center font-display text-lg leading-none tabular-nums text-white"
                    style={{ background: mine ? US : "var(--foreground-dim)" }}
                  >
                    {r.pts}-0
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 text-xs font-extrabold text-foreground">
                      {mine ? teamName : opponent} · {rangeLabel(tl, sp.s0, sp.s1)}
                      {r.pts >= KILL_SHOT && <span className="rounded-full bg-danger/10 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-danger">Kill shot</span>}
                    </span>
                    <span className="mt-0.5 block text-[11px] font-semibold text-foreground-dim">{runTags(ws, r.side, teamName, opponent).join(" · ")}</span>
                    {onFloor && <span className="mt-0.5 block text-[11px] font-semibold text-foreground-mute">Most minutes: {onFloor}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function Inspector({
  tl,
  ws,
  sel,
  floor,
  sec,
  hasClock,
  teamName,
  opponent,
  shots,
  shotSide,
  onShotSide,
  fullName,
  tag,
}: {
  tl: ReturnType<typeof buildTimeline>;
  ws: WindowStats;
  sel: Sel | null;
  floor: string[];
  sec: number;
  hasClock: boolean;
  teamName: string;
  opponent: string;
  shots: Shot[];
  shotSide: "us" | "opp";
  onShotSide: (s: "us" | "opp") => void;
  fullName: (id: string) => string;
  tag: (id: string) => string;
}) {
  const moment = !sel;
  const endSec = sel ? sel.spans[sel.spans.length - 1].s1 : sec;
  const endFloor = useMemo(() => (hasClock && sel && sel.spans.length === 1 ? floorAt(tl, Math.max(0, endSec - 0.01)) : []), [hasClock, sel, tl, endSec]);

  const rows = useMemo(() => {
    const ids = moment && hasClock ? floor : Object.keys(ws.players).filter((id) => busy(ws.players[id]));
    return ids
      .map((id) => ({ id, line: ws.players[id] ?? emptyLine() }))
      .sort((a, b) => (hasClock ? b.line.sec - a.line.sec || b.line.pts - a.line.pts : b.line.pts - a.line.pts));
  }, [moment, hasClock, floor, ws.players]);

  const title = moment ? (hasClock ? "On the floor now" : "Player lines so far") : "Who played in this window";
  const sub = moment
    ? hasClock
      ? `Each player's totals from tip-off through ${secLabel(tl, sec)}`
      : "Totals from tip-off to here. This game has no clock, so there are no minutes or lineups."
    : hasClock
      ? "Minutes, stats and points while on the floor, for just this window"
      : "Stats inside this window";

  const mShots = useMemo(() => shots.filter((s) => ws.eventNs.has(s.n)), [shots, ws.eventNs]);
  const side = shotSide === "us" ? 0 : 1;
  const sideShots = mShots.filter((s) => s.side === side);
  const made = (arr: Shot[]) => arr.filter((s) => s.made).length;

  const focus: (0 | 1)[] = sel?.side === 1 ? [1, 0] : [0, 1];
  const usN = teamName;

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-line bg-surface">
        <div className="border-b border-line px-4 py-2.5">
          <p className={labelCls}>{title}</p>
          <p className="text-[11px] font-semibold text-foreground-mute">{sub}</p>
        </div>
        {rows.length === 0 ? (
          <p className="px-4 py-3 text-sm text-foreground-mute">Nobody on our side did anything here yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-xs tabular-nums">
              <thead>
                <tr className="text-[10px] font-extrabold uppercase tracking-wider text-foreground-mute">
                  <th className="px-4 py-2 text-left">Player</th>
                  {hasClock && <th className="px-2 py-2 text-right">Min</th>}
                  <th className="px-2 py-2 text-right">Pts</th>
                  <th className="px-2 py-2 text-right">FG</th>
                  <th className="px-2 py-2 text-right">3P</th>
                  <th className="px-2 py-2 text-right">Reb</th>
                  <th className="px-2 py-2 text-right">Ast</th>
                  <th className="px-2 py-2 text-right">Stl</th>
                  <th className="px-2 py-2 text-right">TO</th>
                  {hasClock && <th className="px-4 py-2 text-right">+/-</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ id, line: l }) => {
                  const pm = l.pf - l.pa;
                  const still = endFloor.includes(id);
                  return (
                    <tr key={id} className="border-t border-line">
                      <td className="max-w-40 truncate px-4 py-2 text-left font-bold text-foreground">
                        {fullName(id)}
                        {still && <span className="ml-1.5 rounded-full bg-accent/10 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-accent">on at end</span>}
                      </td>
                      {hasClock && <td className="px-2 py-2 text-right text-foreground-dim">{mmss(l.sec)}</td>}
                      <td className="px-2 py-2 text-right font-extrabold text-foreground">{l.pts}</td>
                      <td className="px-2 py-2 text-right text-foreground-dim">{l.fgm}-{l.fga}</td>
                      <td className="px-2 py-2 text-right text-foreground-dim">{l.tpm}-{l.tpa}</td>
                      <td className="px-2 py-2 text-right text-foreground-dim">{l.oreb + l.dreb}</td>
                      <td className="px-2 py-2 text-right text-foreground-dim">{l.ast}</td>
                      <td className="px-2 py-2 text-right text-foreground-dim">{l.stl}</td>
                      <td className={`px-2 py-2 text-right ${l.tov ? "font-bold text-danger" : "text-foreground-dim"}`}>{l.tov}</td>
                      {hasClock && <td className={`px-4 py-2 text-right font-extrabold ${pm > 0 ? "text-data-positive" : pm < 0 ? "text-danger" : "text-foreground-mute"}`}>{signed(pm)}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-line bg-surface">
        <div className="border-b border-line px-4 py-2.5">
          <p className={labelCls}>How the points came</p>
          <p className="text-[11px] font-semibold text-foreground-mute">Both teams over {moment ? "the game so far" : "this window"}</p>
        </div>
        <Compare ws={ws} usName={usN} oppName={opponent} />
        <div className="grid gap-px border-t border-line bg-line sm:grid-cols-2">
          {focus.map((s) => (
            <div key={s} className="bg-surface px-4 py-3">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.12em]" style={{ color: s === 0 ? US : "var(--foreground-dim)" }}>
                {s === 0 ? usN : opponent} scoring
                {sel?.side === s ? " · the run" : ""}
              </p>
              <ul className="mt-1.5 space-y-1.5">
                {explainWindow(ws, s, usN, opponent).map((line, k) => (
                  <li key={k} className="text-xs font-semibold leading-snug text-foreground-dim">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {mShots.length > 0 && (
        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className={labelCls}>Shots in {moment ? "the game so far" : "this window"}</p>
              <p className="text-[11px] font-semibold text-foreground-mute">
                {teamName} {made(mShots.filter((s) => s.side === 0))}/{mShots.filter((s) => s.side === 0).length} · {opponent} {made(mShots.filter((s) => s.side === 1))}/{mShots.filter((s) => s.side === 1).length}
              </p>
            </div>
            <Segmented<"us" | "opp">
              label="Whose shots"
              value={shotSide}
              onChange={onShotSide}
              options={[
                { value: "us", label: teamName },
                { value: "opp", label: opponent },
              ]}
            />
          </div>
          <div className="mx-auto max-w-sm">
            <ShotChart
              shots={sideShots}
              view="dots"
              label={(s) => `${s.p ? tag(s.p) : opponent} ${s.made ? "made" : "missed"} a ${s.three ? "3" : "2"} (${periodLabel(s.q)}${s.c !== null ? ` ${clock(s.c)}` : ""})`}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function Compare({ ws, usName, oppName }: { ws: WindowStats; usName: string; oppName: string }) {
  const u = ws.us;
  const o = ws.opp;
  const e = (l: StatLine) => efg(l);
  const rows: { label: string; a: string; b: string; na: number; nb: number; lowGood?: boolean }[] = [
    { label: "Points", a: String(u.pts), b: String(o.pts), na: u.pts, nb: o.pts },
    { label: "Field goals", a: `${u.fgm}-${u.fga}`, b: `${o.fgm}-${o.fga}`, na: u.fgm, nb: o.fgm },
    { label: "Threes", a: `${u.tpm}-${u.tpa}`, b: `${o.tpm}-${o.tpa}`, na: u.tpm, nb: o.tpm },
    { label: "Free throws", a: `${u.ftm}-${u.fta}`, b: `${o.ftm}-${o.fta}`, na: u.ftm, nb: o.ftm },
    { label: "Effective FG%", a: pct(e(u)), b: pct(e(o)), na: e(u) ?? 0, nb: e(o) ?? 0 },
    { label: "Turnovers", a: String(u.tov), b: String(o.tov), na: u.tov, nb: o.tov, lowGood: true },
    { label: "Off. rebounds", a: String(u.oreb), b: String(o.oreb), na: u.oreb, nb: o.oreb },
    { label: "Steals", a: String(u.stl), b: String(o.stl), na: u.stl, nb: o.stl },
    { label: "Points off turnovers", a: String(ws.mix[0].offTov), b: String(ws.mix[1].offTov), na: ws.mix[0].offTov, nb: ws.mix[1].offTov },
    { label: "Second-chance points", a: String(ws.mix[0].second), b: String(ws.mix[1].second), na: ws.mix[0].second, nb: ws.mix[1].second },
  ];
  return (
    <div className="px-4 py-3">
      <div className="mb-1 flex justify-between text-[10px] font-extrabold uppercase tracking-wider">
        <span style={{ color: US }}>{usName}</span>
        <span className="text-foreground-dim">{oppName}</span>
      </div>
      <ul className="space-y-2">
        {rows.map((r) => {
          const sum = r.na + r.nb;
          const share = sum > 0 ? (r.na / sum) * 100 : 50;
          return (
            <li key={r.label}>
              <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
                <span className="w-16 font-extrabold text-foreground">{r.a}</span>
                <span className="text-center text-[11px] font-bold text-foreground-mute">{r.label}</span>
                <span className="w-16 text-right font-extrabold text-foreground">{r.b}</span>
              </div>
              <div className="mt-0.5 flex h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden>
                <div style={{ width: `${share}%`, background: US }} />
                <div style={{ width: `${100 - share}%`, background: OPP, opacity: 0.55 }} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
