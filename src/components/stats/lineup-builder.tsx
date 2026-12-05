"use client";

import { useMemo, useState } from "react";
import {
  FOCUSES,
  METRICS,
  bestFit,
  focusOf,
  focusScores,
  groupHistory,
  metricValue,
  playerStat,
  project,
  typical,
  MIN_SEC,
  type BuilderData,
  type BuilderPlayer,
  type Focus,
  type LiteLineup,
  type Metric,
  type MetricKey,
  type Projection,
} from "@/lib/stats/builder";
import { fix, signed } from "@/lib/stats/derive";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Segmented } from "./chips";
import { Section } from "./ui";
import { Term } from "./term";

const SIZE = 5;

const last = (name: string) => name.split(" ").slice(-1)[0] ?? name;
const tag = (p: BuilderPlayer) => `#${p.jersey} ${last(p.name)}`;
const mins = (sec: number) => Math.round(sec / 60);

/** The three or four numbers worth seeing next to a name for each focus. */
const CHIP_STATS: Record<Focus, MetricKey[]> = {
  balanced: ["pts", "reb", "stl", "tov"],
  offense: ["pts", "efg", "ast", "tov"],
  defense: ["dreb", "stl", "blk", "tov"],
  rebounding: ["oreb", "dreb", "reb", "tov"],
};
const SHORT: Record<MetricKey, string> = {
  pts: "PTS", fg: "FG%", tp: "3P%", ft: "FT%", efg: "eFG", oreb: "OREB", dreb: "DREB", reb: "REB", ast: "AST", stl: "STL", blk: "BLK", tov: "TO", pa: "PA", net: "+/-",
};

const isPct = (key: MetricKey) => METRICS.find((m) => m.key === key)?.kind === "pct";
const show = (v: number | null, key: MetricKey) => (v === null ? "–" : isPct(key) ? `${Math.round(v * 100)}%` : fix(v));

function verdict(m: Metric, mine: number | null, ref: number | null): { text: string; tone: "good" | "bad" | "flat" } {
  if (mine === null || ref === null) return { text: "–", tone: "flat" };
  const d = m.kind === "pct" ? (mine - ref) * 100 : mine - ref;
  const flat = m.kind === "pct" ? Math.abs(d) < 0.5 : Math.abs(d) < 0.05;
  if (flat) return { text: "even", tone: "flat" };
  const good = m.better === "high" ? d > 0 : d < 0;
  const body = m.kind === "pct" ? `${d > 0 ? "+" : "-"}${Math.abs(Math.round(d))} pts` : `${d > 0 ? "+" : "-"}${Math.abs(d).toFixed(1)}`;
  return { text: body, tone: good ? "good" : "bad" };
}

const toneText = { good: "text-data-positive", bad: "text-danger", flat: "text-foreground-mute" } as const;
const toneFill = { good: "bg-data-positive", bad: "bg-danger", flat: "bg-foreground-mute" } as const;

function Slot({ p, onRemove, n }: { p: BuilderPlayer | null; onRemove: (id: string) => void; n: number }) {
  if (!p) {
    return (
      <div className="flex min-h-[4.25rem] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-line-strong text-foreground-mute" aria-label={`Open spot ${n}`}>
        <span className="font-display text-xl leading-none">{n}</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onRemove(p.id)}
      aria-label={`Take ${p.name} out`}
      className="group flex min-h-[4.25rem] min-w-0 flex-1 flex-col items-center justify-center rounded-xl border border-foreground bg-foreground px-1 text-background transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <span className="font-display text-2xl leading-none tabular-nums">{p.jersey || "?"}</span>
      <span className="mt-1 w-full truncate text-center text-[10px] font-bold uppercase tracking-wide opacity-80">{last(p.name)}</span>
    </button>
  );
}

function PickerRow({ p, on, full, focus, sec, onPick }: { p: BuilderPlayer; on: boolean; full: boolean; focus: Focus; sec: number; onPick: (id: string) => void }) {
  const thin = p.sec < MIN_SEC;
  const disabled = !on && full;
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(p.id)}
        disabled={disabled}
        aria-pressed={on}
        className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40 ${on ? "bg-raised" : "hover:bg-raised/60"}`}
      >
        <span
          aria-hidden
          className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-extrabold ${on ? "border-accent bg-accent text-on-accent" : "border-line-strong text-transparent"}`}
        >
          ✓
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-extrabold text-foreground">
            <span className="tabular-nums text-foreground-mute">#{p.jersey}</span> {p.name}
          </span>
          <span className="block text-[11px] font-semibold text-foreground-mute">
            {mins(p.sec)} min over {p.games} {p.games === 1 ? "game" : "games"}
            {thin ? " · small sample" : ""}
          </span>
        </span>
        <span className="flex shrink-0 gap-2 text-right tabular-nums">
          {CHIP_STATS[focus].map((k) => (
            <span key={k} className="w-8">
              <span className="block text-[13px] font-extrabold leading-none text-foreground">{show(playerStat(p, k, sec), k)}</span>
              <span className="mt-1 block text-[9px] font-extrabold uppercase tracking-[0.1em] text-foreground-mute">{SHORT[k]}</span>
            </span>
          ))}
        </span>
      </button>
    </li>
  );
}

