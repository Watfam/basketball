import Link from "next/link";
import { notFound } from "next/navigation";
import { loadTeamStats } from "@/lib/stats/load";
import { derive, fix, pct, signed, teamReboundOnOff } from "@/lib/stats/derive";
import { PageHeader, HeaderLink } from "@/components/ui/page-header";
import { headerLinkClass } from "@/components/ui/header-link-class";
import { Card, Eyebrow } from "@/components/ui/card";
import { ShotExplorer } from "@/components/stats/shot-explorer";
import { ResultPill, Section, StatTile, fmtDate } from "@/components/stats/ui";

export default async function PlayerStatsPage({ params }: { params: Promise<{ teamId: string; playerId: string }> }) {
  const { teamId, playerId } = await params;
  const { season, teamName } = await loadTeamStats(teamId);
  const p = season.players.find((x) => x.id === playerId);
  if (!p) notFound();
  const base = `/teams/${teamId}/stats`;
  const gp = Math.max(1, p.line.gp);
  const d = derive(p.line);
  const onOff = season.onOff[p.id];
  const gameOf = new Map(season.games.map((g) => [g.key, g]));
  const myShots = season.games.flatMap((g) => g.shots).filter((s) => s.side === 0 && s.p === p.id);
  const list = season.players.map((x) => ({ id: x.id, jersey: x.jersey, name: x.name }));
  const gameList = season.games.map((g) => ({ id: g.key, label: `${g.location === "away" ? "@" : "vs"} ${g.opponent} ${fmtDate(g.date)}`, opponent: g.opponent }));

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: `${base}?tab=players`, label: "Stats" }} width="wide">
        {/* Plain anchor: Clips embeds a YouTube player, which needs the full page load to get the right isolation headers (see next.config.ts). */}
        <a href={`/teams/${teamId}/film/clips?player=${p.id}`} className={headerLinkClass()}>Film clips</a>
        <HeaderLink href={`${base}/meeting?player=${p.id}`}>Meeting view</HeaderLink>
      </PageHeader>
      <main data-wide className="mx-auto w-full max-w-md flex-1 space-y-5 px-4 py-5 sm:py-8">
        <div>
          <Eyebrow>{teamName} - #{p.jersey}</Eyebrow>
          <h1 className="font-display text-4xl uppercase leading-none tracking-wide text-foreground">{p.name}</h1>
          <p className="mt-1 text-xs font-bold uppercase tracking-wide text-foreground-mute">
            {p.line.gp} {p.line.gp === 1 ? "game" : "games"}
            {p.line.timedGp > 0 ? ` - ${fix(p.line.sec / 60 / Math.max(1, p.line.gp))} min a game` : ""}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <StatTile label="Points" value={fix(p.line.pts / gp)} />
          <StatTile term="rebpct" label="Rebounds" value={fix(d.reb / gp)} sub={`${pct(d.rebPct, 1)} of boards while on`} />
          <StatTile label="Assists" value={fix(p.line.ast / gp)} />
          <StatTile term="fgpct" label="FG%" value={pct(d.fgPct)} sub={`${p.line.fgm}-${p.line.fga}`} />
          <StatTile term="tppct" label="3P%" value={pct(d.tpPct)} sub={`${p.line.tpm}-${p.line.tpa}`} />
          <StatTile term="ftpct" label="FT%" value={pct(d.ftPct)} sub={`${p.line.ftm}-${p.line.fta}`} />
          <StatTile term="efg" label="eFG%" value={pct(d.efg, 1)} />
          <StatTile term="ts" label="TS%" value={pct(d.ts, 1)} />
          <StatTile label="Steals" value={fix(p.line.stl / gp)} sub={`${p.line.stl} total`} />
          <StatTile label="Blocks" value={fix(p.line.blk / gp)} sub={`${p.line.blk} total`} />
          <StatTile term="tovpct" label="TO%" value={pct(d.tovPct, 1)} sub={`${fix(p.line.tov / gp)} a game`} />
          <StatTile label="AST/TO" value={fix(d.astTov)} sub={`${p.line.ast} ast, ${p.line.tov} to`} />
        </div>

        {p.line.ro + p.line.rd > 0 && (
          <Card className="space-y-2 px-4 py-3 text-sm leading-relaxed text-foreground">
            <Eyebrow>Rebounding while on the floor</Eyebrow>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="font-display text-2xl text-foreground">{pct(d.rebPct, 1)}</div>
                <div className="text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">of all misses</div>
              </div>
              <div>
                <div className="font-display text-2xl text-foreground">{pct(d.orbPctOn, 1)}</div>
                <div className="text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">{p.line.oreb} of {p.line.ro} our misses</div>
              </div>
              <div>
                <div className="font-display text-2xl text-foreground">{pct(d.drbPctOn, 1)}</div>
                <div className="text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">{p.line.dreb} of {p.line.rd} their misses</div>
              </div>
            </div>
            {(() => {
              const r = teamReboundOnOff(season.team, p.line);
              return r.on !== null && r.off !== null ? (
                <p>
                  The team comes up with {pct(r.on, 0)} of the misses with {p.name.split(" ")[0]} in and {pct(r.off, 0)} with him out.
                </p>
              ) : null;
            })()}
          </Card>
        )}

        {onOff && onOff.netOn !== null && (
          <Card className="px-4 py-3 text-sm leading-relaxed text-foreground">
            With {p.name} on the floor the team is {signed(Math.round(onOff.netOn * 10) / 10)} per 24 minutes
            {onOff.netOff !== null ? `, and ${signed(Math.round(onOff.netOff * 10) / 10)} with them off.` : "."}
          </Card>
        )}

        <Section eyebrow="Every game" title="Game log">
          <Card className="overflow-x-auto px-4 py-2">
            <table className="w-full min-w-[30rem] text-sm tabular-nums">
              <thead>
                <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                  <th className="py-1.5 text-left">Game</th>
                  <th className="px-2 py-1.5 text-right">MIN</th>
                  <th className="px-2 py-1.5 text-right">PTS</th>
                  <th className="px-2 py-1.5 text-right">REB</th>
                  <th className="px-2 py-1.5 text-right">AST</th>
                  <th className="px-2 py-1.5 text-right">FG</th>
                  <th className="px-2 py-1.5 text-right">3P</th>
                  <th className="px-2 py-1.5 text-right">TO</th>
                </tr>
              </thead>
              <tbody>
                {p.games.map(({ key, line }) => {
                  const g = gameOf.get(key);
                  if (!g) return null;
                  return (
                    <tr key={key} className="border-t border-line">
                      <th scope="row" className="py-2 text-left">
                        <Link href={`${base}/games/${key}`} className="flex items-center gap-2 hover:text-accent">
                          <ResultPill result={g.result} />
                          <span className="text-xs font-bold text-foreground">
                            {g.location === "away" ? "@" : "vs"} {g.opponent}
                            <span className="block text-[10px] font-semibold uppercase tracking-wide text-foreground-mute">{fmtDate(g.date)}</span>
                          </span>
                        </Link>
                      </th>
                      <td className="px-2 py-2 text-right text-foreground-dim">{line.sec > 0 ? fix(line.sec / 60, 0) : "–"}</td>
                      <td className="px-2 py-2 text-right font-bold text-foreground">{line.pts}</td>
                      <td className="px-2 py-2 text-right text-foreground-dim">{line.oreb + line.dreb}</td>
                      <td className="px-2 py-2 text-right text-foreground-dim">{line.ast}</td>
                      <td className="px-2 py-2 text-right text-foreground-dim">{line.fgm}-{line.fga}</td>
                      <td className="px-2 py-2 text-right text-foreground-dim">{line.tpm}-{line.tpa}</td>
                      <td className="px-2 py-2 text-right text-foreground-dim">{line.tov}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </Section>

        <Section eyebrow={`${myShots.length} shots`} title="Shot chart">
          <ShotExplorer shots={season.games.flatMap((g) => g.shots)} players={list} games={gameList} lock={{ players: true }} initial={{ players: [p.id] }} showSide={false} />
        </Section>
      </main>
    </div>
  );
}
