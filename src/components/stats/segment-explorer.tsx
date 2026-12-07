"use client";

import { useState } from "react";
import { clock as mmss, fix, pct, possessions, tovRate } from "@/lib/stats/derive";
import type { StatLine } from "@/lib/stats/game";
import type { SegmentDetail } from "@/lib/stats/quarters";
import { Card } from "@/components/ui/card";

const tone = (v: number) => (v > 0.05 ? "text-data-positive" : v < -0.05 ? "text-danger" : "text-foreground-mute");
const sg = (v: number) => (v > 0 ? `+${v}` : `${v}`);
const efg = (l: StatLine) => (l.fga > 0 ? (l.fgm + 0.5 * l.tpm) / l.fga : null);
const WINDOWS = ["6:00 to 4:00 left", "4:00 to 2:00 left", "2:00 to 0:00 left"];
const LABELS = ["First 2:00", "Middle 2:00", "Last 2:00"];

type Row = { label: string; us: string; them: string; edge: number };

function rows(d: SegmentDetail): Row[] {
  const { us, opp } = d;
  const eu = efg(us);
  const eo = efg(opp);
  const ru = tovRate(us);
  const ro = tovRate(opp);
  return [
    { label: "Effective FG%", us: pct(eu), them: pct(eo), edge: eu !== null && eo !== null ? eu - eo : 0 },
    { label: "Shots made", us: `${us.fgm}-${us.fga}`, them: `${opp.fgm}-${opp.fga}`, edge: us.fgm - opp.fgm },
    { label: "Turnovers", us: `${us.tov}`, them: `${opp.tov}`, edge: opp.tov - us.tov },
    { label: "Turnover rate", us: pct(ru), them: pct(ro), edge: ru !== null && ro !== null ? ro - ru : 0 },
    { label: "Offensive rebounds", us: `${us.oreb}`, them: `${opp.oreb}`, edge: us.oreb - opp.oreb },
    { label: "Defensive rebounds", us: `${us.dreb}`, them: `${opp.dreb}`, edge: us.dreb - opp.dreb },
    { label: "Free throws", us: `${us.ftm}-${us.fta}`, them: `${opp.ftm}-${opp.fta}`, edge: us.ftm - opp.ftm },
    { label: "Possessions", us: fix(possessions(us), 0), them: fix(possessions(opp), 0), edge: 0 },
  ];
}

/** One plain sentence on what moved the score, picked from the largest gaps in this stretch. */
function driver(d: SegmentDetail): string {
  const { us, opp } = d;
  const bits: { w: number; t: string }[] = [];
  const tov = opp.tov - us.tov;
  if (tov !== 0) bits.push({ w: Math.abs(tov) * 1.1, t: tov > 0 ? `we forced ${opp.tov} turnovers and gave it away ${us.tov}` : `we turned it over ${us.tov} times to their ${opp.tov}` });
  const eu = efg(us);
  const eo = efg(opp);
  if (eu !== null && eo !== null) {
    const shotsUs = us.fga;
    const gap = (eu - eo) * Math.max(shotsUs, opp.fga) * 2;
    if (Math.abs(gap) >= 1) bits.push({ w: Math.abs(gap), t: gap > 0 ? `we shot ${pct(eu)} to their ${pct(eo)}` : `they shot ${pct(eo)} to our ${pct(eu)}` });
  }
  const or = us.oreb - opp.oreb;
  if (or !== 0) bits.push({ w: Math.abs(or) * 1.2, t: or > 0 ? `we won the offensive glass ${us.oreb}-${opp.oreb}` : `they won the offensive glass ${opp.oreb}-${us.oreb}` });
  const ft = us.ftm - opp.ftm;
  if (Math.abs(ft) >= 2) bits.push({ w: Math.abs(ft) * 0.8, t: ft > 0 ? `we made ${us.ftm} free throws to their ${opp.ftm}` : `they made ${opp.ftm} free throws to our ${us.ftm}` });
  bits.sort((a, b) => b.w - a.w);
  const top = bits.slice(0, 2).map((b) => b.t);
  if (top.length === 0) return "Not much separated the two sides here.";
  const s = top.join(", and ");
  return s.charAt(0).toUpperCase() + s.slice(1) + ".";
}

