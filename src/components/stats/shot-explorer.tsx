"use client";

import { useMemo, useState } from "react";
import type { Shot } from "@/lib/stats/game";
import { pct, fix } from "@/lib/stats/derive";
import { DEFAULT_FILTER, filterShots, summarize, zoneStats, type MarginBucket, type ShotFilter } from "@/lib/stats/shots";
import { ZONES, type ZoneId } from "@/lib/stats/zones";
import { periodLabel } from "@/lib/stats/describe";
import { Chip, ChipRow, Segmented } from "./chips";
import { ShotChart, heatColor, type ChartView } from "./shot-chart";
import { Term } from "./term";

export interface ExplorerPlayer {
  id: string;
  jersey: string;
  name: string;
}
export interface ExplorerGame {
  id: string;
  label: string;
  opponent: string;
}

const MARGINS: { value: MarginBucket; label: string }[] = [
  { value: "any", label: "Any score" },
  { value: "ahead", label: "Leading" },
  { value: "behind", label: "Trailing" },
  { value: "tied", label: "Tied" },
  { value: "close", label: "Within 5" },
  { value: "clutch", label: "Clutch" },
];

const toggle = <T,>(list: T[] | null, v: T): T[] | null => {
  const cur = list ?? [];
  const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
  return next.length ? next : null;
};

function activeCount(f: ShotFilter, locked: ExplorerLock | undefined): number {
  let n = 0;
  if (f.games && !locked?.games) n++;
  if (f.players && !locked?.players) n++;
  if (f.onFloorAll) n++;
  if (f.periods) n++;
  if (f.result !== "all") n++;
  if (f.type !== "all") n++;
  if (f.zones) n++;
  if (f.assisted !== "all") n++;
  if (f.margin !== "any") n++;
  if (f.opponents) n++;
  return n;
}

export interface ExplorerLock {
  players?: boolean;
  games?: boolean;
}

/**
 * The dynamic shot chart: every filter combines with every other. Locking players or games pins that
 * part of the filter (a player's page is locked to the player, a game's page to the game).
 */
