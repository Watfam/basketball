"use client";

import { useMemo, useState, type CSSProperties } from "react";
import type { Shot } from "@/lib/stats/game";
import { DEFAULT_FILTER, filterShots, summarize, zoneStats, type MarginBucket, type ShotFilter } from "@/lib/stats/shots";
import { ZONES, type ZoneId } from "@/lib/stats/zones";
import { periodLabel } from "@/lib/stats/describe";
import { CourtLines, VISIBLE, getZonePaths } from "../shot-chart";
import type { ExplorerGame, ExplorerPlayer } from "../shot-explorer";
import { Term } from "../term";
import { Seg } from "./controls";
import { Jt } from "./jt";
import { tint } from "./format";

type View = "zones" | "dots";
type Per = "all" | "1" | "2" | "3" | "4" | "5" | "h1" | "h2";
type Cre = "any" | "ast" | "unast";

const PER: Record<Per, number[] | null> = { all: null, "1": [1], "2": [2], "3": [3], "4": [4], "5": [5], h1: [1, 2], h2: [3, 4] };
const MARGINS: readonly (readonly [MarginBucket, string])[] = [
  ["any", "Any score"],
  ["ahead", "Leading"],
  ["behind", "Trailing"],
  ["tied", "Tied"],
  ["close", "Within 5"],
  ["clutch", "Clutch"],
];

const toggle = <T,>(list: T[] | null, v: T): T[] | null => {
  const cur = list ?? [];
  const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
  return next.length ? next : null;
};
const last = (name: string) => name.split(" ").slice(-1)[0] ?? name;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");
const heat = (p: number) => tint((p - 0.38) * 100, 16);

