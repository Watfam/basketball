"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { findLineup, momentCode, parseMoment, rangeLabel, secLabel, spanBySeconds, windowStats, type Span } from "@/lib/stats/timeline";
import type { PeriodId } from "@/lib/stats/periods";
import { StatsControls, TeamViewStrip } from "../stats-frame";
import { Section, SubHead } from "../season/section";
import { ShotsView } from "../season/shots-view";
import { abbr, buildModel, flowIdx, jerseyTag, mmss, periodSel, windowEnd, type GameData, type Sel } from "./model";
import { Mast } from "./mast";
import { Why } from "./why";
import { TeamTable } from "./team-table";
import { Box } from "./box";
import { GameChart, type Mode } from "./chart";
import { Find, type FindTab, type RunFilter } from "./find";
import { Plays } from "./plays";
import { ClosingSection } from "./closing";

const MAX_PICK = 5;
const JUMPS: [string, string][] = [
  ["why", "What drove it"],
  ["team", "Team"],
  ["box", "Box score"],
  ["flow", "Game flow"],
  ["closing", "Closing"],
  ["shots", "Shots"],
];

/** The game page: scoreboard, what drove it, team numbers, box score, game flow and shots, all reading one shared window. */
export function GameView({ data, teamName, children }: { data: GameData; teamName: string; children?: ReactNode }) {
  const m = useMemo(() => buildModel(data), [data]);
  const { tl, total } = m;
  const { usName, oppName } = data;

  const [sel, setSel] = useState<Sel | null>(() => periodSel(m.per.all));
  const [t, setT] = useState(total);
  const [mode, setMode] = useState<Mode>("win");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(20);
  const [tab, setTab] = useState<FindTab>("runs");
  const [runFilter, setRunFilter] = useState<RunFilter>("all");
  const [picked, setPicked] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const tRef = useRef(total);
  const speedRef = useRef(20);

  const found = useMemo<Span[]>(() => (picked.length ? findLineup(tl, picked) : []), [tl, picked]);

  const select = useCallback((s: Sel | null, at?: number) => {
    setPlaying(false);
    setSel(s);
    const end = s ? windowEnd(s.spans) : (at ?? 0);
    tRef.current = end;
    setT(end);
  }, []);

  const onPeriod = useCallback(
    (id: PeriodId) => {
      const p = m.per[id];
      if (p) select(periodSel(p));
    },
    [m, select],
  );
  const jump = useCallback(
    (k: number) => {
      const i = Math.max(0, Math.min(m.data.flow.length - 1, k));
      select(null, m.flowSec[i]);
    },
    [m, select],
  );
  const jumpToPlay = useCallback(
    (k: number) => {
      jump(k);
      document.getElementById("chartcard")?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [jump],
  );

  const onRun = (i: number) => {
    const r = data.runs[i];
    setMode("win");
    select({ kind: "run", spans: [m.runSpans[i]], label: `${r.side === 1 ? oppName : usName} ${r.pts}-0 run`, side: r.side, run: i });
  };
  const onDrought = (i: number) => {
    const sp = m.droughtSpans[i];
    setMode("win");
    select({ kind: "drought", spans: [sp], label: `${usName} scoreless, ${rangeLabel(tl, sp.s0, sp.s1)}`, side: null, run: i });
  };
  const applyPick = (ids: string[]) => {
    setPicked(ids);
    const f = ids.length ? findLineup(tl, ids) : [];
    if (f.length) {
      setMode("win");
      select({ kind: "lineup", spans: f, label: `${jerseyTag(data.players, ids)} together`, side: null, run: null });
    } else if (sel?.kind === "lineup") onPeriod("all");
  };
  const togglePick = (id: string) => {
    if (picked.includes(id)) applyPick(picked.filter((x) => x !== id));
    else if (picked.length < MAX_PICK) applyPick([...picked, id]);
  };
  const onStretch = (i: number) => {
    const sp = found[i];
    if (sp) select({ kind: "lineup", spans: [sp], label: `${jerseyTag(data.players, picked)}, ${rangeLabel(tl, sp.s0, sp.s1)}`, side: null, run: null });
  };
  const onMoment = (sec: number) => select(null, sec);
  const onRange = (a: number, b: number) => {
    setPlaying(false);
    setSel({ kind: "range", spans: [spanBySeconds(tl, a, b)], label: "Selected window", side: null, run: null });
    tRef.current = b;
    setT(b);
  };
  const onMode = (md: Mode) => {
    setMode(md);
    if (md === "scrub" && sel) select(null, t);
  };
  const onPlay = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    const start = t >= total - 1 ? 0 : t;
    tRef.current = start;
    setT(start);
    setSel(null);
    setPlaying(true);
  };
  const onSpeed = (s: number) => {
    speedRef.current = s;
    setSpeed(s);
  };
  const k = flowIdx(m.flowSec, t);
  const onNext = () => jump(k + 1);
  const onPrev = () => jump(m.flowSec[k] < t - 1e-6 ? k : k - 1);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    let paint = 0;
    const step = (now: number) => {
      const next = Math.min(total, tRef.current + ((now - last) / 1000) * (total / speedRef.current));
      last = now;
      tRef.current = next;
      if (now - paint > 33 || next >= total) {
        paint = now;
        setT(next);
      }
      if (next >= total) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, total]);

  // Share links: ?t=Q3-2:41 for a moment, ?t=Q3-4:00~Q3-1:10 for a stretch.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("t");
    if (q) {
      const parts = q.split("~");
      const a = parseMoment(tl, parts[0]);
      const b = parts[1] ? parseMoment(tl, parts[1]) : null;
      if (a !== null && b !== null && Math.abs(a - b) > 1) {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        const hit = m.perList.find((p) => p.spans.length === 1 && Math.abs(p.spans[0].s0 - lo) < 1 && Math.abs(p.spans[0].s1 - hi) < 1);
        const next: Sel = hit ? periodSel(hit) : { kind: "range", spans: [spanBySeconds(tl, lo, hi)], label: "Selected window", side: null, run: null };
        setSel(next);
        tRef.current = hi;
        setT(hi);
      } else if (a !== null) {
        setSel(null);
        tRef.current = a;
        setT(a);
      }
    }
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  const shareCode = useCallback((): string | null => {
    if (!sel) return t < total - 1 ? momentCode(tl, t) : null;
    if (sel.spans.length !== 1 || sel.kind === "lineup" || (sel.kind === "period" && sel.id === "all")) return null;
    const sp = sel.spans[0];
    return `${momentCode(tl, sp.s0)}~${momentCode(tl, sp.s1)}`;
  }, [sel, t, tl, total]);

  useEffect(() => {
    if (!hydrated || playing) return;
    const id = setTimeout(() => {
      try {
        const u = new URL(window.location.href);
        const c = shareCode();
        if (c) u.searchParams.set("t", c);
        else u.searchParams.delete("t");
        window.history.replaceState(null, "", u.toString());
      } catch {}
    }, 600);
    return () => clearTimeout(id);
  }, [hydrated, playing, shareCode]);

  const onCopy = async () => {
    const u = new URL(window.location.href);
    const c = shareCode();
    if (c) u.searchParams.set("t", c);
    else u.searchParams.delete("t");
    try {
      await navigator.clipboard.writeText(u.toString());
    } catch {
      window.prompt("Copy this link", u.toString());
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  useEffect(() => {
    const onScroll = () => {
      let cur: string | null = null;
      for (const [id] of JUMPS) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top < 140) cur = id;
      }
      setActive((a) => (a === cur ? a : cur));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const dSel = useDeferredValue(sel);
  const dT = useDeferredValue(t);
  const ws = useMemo(() => {
    if (dSel?.kind === "period" && dSel.id) return m.per[dSel.id].ws;
    return windowStats(tl, dSel ? dSel.spans : [spanBySeconds(tl, 0, dT)]);
  }, [m, tl, dSel, dT]);
  const selId = dSel?.kind === "period" ? (dSel.id ?? null) : null;
  const endSec = dSel ? windowEnd(dSel.spans) : dT;
  const winLabel = dSel ? dSel.label : dT >= total - 1 ? "Whole game" : "Game so far";

  const shotList = useMemo(() => data.shots.filter((s) => ws.eventNs.has(s.n)), [data.shots, ws]);
  const shotNote = useMemo(() => {
    const us = shotList.filter((s) => s.side === 0);
    const op = shotList.filter((s) => s.side === 1);
    const mk = (a: typeof us) => a.filter((s) => s.made).length;
    return `${usName} ${mk(us)}/${us.length} · ${oppName} ${mk(op)}/${op.length} in ${dSel ? "this window" : "the game so far"}`;
  }, [shotList, usName, oppName, dSel]);
  const explorerPlayers = useMemo(() => data.players.map((p) => ({ id: p.id, jersey: p.jersey, name: p.name })), [data.players]);
  const explorerGames = useMemo(() => [{ id: data.shots[0]?.game ?? "game", label: data.eyebrow, opponent: oppName }], [data.shots, data.eyebrow, oppName]);

  const boxNote = `${winLabel} · ${usName} ${ws.us.pts}, ${oppName} ${ws.opp.pts}${dSel && dSel.kind !== "period" ? ` · ${mmss(ws.sec)} of game time` : ""}`;

  const barTitle = sel ? sel.label : t >= total - 1 ? "Whole game" : `Moment · ${secLabel(tl, t)}`;
  const barSub = sel
    ? `${sel.spans.length > 1 ? `${sel.spans.length} stretches` : rangeLabel(tl, sel.spans[0].s0, sel.spans[0].s1)} · ${mmss(sel.spans.reduce((a, s) => a + (s.s1 - s.s0), 0))} of game time`
    : "Everything below is totals from tip-off to this point";
  const barScore = ws.us.pts;
  const barOpp = ws.opp.pts;
  const atFull = sel?.kind === "period" && sel.id === "all";

  return (
    <main data-wide className="mx-auto w-full max-w-md flex-1 px-4 pb-16">
      <div className="top2">
        <div className="brand">
          <span>Game page</span>
          <b>{teamName}</b>
        </div>
        <StatsControls />
      </div>
      <TeamViewStrip />

      <Mast m={m} selId={selId} onPeriod={onPeriod} />

      <Section id="why" title="What drove it">
        <Why m={m} ws={ws} sel={dSel} selId={selId} onPeriod={onPeriod} />
      </Section>

      <nav className="winbar" aria-label="Current window and sections">
        <div className="what">
          <b>{barTitle}</b>
          <span>{barSub}</span>
        </div>
        <div className="sc">
          <span className="u">{abbr(usName)}</span>{" "}
          <span>
            <span className="u">{barScore}</span>–<span className="o">{barOpp}</span>
          </span>{" "}
          <span className="o">{abbr(oppName)}</span>
        </div>
        {!atFull && (
          <button type="button" className="lk" onClick={() => onPeriod("all")}>
            Back to full game
          </button>
        )}
        <div className="jump">
          {JUMPS.filter(([id]) => id !== "closing" || data.closing).map(([id, label]) => (
            <a key={id} href={`#${id}`} className={active === id ? "on" : undefined}>
              {label}
            </a>
          ))}
        </div>
      </nav>

      <Section id="team" title="Team numbers" note="Both teams, every quarter and half. Tap a column to read it in the box score.">
        <TeamTable m={m} ws={ws} selId={selId} winLabel={winLabel} onPeriod={onPeriod} />
      </Section>

      <Section id="box" title="Box score" note={boxNote}>
        <Box m={m} ws={ws} sel={dSel} selId={selId} onPeriod={onPeriod} />
      </Section>

      <Section id="flow" title="Game flow" note="Drag across the chart, tap a quarter, or tap a run. The box score, team numbers and everything below follow what you pick.">
        <GameChart
          m={m}
          sel={sel}
          t={t}
          playing={playing}
          mode={mode}
          speed={speed}
          copied={copied}
          picked={picked}
          found={found}
          onMode={onMode}
          onSpeed={onSpeed}
          onPlay={onPlay}
          onPrev={onPrev}
          onNext={onNext}
          onCopy={onCopy}
          onSlide={jump}
          onPeriod={onPeriod}
          onRun={onRun}
          onJersey={(id) => {
            setTab("lineups");
            togglePick(id);
          }}
          onMoment={onMoment}
          onRange={onRange}
          onGrab={() => setPlaying(false)}
        />

        <SubHead title="Find a moment" note="Jump the chart to a run, to every minute a group of players shared the floor, or to a dry spell." />
        <Find
          m={m}
          sel={sel}
          tab={tab}
          onTab={setTab}
          runFilter={runFilter}
          onRunFilter={setRunFilter}
          picked={picked}
          found={found}
          onRun={onRun}
          onFive={applyPick}
          onPick={togglePick}
          onStretch={onStretch}
          onAllStretches={() => applyPick(picked)}
          onDrought={onDrought}
        />

        <SubHead title="Plays" note="Tap any line to move the chart there." />
        <Plays m={m} endSec={endSec} onJump={jumpToPlay} />
      </Section>

      {data.closing && (
        <Section id="closing" title="Closing time" note="The last five minutes of the fourth quarter.">
          <ClosingSection c={data.closing} usName={abbr(usName)} oppName={abbr(oppName)} />
        </Section>
      )}

      <Section id="shots" title="Shots" note={shotNote}>
        <ShotsView shots={shotList} players={explorerPlayers} games={explorerGames} usName={usName} oppName={oppName} hidePeriod />
      </Section>

      {children}
    </main>
  );
}