export function SegmentExplorer({
  details,
  names,
  q,
}: {
  details: SegmentDetail[][];
  names: Record<string, string>;
  q: number;
}) {
  const qi = q - 1;
  const net = (d: SegmentDetail) => d.us.pts - d.opp.pts;
  const worst = details[qi].reduce((b, d, i) => (net(d) < net(details[qi][b]) ? i : b), 0);
  const [sel, setSel] = useState<[number, number]>([qi, worst]);
  const d = details[sel[0]][sel[1]];
  const n = d.games;
  const all = details.flat();
  const avgAll = all.length ? all.reduce((a, x) => a + net(x), 0) / all.length / Math.max(1, n) : 0;
  const dn = net(d);
  const perGame = n ? dn / n : 0;
  const nm = (id: string) => names[id] ?? id;
  const small = n < 3;

  return (
    <div className="space-y-3">
      <Card className="px-4 py-3">
        <div className="grid grid-cols-[3rem_repeat(3,1fr)] items-center gap-1.5 text-center">
          <span />
          {LABELS.map((l) => (
            <span key={l} className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-foreground-mute">{l}</span>
          ))}
          {details.map((row, i) => (
            <div key={i} className="contents">
              <span className={`text-left text-xs font-extrabold ${i === qi ? "text-accent" : "text-foreground-dim"}`}>Q{i + 1}</span>
              {row.map((c, k) => {
                const v = net(c);
                const a = Math.min(1, Math.abs(v) / 10);
                const on = sel[0] === i && sel[1] === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSel([i, k])}
                    aria-pressed={on}
                    aria-label={`Q${i + 1} ${LABELS[k]}, net ${sg(v)}`}
                    className={`min-h-14 rounded-lg py-2.5 transition-transform active:scale-[0.97] ${on ? "ring-2 ring-accent" : i === qi ? "ring-1 ring-line-strong" : ""}`}
                    style={{ background: v === 0 ? "var(--raised)" : `color-mix(in srgb, var(${v > 0 ? "--data-positive" : "--danger"}) ${Math.round(12 + a * 38)}%, var(--surface))` }}
                  >
                    <p className={`font-display text-lg leading-none tabular-nums ${tone(v)}`}>{sg(v)}</p>
                    <p className="mt-0.5 text-[10px] font-bold text-foreground-mute">{c.us.pts}-{c.opp.pts}</p>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-foreground-mute">
          Total points for-against across the {details[0][0].games} {details[0][0].games === 1 ? "game" : "games"} tracked with a clock. Tap a tile to see who was out there and what drove it.
        </p>
      </Card>

      <Card className="space-y-4 p-4" aria-live="polite">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-accent">
            Q{d.q} - {LABELS[d.seg]} - {WINDOWS[d.seg]}
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className={`font-display text-5xl leading-none tabular-nums ${tone(dn)}`}>{sg(dn)}</p>
            <p className="text-sm font-bold text-foreground-dim">
              {d.us.pts}-{d.opp.pts} over {n} {n === 1 ? "game" : "games"}, {sg(Math.round(perGame * 10) / 10)} a game
            </p>
          </div>
          <p className="mt-1 text-[11px] font-semibold text-foreground-mute">
            An average stretch is {sg(Math.round(avgAll * 10) / 10)} a game, so this one is {perGame - avgAll >= 0 ? "above" : "below"} that by {fix(Math.abs(perGame - avgAll))}.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-foreground">{driver(d)}</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[18rem] text-sm tabular-nums">
            <thead>
              <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                <th className="py-1.5 text-left">In this stretch</th>
                <th className="px-2 py-1.5 text-right">Us</th>
                <th className="px-2 py-1.5 text-right">Them</th>
              </tr>
            </thead>
            <tbody>
              {rows(d).map((r) => (
                <tr key={r.label} className="border-t border-line">
                  <th scope="row" className="py-1.5 pr-2 text-left text-xs font-bold text-foreground-dim">{r.label}</th>
                  <td className={`px-2 py-1.5 text-right font-bold ${r.edge > 0 ? "text-data-positive" : r.edge < 0 ? "text-danger" : "text-foreground"}`}>{r.us}</td>
                  <td className="px-2 py-1.5 text-right text-foreground-dim">{r.them}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">Lineups that played it</p>
          {d.lineups.length === 0 ? (
            <p className="mt-1 text-xs text-foreground-mute">No lineup data for this stretch.</p>
          ) : (
            <ul className="mt-1 divide-y divide-line">
              {d.lineups.slice(0, 6).map((l) => (
                <li key={l.key} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold leading-snug text-foreground">{l.players.map(nm).join(", ")}</p>
                    <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-foreground-mute">
                      {mmss(l.sec)} on floor - {l.pf}-{l.pa} - {l.games} {l.games === 1 ? "game" : "games"}
                    </p>
                  </div>
                  <p className={`font-display text-xl tabular-nums ${tone(l.pf - l.pa)}`}>{sg(l.pf - l.pa)}</p>
                </li>
              ))}
            </ul>
          )}
          {d.lineups.length > 6 && <p className="mt-1 text-[11px] text-foreground-mute">Plus {d.lineups.length - 6} groups with less time.</p>}
        </div>

        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">Players, most time first</p>
          <div className="mt-1 overflow-x-auto">
            <table className="w-full min-w-[18rem] text-sm tabular-nums">
              <thead>
                <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                  <th className="py-1 text-left">Player</th>
                  <th className="px-2 py-1 text-right">Time</th>
                  <th className="px-2 py-1 text-right">Team pts while in</th>
                  <th className="px-2 py-1 text-right">+/-</th>
                </tr>
              </thead>
              <tbody>
                {d.players.slice(0, 10).map((p) => (
                  <tr key={p.id} className="border-t border-line">
                    <th scope="row" className="py-1.5 pr-2 text-left text-xs font-bold text-foreground">{nm(p.id)}</th>
                    <td className="px-2 py-1.5 text-right text-foreground-dim">{mmss(p.sec)}</td>
                    <td className="px-2 py-1.5 text-right text-foreground-dim">{p.pf}-{p.pa}</td>
                    <td className={`px-2 py-1.5 text-right font-bold ${tone(p.pf - p.pa)}`}>{sg(p.pf - p.pa)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">Game by game</p>
          <ul className="mt-1 divide-y divide-line">
            {d.perGame.map((g) => (
              <li key={g.key} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                <span className="min-w-0 truncate font-bold text-foreground">vs {g.opponent}</span>
                <span className="flex items-baseline gap-3 tabular-nums">
                  <span className="text-foreground-mute">{g.pf}-{g.pa}</span>
                  <span className={`w-9 text-right font-display text-base ${tone(g.pf - g.pa)}`}>{sg(g.pf - g.pa)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-[11px] leading-relaxed text-foreground-mute">
          {small ? `Only ${n} ${n === 1 ? "game" : "games"} in this tile, so one hot or cold run can swing it. ` : ""}
          +/- is the score while that player was on the floor in this stretch; it also credits or blames everyone else out there, so read it with the lineup row.
        </p>
      </Card>
    </div>
  );
}