export function ShotExplorer({
  shots,
  players,
  games,
  initial,
  lock,
  showSide = true,
  usName = "Ours",
  oppName = "Opponents",
}: {
  shots: Shot[];
  players: ExplorerPlayer[];
  games: ExplorerGame[];
  initial?: Partial<ShotFilter>;
  lock?: ExplorerLock;
  showSide?: boolean;
  usName?: string;
  oppName?: string;
}) {
  const [f, setF] = useState<ShotFilter>({ ...DEFAULT_FILTER, ...initial });
  const [view, setView] = useState<ChartView>("heat");
  const patch = (p: Partial<ShotFilter>) => setF((cur) => ({ ...cur, ...p }));

  const gameById = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const opponents = useMemo(() => [...new Set(games.map((g) => g.opponent))], [games]);
  const hasOT = useMemo(() => shots.some((s) => s.q > 4), [shots]);

  const filtered = useMemo(() => filterShots(shots, f, (g) => gameById.get(g)?.opponent ?? ""), [shots, f, gameById]);
  const sum = useMemo(() => summarize(filtered), [filtered]);
  const zones = useMemo(() => zoneStats(filtered), [filtered]);
  const n = activeCount(f, lock);

  const reset = () => setF({ ...DEFAULT_FILTER, side: f.side, players: lock?.players ? f.players : null, games: lock?.games ? f.games : null });
  const preset = (p: Partial<ShotFilter>) => setF({ ...DEFAULT_FILTER, side: f.side, players: f.players, games: f.games, ...p });

  const shotLabel = (s: Shot) => {
    const who = s.side === 1 ? "Opponent" : (playerById.get(s.p ?? "") ? `#${playerById.get(s.p ?? "")!.jersey} ${playerById.get(s.p ?? "")!.name}` : "Us");
    const assist = s.ast && playerById.get(s.ast) ? `, assist #${playerById.get(s.ast)!.jersey}` : "";
    return `${who} - ${s.three ? "3PT" : "2PT"} ${s.made ? "made" : "missed"}, ${s.dist.toFixed(0)} ft - ${periodLabel(s.q)}${assist}`;
  };

  const roster = players.filter((p) => shots.some((s) => s.side === 0 && s.p === p.id) || f.side === "opp");

  return (
    <div className="grid gap-4 wide:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="space-y-3">
        <div className="grid grid-cols-4 gap-2 text-center">
          <Tile label="FG" value={`${sum.made}-${sum.att}`} sub={pct(sum.att ? sum.made / sum.att : null)} />
          <Tile label="3PT" value={`${sum.three.made}-${sum.three.att}`} sub={pct(sum.three.att ? sum.three.made / sum.three.att : null)} />
          <Tile term="efg" label="eFG%" value={pct(sum.efg)} sub={`${fix(sum.pps, 2)} pts/shot`} />
          <Tile label="Avg dist" value={sum.avgDist === null ? "–" : `${sum.avgDist.toFixed(0)} ft`} sub={sum.made ? `${pct(sum.assistedPct)} assisted` : "–"} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented<ChartView>
            label="Chart style"
            value={view}
            onChange={setView}
            options={[
              { value: "heat", label: "Zones" },
              { value: "dots", label: "Every shot" },
            ]}
          />
          {showSide && (
            <Segmented<"us" | "opp">
              label="Whose shots to show"
              value={f.side}
              onChange={(side) => patch({ side, players: lock?.players ? f.players : null })}
              options={[
                { value: "us", label: usName },
                { value: "opp", label: oppName },
              ]}
            />
          )}
        </div>

        <ShotChart shots={filtered} view={view} label={shotLabel} selectedZones={f.zones} onZone={(z) => patch({ zones: toggle(f.zones, z) })} />

        {view === "dots" ? (
          <p className="flex items-center justify-center gap-4 text-[11px] font-bold text-foreground-mute">
            <span className="flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-full bg-data-positive" /> Made
            </span>
            <span className="flex items-center gap-1.5">
              <span className="font-extrabold text-danger">×</span> Missed
            </span>
          </p>
        ) : (
          <HeatLegend />
        )}
      </div>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">Quick</span>
          <Chip on={false} onClick={() => preset({})}>All shots</Chip>
          <Chip on={false} onClick={() => preset({ type: "3" })}>Threes</Chip>
          <Chip on={false} onClick={() => preset({ zones: ["rim", "paint"] })}>Rim and paint</Chip>
          <Chip on={false} onClick={() => preset({ margin: "clutch" })}>Clutch</Chip>
          <Chip on={false} onClick={() => preset({ assisted: "unassisted", result: "made" })}>Self-created buckets</Chip>
          <Chip on={false} onClick={() => preset({ result: "missed" })}>Misses</Chip>
        </div>

        <details open className="group rounded-2xl border border-line bg-surface">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-sm font-extrabold text-foreground">
            <span>
              Filters
              {n > 0 && <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-[11px] text-white">{n}</span>}
            </span>
            <span className="flex items-center gap-3">
              {n > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    reset();
                  }}
                  className="text-xs font-bold text-accent"
                >
                  Clear
                </button>
              )}
              <span className="text-foreground-mute transition-transform group-open:rotate-180" aria-hidden>
                ▾
              </span>
            </span>
          </summary>
          <div className="space-y-4 border-t border-line px-4 py-4">
            {!lock?.players && (
              <ChipRow label={f.side === "us" ? "Shooter" : "On the floor"} hint={f.players ? `${f.players.length} selected` : "everyone"}>
                {roster.map((p) => (
                  <Chip key={p.id} on={!!f.players?.includes(p.id)} onClick={() => patch({ players: toggle(f.players, p.id) })}>
                    #{p.jersey} {p.name.split(" ").slice(-1)[0]}
                  </Chip>
                ))}
              </ChipRow>
            )}

            <ChipRow label="Quarter" hint={f.periods ? undefined : "all"}>
              {[1, 2, 3, 4, ...(hasOT ? [5] : [])].map((q) => (
                <Chip key={q} on={!!f.periods?.includes(q)} onClick={() => patch({ periods: toggle(f.periods, q) })}>
                  {periodLabel(q)}
                </Chip>
              ))}
              <Chip on={!!f.periods && f.periods.length === 2 && f.periods.includes(1) && f.periods.includes(2)} onClick={() => patch({ periods: [1, 2] })}>
                1st half
              </Chip>
              <Chip on={!!f.periods && f.periods.length === 2 && f.periods.includes(3) && f.periods.includes(4)} onClick={() => patch({ periods: [3, 4] })}>
                2nd half
              </Chip>
            </ChipRow>

            {!lock?.games && games.length > 1 && (
              <ChipRow label="Game" hint={f.games ? `${f.games.length} selected` : "all"}>
                {games.map((g) => (
                  <Chip key={g.id} on={!!f.games?.includes(g.id)} onClick={() => patch({ games: toggle(f.games, g.id) })}>
                    {g.label}
                  </Chip>
                ))}
              </ChipRow>
            )}

            {!lock?.games && opponents.length > 1 && (
              <ChipRow label="Opponent">
                {opponents.map((o) => (
                  <Chip key={o} on={!!f.opponents?.includes(o)} onClick={() => patch({ opponents: toggle(f.opponents, o) })}>
                    {o}
                  </Chip>
                ))}
              </ChipRow>
            )}

            <div className="flex flex-wrap gap-x-5 gap-y-3">
              <ChipRow label="Result">
                <Segmented<ShotFilter["result"]>
                  label="Result"
                  value={f.result}
                  onChange={(result) => patch({ result })}
                  options={[
                    { value: "all", label: "All" },
                    { value: "made", label: "Made" },
                    { value: "missed", label: "Missed" },
                  ]}
                />
              </ChipRow>
              <ChipRow label="Shot type">
                <Segmented<ShotFilter["type"]>
                  label="Shot type"
                  value={f.type}
                  onChange={(type) => patch({ type })}
                  options={[
                    { value: "all", label: "All" },
                    { value: "2", label: "2s" },
                    { value: "3", label: "3s" },
                  ]}
                />
              </ChipRow>
              {f.side === "us" && (
                <ChipRow label="Created by">
                  <Segmented<ShotFilter["assisted"]>
                    label="Assisted"
                    value={f.assisted}
                    onChange={(assisted) => patch({ assisted })}
                    options={[
                      { value: "all", label: "Any" },
                      { value: "assisted", label: "Assisted" },
                      { value: "unassisted", label: "Unassisted" },
                    ]}
                  />
                </ChipRow>
              )}
            </div>

            <ChipRow label="Score at the time" hint="from our side">
              {MARGINS.map((m) => (
                <Chip key={m.value} on={f.margin === m.value} onClick={() => patch({ margin: m.value })} title={m.value === "clutch" ? "4th quarter or overtime, within 5, last 3 minutes" : undefined}>
                  {m.label}
                </Chip>
              ))}
            </ChipRow>

            <ChipRow label="Zone" hint="or tap one on the chart">
              {ZONES.map((z) => (
                <Chip key={z.id} on={!!f.zones?.includes(z.id)} onClick={() => patch({ zones: toggle(f.zones, z.id as ZoneId) })}>
                  {z.label}
                </Chip>
              ))}
            </ChipRow>

            <ChipRow label="On the floor together" hint={f.onFloorAll ? "only shots with all of them in" : "optional"}>
              {players.map((p) => (
                <Chip key={p.id} on={!!f.onFloorAll?.includes(p.id)} onClick={() => patch({ onFloorAll: toggle(f.onFloorAll, p.id) })}>
                  #{p.jersey}
                </Chip>
              ))}
            </ChipRow>
          </div>
        </details>

        <ZoneTable zones={zones} total={filtered.length} selected={f.zones} onZone={(z) => patch({ zones: toggle(f.zones, z) })} />
      </div>
    </div>
  );
}