/** The shot chart: a zone heat map or every shot, with filters that all combine, and the zone table beside it. */
export function ShotsView({
  shots,
  players,
  games,
  usName,
  oppName,
  hidePeriod,
}: {
  shots: Shot[];
  players: ExplorerPlayer[];
  games: ExplorerGame[];
  usName: string;
  oppName: string;
  /** Leave out the quarter picker when the caller has already narrowed the shots to a window. */
  hidePeriod?: boolean;
}) {
  const [f, setF] = useState<ShotFilter>(DEFAULT_FILTER);
  const [view, setView] = useState<View>("zones");
  const [per, setPer] = useState<Per>("all");
  const [cre, setCre] = useState<Cre>("any");
  const patch = (p: Partial<ShotFilter>) => setF((cur) => ({ ...cur, ...p }));

  const gameById = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const opponents = useMemo(() => [...new Set(games.map((g) => g.opponent))], [games]);
  const hasOT = useMemo(() => shots.some((s) => s.q > 4), [shots]);

  const eff = useMemo<ShotFilter>(() => ({ ...f, periods: PER[per], assisted: cre === "ast" ? "assisted" : cre === "unast" ? "unassisted" : "all", result: cre === "any" ? f.result : "made" }), [f, per, cre]);
  const opponentOf = (g: string) => gameById.get(g)?.opponent ?? "";
  const base = useMemo(() => filterShots(shots, { ...eff, zones: null }, opponentOf), [shots, eff, gameById]); // eslint-disable-line react-hooks/exhaustive-deps
  const sel = useMemo(() => (f.zones ? base.filter((s) => f.zones!.includes(s.zone)) : base), [base, f.zones]);
  const sum = useMemo(() => summarize(sel), [sel]);
  const zones = useMemo(() => zoneStats(base), [base]);

  const us = f.side === "us";
  const roster = players.filter((p) => !us || shots.some((s) => s.side === 0 && s.p === p.id));
  const more = (f.games ? 1 : 0) + (f.opponents ? 1 : 0) + (f.result !== "all" ? 1 : 0) + (f.type !== "all" ? 1 : 0) + (f.margin !== "any" ? 1 : 0) + (f.onFloorAll ? 1 : 0);
  const zoneName = !f.zones ? "All zones" : f.zones.length === 1 ? ZONES.find((z) => z.id === f.zones![0])!.label : `${f.zones.length} zones`;
  const onZone = (z: ZoneId) => patch({ zones: toggle(f.zones, z) });

  const reset = (p: Partial<ShotFilter>, nextPer: Per = "all", nextCre: Cre = "any") => {
    setF({ ...DEFAULT_FILTER, side: f.side, players: f.players, games: f.games, ...p });
    setPer(nextPer);
    setCre(nextCre);
  };

  const label = (s: Shot) => {
    const sh = s.p ? playerById.get(s.p) : undefined;
    const who = s.side === 1 ? "Opponent" : sh ? `#${sh.jersey} ${sh.name}` : "Us";
    const a = s.ast && playerById.get(s.ast) ? `, assist #${playerById.get(s.ast)!.jersey}` : "";
    return `${who}: ${s.three ? "3PT" : "2PT"} ${s.made ? "made" : "missed"}, ${s.dist.toFixed(0)} ft, ${periodLabel(s.q)}${a}`;
  };

  const perOptions: (readonly [Per, string])[] = [
    ["all", "All"],
    ["1", "Q1"],
    ["2", "Q2"],
    ["3", "Q3"],
    ["4", "Q4"],
    ...(hasOT ? ([["5", "OT"]] as const) : []),
    ["h1", "1st half"],
    ["h2", "2nd half"],
  ];

  return (
    <>
      <div className="panel">
        <div className="tools" style={{ paddingBottom: 0 }}>
          <Seg<"us" | "opp">
            label="Whose shots"
            value={f.side}
            onChange={(side) => patch({ side, players: null, onFloorAll: null, assisted: "all" })}
            options={[
              ["us", usName],
              ["opp", oppName],
            ]}
          />
          <Seg<View>
            label="Court view"
            value={view}
            onChange={setView}
            options={[
              ["zones", "Zones"],
              ["dots", "Every shot"],
            ]}
          />
          {!hidePeriod && <Seg<Per> label="Quarter" value={per} onChange={setPer} options={perOptions} />}
          {us && (
            <Seg<Cre>
              label="Assisted"
              value={cre}
              onChange={setCre}
              options={[
                ["any", "All shots"],
                ["ast", "Assisted makes"],
                ["unast", "Unassisted makes"],
              ]}
            />
          )}
        </div>

        {roster.length > 0 && (
          <div className="builder" style={{ paddingTop: 6 }}>
            <p className="lbl" style={{ margin: "6px 0 0" }}>
              {us ? "Shooter" : "On the floor"}
            </p>
            <div className="row">
              <button type="button" className="pick-btn" aria-pressed={!f.players} onClick={() => patch({ players: null })} style={{ paddingLeft: 10 }}>
                {us ? "All shooters" : "Everyone"}
              </button>
              {roster.map((p) => {
                const on = !!f.players?.includes(p.id);
                return (
                  <button key={p.id} type="button" className="pick-btn" aria-pressed={on} onClick={() => patch({ players: toggle(f.players, p.id) })}>
                    <Jt sm pick={on} jersey={p.jersey || "?"} name={p.name} />
                    {last(p.name)}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="shots">
          <div>
            <Court shots={base} view={view} zones={zones} selected={f.zones} onZone={onZone} label={label} />
            {view === "zones" ? (
              <div className="legend">
                <span>Cold</span>
                <span className="ramp" />
                <span>Hot</span>
                <span>Colour is shooting percentage. Stronger colour means more shots.</span>
              </div>
            ) : (
              <div className="legend">
                <span style={{ color: "var(--good-ink)" }}>● made</span>
                <span style={{ color: "var(--bad-ink)" }}>✕ missed</span>
              </div>
            )}
          </div>
          <div>
            <div className="shotsum">
              <div className="ss">
                <b>
                  {sum.made}-{sum.att}
                </b>
                <span>
                  {zoneName}
                  {sum.att ? `, ${pct(sum.made, sum.att)} from the field` : ""}
                </span>
              </div>
              <div className="ss">
                <b>{sum.efg === null ? "–" : `${Math.round(sum.efg * 100)}%`}</b>
                <span>
                  <Term k="efg">Effective FG%</Term>
                </span>
              </div>
              <div className="ss">
                <b>{sum.pps === null ? "–" : sum.pps.toFixed(2)}</b>
                <span>points per shot</span>
              </div>
              <div className="ss">
                <b>
                  {sum.three.made}-{sum.three.att}
                </b>
                <span>from three</span>
              </div>
              <div className="ss">
                <b>{sum.avgDist === null ? "–" : `${sum.avgDist.toFixed(0)} ft`}</b>
                <span>average distance{us && sum.assistedPct !== null ? `, ${Math.round(sum.assistedPct * 100)}% of makes assisted` : ""}</span>
              </div>
              {f.zones ? (
                <button type="button" className="lk" style={{ justifySelf: "start" }} onClick={() => patch({ zones: null })}>
                  Clear zone
                </button>
              ) : (
                <span className="fn" style={{ margin: 0 }}>
                  Tap a zone on the court or in the table to focus on it.
                </span>
              )}
            </div>
            <div style={{ marginTop: 12, overflowX: "auto" }}>
              <table className="zt">
                <thead>
                  <tr>
                    <th>Zone</th>
                    <th>Made</th>
                    <th>Att</th>
                    <th>FG%</th>
                  </tr>
                </thead>
                <tbody>
                  {ZONES.map((z) => {
                    const s = zones.find((x) => x.id === z.id)!;
                    return (
                      <tr
                        key={z.id}
                        data-zone={z.id}
                        className={f.zones?.includes(z.id) ? "on" : ""}
                        tabIndex={0}
                        onClick={() => onZone(z.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onZone(z.id);
                          }
                        }}
                      >
                        <th>{z.label}</th>
                        <td>{s.made}</td>
                        <td>{s.att}</td>
                        <td>{s.att ? <span style={{ ...heat(s.made / s.att), padding: "1px 6px", borderRadius: 2 }}>{Math.round((s.made / s.att) * 100)}%</span> : "–"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <details className="more" open={more > 0 || undefined}>
          <summary>
            More filters{more > 0 ? ` (${more})` : ""}
          </summary>
          <div className="more-b">
            <div className="row">
              <span className="lbl">Quick</span>
              <button type="button" className="pick-btn" onClick={() => reset({})} style={{ paddingLeft: 10 }}>
                All shots
              </button>
              <button type="button" className="pick-btn" onClick={() => reset({ type: "3" })} style={{ paddingLeft: 10 }}>
                Threes
              </button>
              <button type="button" className="pick-btn" onClick={() => reset({ zones: ["rim", "paint"] })} style={{ paddingLeft: 10 }}>
                Rim and paint
              </button>
              <button type="button" className="pick-btn" onClick={() => reset({ margin: "clutch" })} style={{ paddingLeft: 10 }}>
                Clutch
              </button>
              {us && (
                <button type="button" className="pick-btn" onClick={() => reset({}, "all", "unast")} style={{ paddingLeft: 10 }}>
                  Self-created buckets
                </button>
              )}
              <button type="button" className="pick-btn" onClick={() => reset({ result: "missed" })} style={{ paddingLeft: 10 }}>
                Misses
              </button>
            </div>
            <div className="row">
              <span className="lbl">Result</span>
              <Seg<ShotFilter["result"]>
                label="Result"
                value={cre === "any" ? f.result : "made"}
                onChange={(result) => {
                  setCre("any");
                  patch({ result });
                }}
                options={[
                  ["all", "All"],
                  ["made", "Made"],
                  ["missed", "Missed"],
                ]}
              />
              <span className="lbl">Shot type</span>
              <Seg<ShotFilter["type"]>
                label="Shot type"
                value={f.type}
                onChange={(type) => patch({ type })}
                options={[
                  ["all", "All"],
                  ["2", "2s"],
                  ["3", "3s"],
                ]}
              />
            </div>
            <div className="row">
              <span className="lbl">Score at the time</span>
              <Seg<MarginBucket> label="Score at the time" value={f.margin} onChange={(margin) => patch({ margin })} options={MARGINS} />
            </div>
            {games.length > 1 && (
              <div className="row">
                <span className="lbl">Game</span>
                {games.map((g) => (
                  <button key={g.id} type="button" className="pick-btn" aria-pressed={!!f.games?.includes(g.id)} onClick={() => patch({ games: toggle(f.games, g.id) })} style={{ paddingLeft: 10 }}>
                    {g.label}
                  </button>
                ))}
              </div>
            )}
            {opponents.length > 1 && (
              <div className="row">
                <span className="lbl">Opponent</span>
                {opponents.map((o) => (
                  <button key={o} type="button" className="pick-btn" aria-pressed={!!f.opponents?.includes(o)} onClick={() => patch({ opponents: toggle(f.opponents, o) })} style={{ paddingLeft: 10 }}>
                    {o}
                  </button>
                ))}
              </div>
            )}
            <div className="row">
              <span className="lbl">On the floor together</span>
              {players.map((p) => (
                <button key={p.id} type="button" className="pick-btn" aria-pressed={!!f.onFloorAll?.includes(p.id)} onClick={() => patch({ onFloorAll: toggle(f.onFloorAll, p.id) })}>
                  <Jt sm pick={!!f.onFloorAll?.includes(p.id)} jersey={p.jersey || "?"} name={p.name} />
                </button>
              ))}
            </div>
            {more > 0 && (
              <button type="button" className="lk" onClick={() => reset({})}>
                Clear these filters
              </button>
            )}
          </div>
        </details>
      </div>
      <p className="fn">
        {us ? "" : `${oppName} shots are located on the court but not tied to a player, so the picker filters by who was on the floor for us. `}
        Every filter combines with the game and situation choices above. Underlined labels open their definition.
      </p>
    </>
  );
}

const fillOf = (p: number): CSSProperties["fill"] => heat(p).background as string;

function Court({
  shots,
  view,
  zones,
  selected,
  onZone,
  label,
}: {
  shots: Shot[];
  view: View;
  zones: ReturnType<typeof zoneStats>;
  selected: ZoneId[] | null;
  onZone: (z: ZoneId) => void;
  label: (s: Shot) => string;
}) {
  const paths = getZonePaths();
  const on = new Set(selected ?? []);
  return (
    <svg viewBox={`-1 -1 52 ${VISIBLE + 2}`} className="court" role="img" aria-label={`Shot chart, ${shots.length} shots`}>
      {view === "zones" &&
        ZONES.map((z) => {
          const s = zones.find((x) => x.id === z.id)!;
          const has = s.att > 0;
          return (
            <path
              key={z.id}
              d={paths[z.id]}
              style={{ fill: has ? fillOf(s.pct ?? 0) : "var(--line2)", cursor: "pointer", stroke: on.has(z.id) ? "var(--ink)" : "none" }}
              fillOpacity={has ? 0.3 + 0.55 * Math.min(1, s.att / 8) : 0.18}
              strokeWidth={0.5}
              onClick={() => onZone(z.id)}
            >
              <title>{`${z.label}: ${s.made}/${s.att}`}</title>
            </path>
          );
        })}
      <CourtLines />
      {view === "zones" &&
        ZONES.map((z) => {
          const s = zones.find((x) => x.id === z.id)!;
          if (!s.att) return null;
          const at = z.id === "rim" ? { x: 25, y: 8.9 } : z.id === "paint" ? { x: 25, y: 15 } : z.at;
          return (
            <g key={z.id} pointerEvents="none" textAnchor="middle" style={{ fill: "var(--ink)" }}>
              <text x={at.x} y={at.y + 0.6} fontSize={2.5} fontWeight={800}>
                {Math.round((s.pct ?? 0) * 100)}%
              </text>
              <text x={at.x} y={at.y + 2.7} fontSize={1.7} fontWeight={600} style={{ fill: "var(--dim)" }}>
                {s.made}/{s.att}
              </text>
            </g>
          );
        })}
      {view === "dots" &&
        shots.map((s, i) => {
          const dim = selected && !on.has(s.zone) ? 0.18 : 1;
          return s.made ? (
            <circle key={i} cx={s.x} cy={s.y} r={1.05} style={{ fill: "var(--good)", stroke: "var(--surface)" }} strokeWidth={0.2} opacity={0.92 * dim} onClick={() => onZone(s.zone)}>
              <title>{label(s)}</title>
            </circle>
          ) : (
            <path key={i} d={`M${s.x - 0.8},${s.y - 0.8}l1.6,1.6m0,-1.6l-1.6,1.6`} style={{ stroke: "var(--bad)" }} strokeWidth={0.5} strokeLinecap="round" opacity={0.85 * dim} onClick={() => onZone(s.zone)}>
              <title>{label(s)}</title>
            </path>
          );
        })}
      {shots.length === 0 && (
        <text x={25} y={18} textAnchor="middle" fontSize={2.2} fontWeight={700} style={{ fill: "var(--mute)" }}>
          No shots match these filters
        </text>
      )}
    </svg>
  );
}

