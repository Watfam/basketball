"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Card, Eyebrow } from "@/components/ui/card";
import { derive, fix, pct } from "@/lib/stats/derive";
import {
  TRENDS,
  WINDOWS,
  compare,
  playerLine,
  seasonHighs,
  sentenceFor,
  shooting,
  strengthsAndGrowth,
  teamShare,
  trend,
  windowKeys,
  zoneNotes,
  type Compared,
  type MeetingInput,
  type TrendKey,
  type Window,
} from "@/lib/stats/meeting";
import { Chip, Segmented } from "../chips";
import { ShotChart, type ChartView } from "../shot-chart";
import { Term } from "../term";
import { ResultPill, fmtDate } from "../ui";
import { TrendChart } from "./trend-chart";

type Mode = "game" | "total";

const ordinal = (n: number) => {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
};

function Panel({ eyebrow, title, aside, children }: { eyebrow?: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
          <h2 className="font-display text-2xl uppercase leading-none tracking-wide text-foreground">{title}</h2>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Tile({ label, term, value, sub, rank, showRank }: { label: string; term?: string; value: string; sub?: string; rank?: Compared; showRank: boolean }) {
  const tone = rank?.tier === "top" ? "text-data-positive" : rank?.tier === "bottom" ? "text-danger" : "text-foreground-mute";
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3">
      <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">{term ? <Term k={term}>{label}</Term> : label}</p>
      <p className="font-display text-4xl leading-none text-foreground tabular-nums">{value}</p>
      <p className="mt-1 flex items-center gap-2 text-xs font-semibold text-foreground-mute tabular-nums">
        {sub && <span>{sub}</span>}
        {showRank && rank && rank.rank !== null && <span className={`font-extrabold ${tone}`}>{rank.ties > 1 ? "T-" : ""}{ordinal(rank.rank)} of {rank.of}</span>}
      </p>
    </div>
  );
}

function Talking({ title, tone, rows, empty, showRank }: { title: string; tone: "good" | "grow"; rows: Compared[]; empty: string; showRank: boolean }) {
  return (
    <Card className="space-y-2 px-4 py-4">
      <p className={`text-[11px] font-extrabold uppercase tracking-[0.14em] ${tone === "good" ? "text-data-positive" : "text-danger"}`}>{title}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-foreground-dim">{empty}</p>
      ) : (
        <ul className="space-y-2.5">
          {rows.map((r) => (
            <li key={r.key} className="flex gap-3">
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${tone === "good" ? "bg-data-positive" : "bg-danger"}`} aria-hidden />
              <div>
                <p className="text-base font-bold leading-snug text-foreground">
                  {r.name[0].toUpperCase() + r.name.slice(1)}
                </p>
                <p className="text-sm text-foreground-dim tabular-nums">
                  {sentenceFor(r, showRank)} <span className="text-foreground-mute">(team {r.teamDisplay}{r.detail ? `, his ${r.detail}` : ""})</span>
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Track({ row }: { row: Compared }) {
  if (row.pos === null) return <div className="h-1.5 rounded-full bg-line" />;
  const color = row.tier === "top" ? "bg-data-positive" : row.tier === "bottom" ? "bg-danger" : "bg-foreground-mute";
  return (
    <div className="relative h-1.5 rounded-full bg-line">
      {row.avgPos !== null && <span className="absolute -top-1 h-3.5 w-0.5 rounded bg-foreground-mute/70" style={{ left: `${row.avgPos * 100}%` }} title={`Team average ${row.teamDisplay}`} />}
      <span className={`absolute -top-1.5 -translate-x-1/2 rounded-full border-2 border-surface ${color}`} style={{ left: `${Math.max(2, Math.min(98, row.pos * 100))}%`, width: 18, height: 18 }} />
    </div>
  );
}

function Mini({ label, made, att, pctv }: { label: string; made: number; att: number; pctv: number | null }) {
  return (
    <div className={`grid grid-cols-[6.5rem_1fr_auto] items-center gap-3 py-1.5 text-sm tabular-nums ${att < 5 ? "opacity-55" : ""}`}>
      <span className="font-semibold text-foreground">{label}</span>
      <span className="h-1.5 overflow-hidden rounded-full bg-line">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round((pctv ?? 0) * 100)}%` }} />
      </span>
      <span className="text-right text-foreground-dim">
        <span className="font-extrabold text-foreground">{pct(pctv)}</span> <span className="text-xs">{made}-{att}</span>
      </span>
    </div>
  );
}

export function MeetingView({ input, initialPlayer, teamName, teamId }: { input: MeetingInput; initialPlayer: string | null; teamName: string; teamId: string }) {
  const [playerId, setPlayerId] = useState(() => (input.players.some((p) => p.id === initialPlayer) ? initialPlayer! : (input.players[0]?.id ?? "")));
  const [win, setWin] = useState<Window>("all");
  const [mode, setMode] = useState<Mode>("game");
  const [trendKey, setTrendKey] = useState<TrendKey>("pts");
  const [chart, setChart] = useState<ChartView>("heat");
  const [showRank, setShowRank] = useState(true);

  const player = input.players.find((p) => p.id === playerId);
  const keys = useMemo(() => windowKeys(input.games, win), [input.games, win]);
  const line = useMemo(() => (player ? playerLine(player, keys) : null), [player, keys]);
  const rows = useMemo(() => (player ? compare(input, player.id, keys) : []), [input, player, keys]);
  const byKey = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows]);
  const { strengths, growth } = useMemo(() => strengthsAndGrowth(rows), [rows]);
  const tr = useMemo(() => (player ? trend(input, player.id, keys, trendKey) : null), [input, player, keys, trendKey]);
  const reads = useMemo(() => (player ? TRENDS.map((t) => trend(input, player.id, keys, t.key)).filter((t) => t?.read && t.read.dir !== "flat") : []), [input, player, keys]);
  const highs = useMemo(() => (player ? seasonHighs(input, player.id, keys) : []), [input, player, keys]);
  const share = useMemo(() => (player ? teamShare(input, player.id, keys) : []), [input, player, keys]);
  const shoot = useMemo(() => (player ? shooting(input, player.id, keys) : null), [input, player, keys]);
  const notes = useMemo(() => (shoot ? zoneNotes(shoot.zones) : { hot: [], cold: [] }), [shoot]);
  const gameOf = useMemo(() => new Map(input.games.map((g) => [g.key, g])), [input.games]);

  const pick = (id: string) => {
    setPlayerId(id);
    try {
      window.history.replaceState(null, "", `?player=${encodeURIComponent(id)}`);
    } catch {}
  };

  if (!player || !line) return <p className="text-sm text-foreground-dim">No players have game stats yet.</p>;

  const d = derive(line);
  const gp = Math.max(1, line.gp);
  const div = mode === "game" ? gp : 1;
  const num = (v: number) => (mode === "game" ? fix(v / div) : String(Math.round(v)));
  const playedOf = `${line.gp} of ${keys.size}`;
  const firstName = player.first;
  const small = keys.size < 6;

  return (
    <div className="space-y-8">
      <div className="space-y-3 print:hidden">
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1" role="group" aria-label="Pick a player">
          {input.players.map((p) => (
            <Chip key={p.id} on={p.id === playerId} onClick={() => pick(p.id)}>
              #{p.jersey} {p.first}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<Window> label="Which games" value={win} onChange={setWin} options={WINDOWS} />
          <Segmented<"on" | "off"> label="Rankings" value={showRank ? "on" : "off"} onChange={(v) => setShowRank(v === "on")} options={[{ value: "on", label: "Rankings on" }, { value: "off", label: "Rankings off" }]} />
          <Segmented<Mode> label="Numbers" value={mode} onChange={setMode} options={[{ value: "game", label: "Per game" }, { value: "total", label: "Season totals" }]} />
        </div>
      </div>

      <header>
        <Eyebrow>
          {teamName} - {win === "all" ? "Season" : WINDOWS.find((w) => w.value === win)!.label}
        </Eyebrow>
        <h1 className="font-display text-5xl uppercase leading-[0.95] tracking-wide text-foreground sm:text-6xl">
          <span className="text-accent">#{player.jersey}</span> {player.fullName}
        </h1>
        <p className="mt-2 text-sm font-bold uppercase tracking-wide text-foreground-mute">
          Played {playedOf} games
          {small && line.gp > 0 ? " - a short stretch, so read the percentages with care" : ""}
        </p>
        {/* Plain anchor: Clips embeds a YouTube player, which needs the full page load to get the right isolation headers (see next.config.ts). */}
        <a href={`/teams/${teamId}/film/clips?player=${player.id}`} className="mt-2 inline-block text-xs font-bold uppercase tracking-[0.1em] text-accent underline">
          Film clips
        </a>
      </header>

      {line.gp === 0 ? (
        <Card className="px-5 py-8 text-center text-sm text-foreground-dim">{firstName} did not play in these games. Pick a longer stretch.</Card>
      ) : (
        <>
          <Panel eyebrow={mode === "game" ? "Per game" : "Season totals"} title="The numbers">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 wide:grid-cols-6">
              <Tile label="Points" term="pts" value={num(line.pts)} sub={mode === "game" ? `${line.pts} total` : `${fix(line.pts / gp)} a game`} showRank={showRank} rank={byKey.get("pts")} />
              <Tile label="Rebounds" term="reb" value={num(d.reb)} sub={`${line.oreb} off, ${line.dreb} def`} showRank={showRank} rank={byKey.get("reb")} />
              <Tile label="Assists" term="ast" value={num(line.ast)} sub={`${fix(d.astTov, 2)} assists per turnover`} showRank={showRank} rank={byKey.get("ast")} />
              <Tile label="Steals" term="stl" value={num(line.stl)} showRank={showRank} rank={byKey.get("stl")} />
              <Tile label="Blocks" term="blk" value={num(line.blk)} showRank={showRank} rank={byKey.get("blk")} />
              <Tile showRank={showRank} label="Turnovers" term="tov" value={num(line.tov)} sub={`${pct(d.tovPct, 1)} of possessions`} />
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 wide:grid-cols-6">
              <Tile label="FG%" term="fgpct" value={pct(d.fgPct)} sub={`${line.fgm}-${line.fga}`} showRank={showRank} rank={byKey.get("fg")} />
              <Tile label="3P%" term="tppct" value={pct(d.tpPct)} sub={`${line.tpm}-${line.tpa}`} showRank={showRank} rank={byKey.get("tp")} />
              <Tile label="FT%" term="ftpct" value={pct(d.ftPct)} sub={`${line.ftm}-${line.fta}`} showRank={showRank} rank={byKey.get("ft")} />
              <Tile showRank={showRank} label="eFG%" term="efg" value={pct(d.efg, 1)} sub={`${fix(d.pps, 2)} points a shot`} />
              <Tile label="TS%" term="ts" value={pct(d.ts, 1)} showRank={showRank} rank={byKey.get("ts")} />
              <Tile label="Rebound %" term="rebpct" value={pct(d.rebPct, 1)} sub={`${pct(d.orbPctOn, 0)} off, ${pct(d.drbPctOn, 0)} def`} showRank={showRank} rank={byKey.get("rebpct")} />
            </div>
          </Panel>

          <div className="grid gap-3 wide:grid-cols-2">
            <Talking showRank={showRank} title={`What ${firstName} does well`} tone="good" rows={strengths} empty={`Nothing stands out above the rest of the team yet. Most of ${firstName}'s numbers sit in the middle of the group.`} />
            <Talking showRank={showRank} title={`Where ${firstName} can grow`} tone="grow" rows={growth} empty={`Nothing sits at the bottom of the team. ${firstName} is not trailing the group in any area.`} />
          </div>

          <Panel eyebrow="Game by game" title="Trend" aside={<span className="text-xs font-semibold text-foreground-mute">Bars: each game. Line: three-game average.</span>}>
            <Card className="space-y-3 px-4 py-4">
              <div className="flex flex-wrap gap-1.5">
                {TRENDS.map((t) => (
                  <Chip key={t.key} on={t.key === trendKey} onClick={() => setTrendKey(t.key)}>
                    {t.label}
                  </Chip>
                ))}
              </div>
              {tr && tr.points.length > 0 ? <TrendChart trend={tr} /> : <p className="text-sm text-foreground-dim">No games to chart.</p>}
              {tr?.read && (
                <p className="text-sm text-foreground-dim">
                  Last three games:{" "}
                  <span className={`font-extrabold ${tr.read.good === null ? "" : tr.read.good ? "text-data-positive" : "text-danger"}`}>
                    {tr.def.kind === "pct" ? pct(tr.read.recent) : fix(tr.read.recent)}
                  </span>{" "}
                  against {tr.def.kind === "pct" ? pct(tr.read.before) : fix(tr.read.before)} in the games before.
                </p>
              )}
            </Card>
            {reads.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {reads.map((t) => (
                  <span
                    key={t!.def.key}
                    className={`rounded-full border px-3 py-1.5 text-xs font-extrabold tabular-nums ${t!.read!.good ? "border-data-positive/40 bg-data-positive/10 text-data-positive" : "border-danger/40 bg-danger/10 text-danger"}`}
                  >
                    {t!.read!.dir === "up" ? "▲" : "▼"} {t!.def.label} {t!.def.kind === "pct" ? pct(t!.read!.recent) : fix(t!.read!.recent)} <span className="font-semibold opacity-75">vs {t!.def.kind === "pct" ? pct(t!.read!.before) : fix(t!.read!.before)}</span>
                  </span>
                ))}
              </div>
            )}
          </Panel>

          {showRank && <Panel eyebrow="Compared with teammates" title="Against the team" aside={<span className="text-xs font-semibold text-foreground-mute">Best is to the right. The tick is the team average.</span>}>
            <Card className="divide-y divide-line px-4">
              {rows.map((r) => (
                <div key={r.key} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-1 py-3 sm:grid-cols-[6.5rem_6.5rem_minmax(0,1fr)_6rem]">
                  <span className="text-sm font-extrabold text-foreground">{r.term ? <Term k={r.term}>{r.label}</Term> : r.label}</span>
                  <span className="text-right text-sm tabular-nums sm:text-left">
                    <span className="font-display text-xl text-foreground">{r.display}</span> <span className="text-xs text-foreground-mute">{r.detail}</span>
                  </span>
                  <div className="col-span-2 px-1 sm:col-span-1">
                    <Track row={r} />
                  </div>
                  <span className="col-span-2 text-xs font-bold text-foreground-mute tabular-nums sm:col-span-1 sm:text-right">
                    {r.rank === null ? "Too few to rank" : `${r.ties > 1 ? "T-" : ""}${ordinal(r.rank)} of ${r.of} - team ${r.teamDisplay}`}
                  </span>
                </div>
              ))}
            </Card>
          </Panel>}

          {shoot && (
            <Panel
              eyebrow={`${shoot.shots.length} shots`}
              title="Shooting"
              aside={
                <Segmented<ChartView> label="Chart style" value={chart} onChange={setChart} options={[{ value: "heat", label: "Zones" }, { value: "dots", label: "Every shot" }]} />
              }
            >
              <div className="grid gap-4 wide:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                <div className="space-y-3">
                  <ShotChart shots={shoot.shots} view={chart} />
                  <div className="space-y-1.5">
                    <Eyebrow>Where his shots come from</Eyebrow>
                    <div className="flex h-3 overflow-hidden rounded-full bg-line">
                      {shoot.profile.map((p, i) => (
                        <span key={p.label} style={{ width: `${p.freq * 100}%`, opacity: 1 - i * 0.2 }} className="bg-accent" title={`${p.label}: ${p.att}`} />
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-foreground-dim tabular-nums">
                      {shoot.profile.map((p, i) => (
                        <span key={p.label} className="flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-accent" style={{ opacity: 1 - i * 0.2 }} aria-hidden />
                          {p.label} {pct(p.freq)}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  {(notes.hot.length > 0 || notes.cold.length > 0) && (
                    <Card className="space-y-1.5 px-4 py-3 text-sm leading-relaxed text-foreground">
                      {notes.hot.map((z) => (
                        <p key={z.id}>
                          <span className="font-extrabold text-data-positive">Strong: </span>
                          {z.label.toLowerCase()}, {pct(z.pct)} on {z.att} shots against {pct(z.teamPct)} for the rest of the team.
                        </p>
                      ))}
                      {notes.cold.map((z) => (
                        <p key={z.id}>
                          <span className="font-extrabold text-danger">Struggles: </span>
                          {z.label.toLowerCase()}, {pct(z.pct)} on {z.att} shots against {pct(z.teamPct)} for the rest of the team.
                        </p>
                      ))}
                    </Card>
                  )}
                  <Card className="overflow-x-auto px-4 py-2">
                    <table className="w-full min-w-[22rem] text-sm tabular-nums">
                      <thead>
                        <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                          <th className="py-1.5 text-left">Spot</th>
                          <th className="px-2 py-1.5 text-right">Shots</th>
                          <th className="px-2 py-1.5 text-right">FG%</th>
                          <th className="px-2 py-1.5 text-right">Rest of team</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...shoot.zones].filter((z) => z.att > 0).sort((a, b) => b.att - a.att).map((z) => {
                          const gap = z.pct !== null && z.teamPct !== null && z.att >= 5 ? z.pct - z.teamPct : 0;
                          return (
                            <tr key={z.id} className="border-t border-line">
                              <th scope="row" className="py-2 text-left font-semibold text-foreground">{z.label}</th>
                              <td className="px-2 py-2 text-right text-foreground-dim">{z.made}-{z.att}</td>
                              <td className={`px-2 py-2 text-right font-extrabold ${gap >= 0.08 ? "text-data-positive" : gap <= -0.08 ? "text-danger" : "text-foreground"}`}>{pct(z.pct)}</td>
                              <td className="px-2 py-2 text-right text-foreground-mute">{pct(z.teamPct)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </Card>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {shoot.situations.map((s) => (
                  <Card key={s.title} className="px-4 py-3">
                    <Eyebrow>{s.title}</Eyebrow>
                    <div className="mt-1 divide-y divide-line">
                      {s.rows.map((r) => (
                        <Mini key={r.label} label={r.label} made={r.made} att={r.att} pctv={r.pct} />
                      ))}
                    </div>
                  </Card>
                ))}
              </div>
              <p className="text-xs text-foreground-mute">Rows with fewer than five shots are faded: too few to say much.</p>
            </Panel>
          )}

          <div className="grid gap-6 wide:grid-cols-2">
            {highs.length > 0 && (
              <Panel eyebrow={win === "all" ? "This season" : "In this stretch"} title="Best games">
                <Card className="divide-y divide-line px-4">
                  {highs.map((h) => (
                    <div key={h.label} className="flex items-center gap-3 py-2.5">
                      <span className="w-9 font-display text-3xl leading-none text-foreground tabular-nums">{h.value}</span>
                      <span className="text-sm font-bold text-foreground">{h.label}</span>
                      <span className="ml-auto text-xs font-semibold text-foreground-mute">
                        vs {h.opponent}, {fmtDate(h.date)}
                      </span>
                    </div>
                  ))}
                </Card>
              </Panel>
            )}
            <Panel eyebrow="His part of the team" title="Share of the team's totals">
              <Card className="space-y-3 px-4 py-4">
                {share.map((s) => (
                  <div key={s.label} className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-3 text-sm tabular-nums">
                    <span className="font-semibold text-foreground">{s.label}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-line">
                      <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round((s.share ?? 0) * 100)}%` }} />
                    </span>
                    <span className="text-right font-extrabold text-foreground">{pct(s.share)}</span>
                  </div>
                ))}
                <p className="text-xs text-foreground-mute">Of everything the team did in the games shown. Five players share the floor, so 20% is an even split.</p>
              </Card>
            </Panel>
          </div>

          <Panel eyebrow="Every game he played" title="Game log">
            <Card className="overflow-x-auto px-4 py-2">
              <table className="w-full min-w-[40rem] text-sm tabular-nums">
                <thead>
                  <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                    <th className="py-1.5 text-left">Game</th>
                    {["PTS", "REB", "AST", "STL", "BLK", "TO"].map((h) => (
                      <th key={h} className="px-2 py-1.5 text-right">{h}</th>
                    ))}
                    <th className="px-2 py-1.5 text-right">FG</th>
                    <th className="px-2 py-1.5 text-right">3P</th>
                    <th className="px-2 py-1.5 text-right">FT</th>
                  </tr>
                </thead>
                <tbody>
                  {player.games
                    .filter((g) => keys.has(g.key))
                    .map(({ key, line: l }) => {
                      const g = gameOf.get(key);
                      if (!g) return null;
                      return (
                        <tr key={key} className="border-t border-line">
                          <th scope="row" className="py-2 text-left">
                            <span className="flex items-center gap-2">
                              <ResultPill result={g.result} />
                              <span className="text-xs font-bold text-foreground">
                                {g.location === "away" ? "@" : "vs"} {g.opponent}
                                <span className="block text-[10px] font-semibold uppercase tracking-wide text-foreground-mute">
                                  {fmtDate(g.date)} - {g.us}-{g.opp}
                                </span>
                              </span>
                            </span>
                          </th>
                          <td className="px-2 py-2 text-right font-extrabold text-foreground">{l.pts}</td>
                          <td className="px-2 py-2 text-right text-foreground-dim">{l.oreb + l.dreb}</td>
                          <td className="px-2 py-2 text-right text-foreground-dim">{l.ast}</td>
                          <td className="px-2 py-2 text-right text-foreground-dim">{l.stl}</td>
                          <td className="px-2 py-2 text-right text-foreground-dim">{l.blk}</td>
                          <td className="px-2 py-2 text-right text-foreground-dim">{l.tov}</td>
                          <td className="px-2 py-2 text-right text-foreground-dim">{l.fgm}-{l.fga}</td>
                          <td className="px-2 py-2 text-right text-foreground-dim">{l.tpm}-{l.tpa}</td>
                          <td className="px-2 py-2 text-right text-foreground-dim">{l.ftm}-{l.fta}</td>
                        </tr>
                      );
                    })}
                </tbody>
                <tfoot>
                  {(
                    [
                      ["Total", 1],
                      ["Per game", gp],
                    ] as const
                  ).map(([label, by]) => (
                    <tr key={label} className="border-t-2 border-line-strong font-extrabold text-foreground">
                      <th scope="row" className="py-2 text-left text-xs uppercase tracking-wide">{label}</th>
                      {[line.pts, d.reb, line.ast, line.stl, line.blk, line.tov].map((v, i) => (
                        <td key={i} className="px-2 py-2 text-right">{by === 1 ? v : fix(v / by)}</td>
                      ))}
                      <td className="px-2 py-2 text-right">{by === 1 ? `${line.fgm}-${line.fga}` : `${fix(line.fgm / by)}-${fix(line.fga / by)}`}</td>
                      <td className="px-2 py-2 text-right">{by === 1 ? `${line.tpm}-${line.tpa}` : `${fix(line.tpm / by)}-${fix(line.tpa / by)}`}</td>
                      <td className="px-2 py-2 text-right">{by === 1 ? `${line.ftm}-${line.fta}` : `${fix(line.ftm / by)}-${fix(line.fta / by)}`}</td>
                    </tr>
                  ))}
                </tfoot>
              </table>
            </Card>
          </Panel>
        </>
      )}
    </div>
  );
}