function StatTable({ mine, team, focusKeys }: { mine: Projection; team: Projection; focusKeys: Set<MetricKey> }) {
  const groups = ["Scoring", "Rebounding", "Playmaking and defense"] as const;
  return (
    <Card className="overflow-hidden">
      {groups.map((g, gi) => (
        <div key={g} className={gi > 0 ? "border-t border-line-strong" : ""}>
          <p className="bg-raised px-4 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">{g}</p>
          <ul className="divide-y divide-line">
            {METRICS.filter((m) => m.group === g).map((m) => {
              const a = metricValue(mine, m.key);
              const b = metricValue(team, m.key);
              const v = verdict(m, a, b);
              const max = Math.max(a ?? 0, b ?? 0) * 1.2;
              const bar = m.key !== "net" && a !== null && max > 0 ? Math.min(100, (a / max) * 100) : null;
              const tick = m.key !== "net" && b !== null && max > 0 ? Math.min(100, (b / max) * 100) : null;
              const on = focusKeys.has(m.key);
              return (
                <li key={m.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className={`flex items-center gap-1.5 text-xs ${on ? "font-extrabold text-foreground" : "font-bold text-foreground-dim"}`}>
                      {m.term ? <Term k={m.term}>{m.label}</Term> : m.label}
                      {on && <span aria-label="Counts toward your focus" className="size-1.5 rounded-full bg-accent" />}
                    </p>
                    {bar !== null && (
                      <div className="relative mt-1.5 h-1.5 rounded-full bg-raised" aria-hidden>
                        <div className={`h-full rounded-full ${toneFill[v.tone]} opacity-80`} style={{ width: `${bar}%` }} />
                        {tick !== null && <div className="absolute -top-0.5 h-2.5 w-0.5 rounded-full bg-foreground" style={{ left: `calc(${tick}% - 1px)` }} />}
                      </div>
                    )}
                  </div>
                  <div className="flex items-baseline gap-3 text-right tabular-nums">
                    <span className="font-display text-xl leading-none text-foreground">{m.key === "net" ? (a === null ? "–" : signed(Math.round(a * 10) / 10)) : show(a, m.key)}</span>
                    <span className="w-14 text-[11px] font-extrabold">
                      <span className={toneText[v.tone]}>{v.text}</span>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </Card>
  );
}

function History({ picked, lineups, byId, where }: { picked: string[]; lineups: LiteLineup[]; byId: Map<string, BuilderPlayer>; where: string }) {
  const { exact, close } = useMemo(() => groupHistory(lineups, picked), [lineups, picked]);
  const name = (id: string) => (byId.get(id) ? tag(byId.get(id)!) : id);
  const diff = (l: LiteLineup) => l.players.filter((p) => !picked.includes(p)).map(name).join(", ");
  const missing = (l: LiteLineup) => picked.filter((p) => !l.players.includes(p)).map(name).join(", ");
  const net = (v: number | null) => (v === null ? "–" : signed(Math.round(v)));
  const tone = (v: number | null) => (v === null || Math.abs(v) < 0.5 ? "text-foreground-mute" : v > 0 ? "text-data-positive" : "text-danger");
  return (
    <Card className="p-4">
      {exact ? (
        <>
          <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-accent">They have played together</p>
          <div className="mt-2 flex items-end justify-between gap-3">
            <div>
              <p className={`font-display text-4xl leading-none tabular-nums ${tone(exact.net)}`}>{net(exact.net)}</p>
              <p className="mt-1 text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">net per 100 possessions</p>
            </div>
            <dl className="grid grid-cols-3 gap-x-4 text-right tabular-nums">
              {[
                ["Poss", String(Math.round(exact.possUs))],
                ["Score", `${exact.pf}-${exact.pa}`],
                ["Min", exact.sec > 0 ? (exact.sec / 60).toFixed(1) : "–"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">{k}</dt>
                  <dd className="text-sm font-extrabold text-foreground">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-foreground-dim">
            Offense {fix(exact.ortg, 0)} and defense {fix(exact.drtg, 0)} per 100 possessions across {exact.games} {exact.games === 1 ? "game" : "games"}.
            {exact.possUs < 10 && " That is under 10 possessions, so it is mostly noise."}
          </p>
        </>
      ) : (
        <>
          <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-foreground-mute">Not yet tried</p>
          <p className="mt-1 text-sm leading-relaxed text-foreground">These five have not been on the floor together in {where}, so the numbers above are an estimate from each player on their own.</p>
        </>
      )}
      {close.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">Closest groups that have played</p>
          <ul className="mt-1 divide-y divide-line">
            {close.map((l) => (
              <li key={l.key} className="flex items-center justify-between gap-3 py-2">
                <p className="min-w-0 text-xs font-semibold leading-snug text-foreground-dim">
                  <span className="font-extrabold text-foreground">{diff(l)}</span> in for {missing(l)}
                  <span className="block text-[11px] text-foreground-mute">{Math.round(l.possUs)} possessions · {l.pf}-{l.pa}</span>
                </p>
                <p className={`font-display text-xl tabular-nums ${tone(l.net)}`}>{net(l.net)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

export function LineupBuilder({
  data,
  lineups,
  initial,
  initialFocus,
  where,
}: {
  data: BuilderData;
  lineups: LiteLineup[];
  initial: string[];
  initialFocus: Focus;
  where: string;
}) {
  const byId = useMemo(() => new Map(data.players.map((p) => [p.id, p])), [data.players]);
  const [picked, setPicked] = useState<string[]>(() => initial.filter((id) => byId.has(id)).slice(0, SIZE));
  const [focus, setFocus] = useState<Focus>(initialFocus);
  const [win, setWin] = useState<"game" | "half" | "quarter">("game");

  const sec = win === "game" ? data.gameSec : win === "half" ? data.gameSec / 2 : data.gameSec / 4;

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

  const scores = useMemo(() => focusScores(data.players, focus, data.team), [data.players, focus, data.team]);
  const ordered = useMemo(
    () => [...data.players].sort((a, b) => (scores.has(b.id) ? 1 : 0) - (scores.has(a.id) ? 1 : 0) || (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) || b.sec - a.sec),
    [data.players, scores],
  );
  const enough = scores.size >= SIZE;
  const group = picked.map((id) => byId.get(id)).filter((p): p is BuilderPlayer => !!p);
  const full = group.length === SIZE;
  const spec = focusOf(focus);
  const focusKeys = useMemo(() => new Set(Object.keys(spec.weights) as MetricKey[]), [spec]);

  const mine = useMemo(() => project(group, sec), [group, sec]);
  const ref = useMemo(() => typical(data.team, sec), [data.team, sec]);
  const net = mine.pf - mine.pa;
  const refNet = ref.pf - ref.pa;

  if (data.players.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-4 py-5 text-sm text-foreground-dim">
        The builder needs games tracked with a clock, so it knows how long each player was on the floor. None of {where} have one.
      </p>
    );
  }

  const picker = (
    <div className="space-y-5">
      <Card className="space-y-3 p-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">Your five</p>
          <p className="text-[11px] font-bold text-foreground-mute">{full ? "Full lineup" : `${group.length} of ${SIZE}, pick ${SIZE - group.length} more`}</p>
        </div>
        <div className="flex gap-1.5">
          {Array.from({ length: SIZE }, (_, i) => (
            <Slot key={i} p={group[i] ?? null} n={i + 1} onRemove={(id) => choose(picked.filter((x) => x !== id))} />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" disabled={full || !enough} onClick={() => choose([...picked, ...bestFit(data.players, focus, picked, data.team, SIZE)])}>
            Fill best {spec.label.toLowerCase()} fit
          </Button>
          <Button size="sm" variant="ghost" disabled={picked.length === 0} onClick={() => choose([])}>
            Clear
          </Button>
        </div>
      </Card>

      <div className="space-y-2">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">What are you building?</p>
        <div className="-mx-4 overflow-x-auto px-4">
          <Segmented value={focus} onChange={pickFocus} label="Lineup focus" options={FOCUSES.map((f) => ({ value: f.id, label: f.label }))} />
        </div>
        <p className="text-xs text-foreground-dim">{spec.blurb} Players are sorted by how well they fit, using their numbers per {mins(data.gameSec)} minutes.</p>
      </div>

      <Card className="divide-y divide-line overflow-hidden">
        <ul className="divide-y divide-line">
          {ordered.map((p) => (
            <PickerRow key={p.id} p={p} on={picked.includes(p.id)} full={full} focus={focus} sec={data.gameSec} onPick={toggle} />
          ))}
        </ul>
      </Card>
      <p className="text-[11px] text-foreground-mute">
        Players under {mins(MIN_SEC)} minutes are never picked for you, since a few minutes of play says very little. Each stat is per {mins(data.gameSec)} minutes on the floor. Based on {data.games} timed {data.games === 1 ? "game" : "games"} in {where}.
      </p>
    </div>
  );

  const results = !full ? (
    <Card className="flex min-h-48 flex-col items-center justify-center gap-2 border-dashed p-6 text-center">
      <p className="font-display text-2xl uppercase leading-none tracking-wide text-foreground">{group.length === 0 ? "Build a lineup" : `${SIZE - group.length} more to go`}</p>
      <p className="max-w-xs text-sm leading-relaxed text-foreground-dim">
        Pick five players and see what they would add up to over a game: points, rebounds, steals, turnovers, shooting and plus / minus, next to the team average.
      </p>
    </Card>
  ) : (
    <div className="space-y-5">
      <Section
        eyebrow="If these five share the floor for"
        title="Projection"
        aside={
          <Segmented
            value={win}
            onChange={setWin}
            label="How long they play"
            options={[
              { value: "game", label: `Game ${mins(data.gameSec)}m` },
              { value: "half", label: `Half ${mins(data.gameSec / 2)}m` },
              { value: "quarter", label: `Qtr ${mins(data.gameSec / 4)}m` },
            ]}
          />
        }
      >
        <Card className="flex items-end justify-between gap-4 p-4">
          <div>
            <p className={`font-display text-5xl leading-none tabular-nums ${Math.abs(net) < 0.05 ? "text-foreground-mute" : net > 0 ? "text-data-positive" : "text-danger"}`}>
              {signed(Math.round(net * 10) / 10)}
            </p>
            <p className="mt-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
              <Term k="pm">Projected plus / minus</Term>
            </p>
          </div>
          <div className="text-right text-xs leading-relaxed text-foreground-dim">
            <p>
              Team scores <strong className="tabular-nums text-foreground">{fix(mine.pf)}</strong>, allows <strong className="tabular-nums text-foreground">{fix(mine.pa)}</strong>
            </p>
            <p>
              Team average over the same time <strong className="tabular-nums text-foreground">{signed(Math.round(refNet * 10) / 10)}</strong>
            </p>
          </div>
        </Card>
        {mine.tov > ref.tov * 1.05 && mine.tov - ref.tov >= 0.5 && (
          <p className="rounded-xl border border-danger px-3 py-2 text-xs font-bold leading-relaxed text-danger">
            Ball security warning: about {fix(mine.tov)} turnovers over {mins(sec)} minutes, {fix(mine.tov - ref.tov)} more than the team average. Each one is a possession given away, so check who is driving it in the table below.
          </p>
        )}
        <StatTable mine={mine} team={ref} focusKeys={focusKeys} />
        <p className="px-1 text-[11px] leading-relaxed text-foreground-mute">
          The bar is the group. The tick is the team average for the same minutes. Green is better than average, red is worse; for turnovers and points allowed, lower is better. Dots mark the stats that count toward {spec.label.toLowerCase()}.
        </p>
      </Section>

      <Section eyebrow="Real results" title="Have they played together?">
        <History picked={picked} lineups={lineups} byId={byId} where={where} />
      </Section>

      <Section eyebrow={`Over ${mins(sec)} minutes`} title="Who brings what">
        <Card className="overflow-x-auto px-4 py-2">
          <table className="w-full min-w-[22rem] text-sm tabular-nums">
            <thead>
              <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                <th className="py-1.5 text-left">Player</th>
                {(["pts", "reb", "ast", "stl", "tov"] as MetricKey[]).map((k) => (
                  <th key={k} className="px-2 py-1.5 text-right">{SHORT[k]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(() => {
                const keys = ["pts", "reb", "ast", "stl", "tov"] as MetricKey[];
                const rows = group.map((p) => ({ p, v: keys.map((k) => playerStat(p, k, sec) ?? 0) }));
                const top = keys.map((k, i) => {
                  const col = rows.map((r) => r.v[i]);
                  return k === "tov" ? Math.min(...col) : Math.max(...col);
                });
                return rows.map(({ p, v }) => (
                  <tr key={p.id} className="border-t border-line">
                    <th scope="row" className="py-2 text-left text-xs font-bold text-foreground">{tag(p)}</th>
                    {v.map((x, i) => (
                      <td key={keys[i]} className={`px-2 py-2 text-right ${x === top[i] ? "font-extrabold text-foreground" : "text-foreground-dim"}`}>{fix(x)}</td>
                    ))}
                  </tr>
                ));
              })()}
            </tbody>
          </table>
        </Card>
      </Section>

      <Card className="p-4">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-accent">How this is figured</p>
        <p className="mt-1 text-sm leading-relaxed text-foreground">
          Each player&apos;s production per minute on the floor, added up for the five. Points allowed come from the score while each player was on, averaged, and plus / minus is points scored minus points allowed. It assumes everyone keeps doing what they do now, with the teammates they usually play beside. Five scorers still only share one ball, so treat it as a starting point, and trust the real results above more when they have 10 or more possessions.
        </p>
      </Card>
    </div>
  );

  return (
    <div className="space-y-5 lg:grid lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0">
      {picker}
      {results}
    </div>
  );
}
