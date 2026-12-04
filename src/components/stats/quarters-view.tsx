import Link from "next/link";
import type { SeasonAnalysis } from "@/lib/stats/season";
import { fix, pct, signed } from "@/lib/stats/derive";
import { lineupRatings, quarterDiagnosis, quarterLines, quarterSegments, rotationByQuarter } from "@/lib/stats/quarters";
import { Card } from "@/components/ui/card";
import { Section, StatTile } from "./ui";
import { lineupNames } from "./lineups-view";
import { GuideButton, Term } from "./term";

const tone = (v: number) => (v > 0.05 ? "text-data-positive" : v < -0.05 ? "text-danger" : "text-foreground-mute");
const sgn = (v: number) => signed(Math.round(v * 10) / 10);

/** The quarter that costs us the most, used when none is picked. */
export function worstQuarter(season: SeasonAnalysis): number {
  const nets = season.quarterAvg.us.map((u, i) => u - season.quarterAvg.opp[i]);
  return nets.indexOf(Math.min(...nets)) + 1;
}

export function QuartersView({ season, q, base }: { season: SeasonAnalysis; q: number; base: string }) {
  const games = season.games;
  const d = quarterDiagnosis(games, q);
  const lines = quarterLines(games);
  const seg = quarterSegments(games);
  const rot = rotationByQuarter(games);
  const names = new Map(season.players.map((p) => [p.id, p]));
  const qi = q - 1;
  if (!d) return null;

  const hurting = d.causes.filter((c) => c.pts <= -0.5);
  const maxAbs = Math.max(1, ...d.causes.map((c) => Math.abs(c.pts)));
  const weak = d.gap < -1;

  const cols = [0, 1, 2, 3];
  const per = (v: number, i: number) => (lines.n[i] ? v / lines.n[i] : 0);
  const poss = (l: (typeof lines.us)[number]) => l.fga - l.oreb + l.tov + 0.44 * l.fta;
  const efg = (l: (typeof lines.us)[number]) => (l.fga ? (l.fgm + 0.5 * l.tpm) / l.fga : 0);
  const metric = (label: string, term: string | null, vals: (i: number) => number, fmt: (v: number) => string, goodHigh: boolean | null) => (
    <tr key={label} className="border-t border-line">
      <th scope="row" className="py-2 pr-2 text-left text-xs font-bold text-foreground-dim">{term ? <Term k={term}>{label}</Term> : label}</th>
      {cols.map((i) => {
        const v = vals(i);
        const others = cols.filter((c) => c !== i).map(vals);
        const avg = others.reduce((a, b) => a + b, 0) / others.length;
        const worse = goodHigh === null ? false : goodHigh ? v < avg - 1e-9 : v > avg + 1e-9;
        return (
          <td key={i} className={`px-2 py-2 text-right tabular-nums ${i === qi ? "bg-raised font-extrabold" : ""} ${i === qi && goodHigh !== null ? (worse ? "text-danger" : "text-data-positive") : "text-foreground-dim"}`}>
            {fmt(v)}
          </td>
        );
      })}
    </tr>
  );

  const qLineups = lineupRatings(games)
    .filter((l) => l.byQuarter[qi] > 0)
    .sort((a, b) => b.byQuarter[qi] - a.byQuarter[qi])
    .slice(0, 6);

  const starters = rot.tiers[qi][0];
  const mid = rot.tiers[qi][1];
  const otherStarters = cols.filter((i) => i !== qi).map((i) => rot.tiers[i][0].share);
  const otherAvg = otherStarters.reduce((a, b) => a + b, 0) / otherStarters.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Quarter">
        {cols.map((i) => (
          <Link
            key={i}
            href={`${base}?tab=quarters&q=${i + 1}`}
            aria-current={i === qi ? "page" : undefined}
            className={`flex min-h-10 min-w-14 items-center justify-center rounded-full px-4 text-xs font-extrabold uppercase tracking-[0.08em] ${
              i === qi ? "bg-accent text-on-accent" : "border border-line bg-surface text-foreground-dim hover:border-line-strong"
            }`}
          >
            Q{i + 1}
          </Link>
        ))}
      </div>

      <Card className="p-4">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-accent">Q{q} against the other three</p>
        <div className="mt-1 flex items-baseline gap-3">
          <p className={`font-display text-5xl leading-none tabular-nums ${tone(d.net)}`}>{sgn(d.net)}</p>
          <p className="text-sm font-bold text-foreground-dim">per game, vs {sgn(d.otherNet)} per quarter in the rest</p>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-foreground">
          {weak ? (
            <>
              Q{q} costs us <strong>{fix(Math.abs(d.gap))} points</strong> a game compared with our other quarters.
              {hurting.length > 0 && (
                <>
                  {" "}Biggest reasons: {hurting.slice(0, 3).map((c) => `${c.label.toLowerCase()} (${sgn(c.pts)})`).join(", ")}.
                </>
              )}
            </>
          ) : d.gap > 1 ? (
            <>Q{q} is one of our better quarters, {fix(d.gap)} points a game ahead of the rest.</>
          ) : (
            <>Q{q} looks about like our other quarters.</>
          )}
        </p>
        <p className="mt-2 text-[11px] leading-relaxed text-foreground-mute">
          Based on {d.games} {d.games === 1 ? "game" : "games"}, so one quarter. Shooting swings this big are partly luck over so few games; turnovers, rebounds, pace and who is on the floor are the parts you can coach.
        </p>
      </Card>

      <Section eyebrow={`Why Q${q} differs`} title="Where the points went" aside={<GuideButton label="What these mean" keys={["wherepoints", "efg", "tov", "oreb", "ftr", "pace", "poss"]} />}>
        <Card className="divide-y divide-line">
          {d.causes.map((c) => {
            const w = (Math.abs(c.pts) / maxAbs) * 50;
            return (
              <div key={c.key} className="px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-extrabold text-foreground">{c.label}</p>
                  <p className={`font-display text-xl tabular-nums ${tone(c.pts)}`}>{sgn(c.pts)}</p>
                </div>
                <div className="relative mt-1.5 h-2 rounded-full bg-raised" aria-hidden>
                  <div className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
                  <div
                    className={`absolute inset-y-0 rounded-full ${c.pts < 0 ? "bg-danger" : "bg-[var(--data-positive)]"}`}
                    style={c.pts < 0 ? { right: "50%", width: `${w}%` } : { left: "50%", width: `${w}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] leading-snug text-foreground-mute">{c.detail}</p>
              </div>
            );
          })}
        </Card>
        <p className="text-[11px] leading-relaxed text-foreground-mute">
          Points per game this quarter is better or worse than our other three, split by cause. The rows add up to the real gap of {sgn(d.gap)}. Red is hurting us, green is helping.
        </p>
      </Section>

      <Section eyebrow="All four quarters" title="Quarter by quarter">
        <Card className="overflow-x-auto px-4 py-2">
          <table className="w-full min-w-[22rem] text-sm">
            <thead>
              <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                <th className="py-1.5 text-left">Per game</th>
                {cols.map((i) => (
                  <th key={i} className={`px-2 py-1.5 text-right ${i === qi ? "text-accent" : ""}`}>Q{i + 1}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {metric("Points for", "pts", (i) => per(lines.us[i].pts, i), (v) => fix(v), true)}
              {metric("Points against", null, (i) => per(lines.opp[i].pts, i), (v) => fix(v), false)}
              {metric("Our effective FG%", "efg", (i) => efg(lines.us[i]), (v) => pct(v), true)}
              {metric("Their effective FG%", "efg", (i) => efg(lines.opp[i]), (v) => pct(v), false)}
              {metric("Our turnovers", "tov", (i) => per(lines.us[i].tov, i), (v) => fix(v), false)}
              {metric("Their turnovers", "tov", (i) => per(lines.opp[i].tov, i), (v) => fix(v), true)}
              {metric("Our offensive reb", "oreb", (i) => per(lines.us[i].oreb, i), (v) => fix(v), true)}
              {metric("Their offensive reb", "oreb", (i) => per(lines.opp[i].oreb, i), (v) => fix(v), false)}
              {metric("Our free throws made", null, (i) => per(lines.us[i].ftm, i), (v) => fix(v), true)}
              {metric("Possessions", "poss", (i) => per(poss(lines.us[i]), i), (v) => fix(v), null)}
            </tbody>
          </table>
        </Card>
        <p className="text-[11px] text-foreground-mute">The shaded column is Q{q}. Its number is red when it is worse than the average of the other three.</p>
      </Section>

      {seg.games > 0 && (
        <Section eyebrow="When in the quarter" title="Net points by two-minute stretch">
          <Card className="px-4 py-3">
            <div className="grid grid-cols-[3rem_repeat(3,1fr)] items-center gap-1.5 text-center">
              <span />
              {["First 2:00", "Middle 2:00", "Last 2:00"].map((l) => (
                <span key={l} className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-foreground-mute">{l}</span>
              ))}
              {cols.map((i) => (
                <div key={i} className="contents">
                  <span className={`text-left text-xs font-extrabold ${i === qi ? "text-accent" : "text-foreground-dim"}`}>Q{i + 1}</span>
                  {seg.cells[i].map((c, k) => {
                    const a = Math.min(1, Math.abs(c.net) / 10);
                    return (
                      <div
                        key={k}
                        className={`rounded-lg py-2.5 ${i === qi ? "ring-1 ring-line-strong" : ""}`}
                        style={{ background: c.net === 0 ? "var(--raised)" : `color-mix(in srgb, var(${c.net > 0 ? "--data-positive" : "--danger"}) ${Math.round(12 + a * 38)}%, var(--surface))` }}
                      >
                        <p className={`font-display text-lg leading-none tabular-nums ${tone(c.net)}`}>{c.net > 0 ? `+${c.net}` : c.net}</p>
                        <p className="mt-0.5 text-[10px] font-bold text-foreground-mute">{c.pf}-{c.pa}</p>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-foreground-mute">
              Total points for-against across the {seg.games} {seg.games === 1 ? "game" : "games"} tracked with a clock. Shows whether a quarter goes wrong at the start, the middle or the end.
            </p>
          </Card>
        </Section>
      )}

      <Section eyebrow="Who is on the floor" title="Rotation" aside={<GuideButton label="What these mean" keys={["starters", "plays", "netper100"]} />}>
        <div className="grid grid-cols-2 gap-2">
          <StatTile label={`Q${q} starters on floor`} value={rot.avgStarters[qi].toFixed(1)} sub="average of the opening five" />
          <StatTile label="Starters 4-5 out there" value={pct(starters.share)} sub={`${pct(otherAvg)} in the other quarters`} />
        </div>
        <Card className="overflow-x-auto px-4 py-2">
          <table className="w-full min-w-[22rem] text-sm tabular-nums">
            <thead>
              <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                <th className="py-1.5 text-left">Starters on floor</th>
                {cols.map((i) => (
                  <th key={i} className={`px-2 py-1.5 text-right ${i === qi ? "text-accent" : ""}`}>Q{i + 1}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[0, 1, 2].map((t) => (
                <tr key={t} className="border-t border-line">
                  <th scope="row" className="py-2 pr-2 text-left text-xs font-bold text-foreground-dim">
                    {rot.tiers[0][t].tier} of 5
                    <span className="block text-[10px] font-semibold text-foreground-mute">share of plays, net per 100</span>
                  </th>
                  {cols.map((i) => {
                    const c = rot.tiers[i][t];
                    return (
                      <td key={i} className={`px-2 py-2 text-right ${i === qi ? "bg-raised" : ""}`}>
                        <span className="font-bold text-foreground">{pct(c.share)}</span>
                        <span className={`block text-[11px] font-bold ${c.net === null || c.poss < 8 ? "text-foreground-mute" : tone(c.net)}`}>
                          {c.net === null ? "–" : sgn(Math.round(c.net))}
                          {c.poss < 8 && c.net !== null ? "*" : ""}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <p className="text-[11px] leading-relaxed text-foreground-mute">
          Starters are each game&apos;s opening five. * means fewer than 8 possessions, so treat it as a hint. Net per 100 possessions is points for minus points against, scaled up.
          {starters.share < otherAvg - 0.1 && mid.share > 0.4 ? ` In Q${q} the starters are out there far less than in the other quarters, and most of the quarter is played by mixed groups.` : ""}
        </p>
      </Section>

      {qLineups.length > 0 && (
        <Section eyebrow={`Q${q} only`} title="Groups that play this quarter">
          <Card className="divide-y divide-line">
            {qLineups.map((l) => {
              const n = l.netByQuarter[qi];
              return (
                <div key={l.key} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold leading-snug text-foreground">{lineupNames(l.players, names)}</p>
                    <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-foreground-mute">
                      {l.byQuarter[qi]} plays in Q{q} - {l.games} {l.games === 1 ? "game" : "games"}
                    </p>
                  </div>
                  <p className={`font-display text-xl tabular-nums ${tone(n)}`}>{n > 0 ? `+${n}` : n}</p>
                </div>
              );
            })}
          </Card>
          <p className="text-[11px] text-foreground-mute">Net points in Q{q} only. Plays counts shots and turnovers by that group. The <Link href={`${base}?tab=lineups`} className="underline">Lineups tab</Link> rates every group over all quarters.</p>
        </Section>
      )}
    </div>
  );
}