function Tile({ label, value, sub, term }: { label: string; value: string; sub: string; term?: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-1 py-2">
      <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">{term ? <Term k={term}>{label}</Term> : label}</p>
      <p className="font-display text-xl leading-tight text-foreground tabular-nums">{value}</p>
      <p className="text-[10px] font-semibold text-foreground-mute tabular-nums">{sub}</p>
    </div>
  );
}

function HeatLegend() {
  const stops = [0.15, 0.25, 0.35, 0.45, 0.55];
  return (
    <div className="flex items-center justify-center gap-2 text-[11px] font-bold text-foreground-mute">
      <span>Cold</span>
      <span className="flex overflow-hidden rounded">
        {stops.map((p) => (
          <span key={p} className="block h-2.5 w-6" style={{ background: heatColor(p), opacity: 0.75 }} />
        ))}
      </span>
      <span>Hot</span>
      <span className="font-semibold">· 20% to 55% FG, paler = fewer shots</span>
    </div>
  );
}

function ZoneTable({
  zones,
  total,
  selected,
  onZone,
}: {
  zones: ReturnType<typeof zoneStats>;
  total: number;
  selected: ZoneId[] | null;
  onZone: (z: ZoneId) => void;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <table className="w-full text-sm tabular-nums">
        <caption className="sr-only">Shooting by zone</caption>
        <thead>
          <tr className="border-b border-line text-[10px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">
            <th className="px-4 py-2 text-left">Zone</th>
            <th className="px-2 py-2 text-right">FG</th>
            <th className="px-2 py-2 text-right">FG%</th>
            <th className="px-4 py-2 text-right">Share</th>
          </tr>
        </thead>
        <tbody>
          {ZONES.map((z) => {
            const s = zones.find((x) => x.id === z.id)!;
            return (
              <tr key={z.id} className={`border-b border-line last:border-0 ${selected?.includes(z.id) ? "bg-accent/10" : ""}`}>
                <td className="px-4 py-0">
                  <button type="button" onClick={() => onZone(z.id)} className="min-h-9 w-full text-left font-bold text-foreground">
                    {z.label}
                  </button>
                </td>
                <td className="px-2 text-right text-foreground-dim">
                  {s.made}-{s.att}
                </td>
                <td className="px-2 text-right font-bold text-foreground">{pct(s.pct)}</td>
                <td className="px-4 text-right text-foreground-mute">{total ? pct(s.freq) : "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
