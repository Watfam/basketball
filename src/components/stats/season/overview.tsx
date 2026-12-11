import Link from "next/link";
import type { SeasonAnalysis } from "@/lib/stats/season";
import { seasonInsights } from "@/lib/stats/insights";
import { KILL_SHOT, killShots, teamProfile } from "@/lib/stats/team-stats";
import { closingSeason } from "@/lib/stats/closing";
import { turnoverLedger } from "@/lib/stats/extras";
import { Term } from "../term";
import { GameRowBody, summarize } from "./game-row";
import { PlayerCard } from "./player-card";
import { ClosingTime, TurnoverLedger } from "./extras";
import { Section, tabHref } from "./section";
import { c1, dlabel, sg1, tone } from "./format";

const STORY_LINK: Record<string, string> = {
  Quarters: "periods",
  "Why Q2": "periods",
  "Shot quality": "shots",
  "Leading scorer": "players",
  "Kill shots": "games",
  Comeback: "games",
  "Close games": "games",
  Rebounding: "periods",
  Turnovers: "periods",
  "Free throws": "players",
};
const PROFILE_TERM: Record<string, string> = { tov: "tovpct", orb: "orbpct", sc: "secondchance", pot: "offtov", p3: "tppct", ft: "ftpct", ast: "astrate", stl: "stlrate", blk: "blkrate" };

export function Overview({ season, base, teamName }: { season: SeasonAnalysis; base: string; teamName: string }) {
  const n = season.games.length;
  const r = season.record;
  const margin = (season.pf - season.pa) / n;
  const insights = seasonInsights(season).map((i) => ({ ...i, text: i.text.replace("the Quarters tab", "the Periods tab") }));
  const kills = killShots(season.games);
  const prof = teamProfile(season);
  const closing = closingSeason(season.games);
  const ledger = turnoverLedger(season.games);
  const newest = [...season.games].reverse();
  const qa = season.quarterAvg;
  const qmax = Math.max(1, ...qa.us, ...qa.opp);
  const top = [...season.players].sort((a, b) => b.line.pts - a.line.pts).slice(0, 4);
  const rows = prof.rows.filter((x) => x.us !== null && x.opp !== null);

  return (
    <>
      <Section first id="ov" title="Where the season stands" note={`${n} ${n === 1 ? "game" : "games"}, every number from the game logs. Tap any underlined word for what it means.`}>
        <div className="hero">
          <div className="rec">
            <b>
              {r.w}-{r.l}
              {r.t ? `-${r.t}` : ""}
            </b>
            <span>
              {teamName} · {n} {n === 1 ? "game" : "games"}
            </span>
          </div>
          <dl className="facts">
            <div>
              <dd style={{ color: "var(--us-ink)" }}>{c1(season.pf / n)}</dd>
              <dt>
                <Term k="pts">Points for</Term> / game
              </dt>
            </div>
            <div>
              <dd style={{ color: "var(--them-ink)" }}>{c1(season.pa / n)}</dd>
              <dt>Points against / game</dt>
            </div>
            <div>
              <dd className={tone(margin)}>{sg1(margin)}</dd>
              <dt>
                <Term k="margin">Margin</Term> / game
              </dt>
            </div>
            <div>
              <dd>
                {season.close.w}-{season.close.l}
              </dd>
              <dt>
                <Term k="close">Close games</Term>
              </dt>
              <small>5 or fewer, or OT</small>
            </div>
          </dl>
        </div>
        {insights.length > 0 && (
          <ul className="story">
            {insights.map((i) => {
              const to = STORY_LINK[i.tag];
              return (
                <li key={i.tag}>
                  <b>{i.tag}</b>
                  <span>{i.text}</span>
                  {to ? <Link href={tabHref(base, to)}>Open {to}</Link> : <span />}
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section id="ov-res" title="Results" note="Newest first. Colour in the quarter boxes and the margin line: green is outscoring them, red is getting outscored.">
        <div className="panel">
          {newest.slice(0, 5).map((g) => (
            <Link key={g.key} href={`${base}/games/${g.key}`} className="grow">
              <GameRowBody g={summarize(g)} />
            </Link>
          ))}
        </div>
        {n > 5 && (
          <p className="fn">
            <Link href={tabHref(base, "games")} className="lk">
              All {n} games
            </Link>
          </p>
        )}
      </Section>

      <Section id="ov-q" title="Quarter by quarter" note="Where games are won and lost, on average.">
        <div className="panel">
          <div className="qbars">
            {qa.us.map((u, i) => {
              const o = qa.opp[i];
              const d = u - o;
              return (
                <Link key={i} href={tabHref(base, "periods")} className="qb" title="Open Periods">
                  <span className="q">Q{i + 1}</span>
                  <div className={`n ${tone(d)}`}>{sg1(d)}</div>
                  <div className="pp">
                    <div className="u">
                      <i style={{ width: `${(u / qmax) * 100}%` }} />
                      {c1(u)}
                    </div>
                    <div className="o">
                      <i style={{ width: `${(o / qmax) * 100}%` }} />
                      {c1(o)}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
        <p className="fn">Average points per quarter, {teamName} (orange) against the opponent (blue). The big number is the margin: green when we outscore them, red when they outscore us.</p>
      </Section>

      <Section id="ov-p" title="Team profile" note="Season-long, both sides.">
        <div className="panel pcmp">
          <div className="cmp" style={{ padding: "12px 0 0" }}>
            <div className="hd">
              <span style={{ color: "var(--us-ink)" }}>{teamName}</span>
              <span style={{ color: "var(--them-ink)" }}>Opponents</span>
            </div>
            {rows.map((x) => {
              const us = x.us as number;
              const opp = x.opp as number;
              const d = us - opp;
              const edge = x.good ? (x.good === "high" ? d : -d) : 0;
              const tot = us + opp || 1;
              const fmt = (v: number) => (x.kind === "pct" ? `${Math.round(v * 100)}%` : c1(v));
              const dd = (x.kind === "pct" ? `${Math.abs(Math.round(d * 100))} pts` : c1(Math.abs(d)));
              const key = PROFILE_TERM[x.key] ?? x.key;
              return (
                <div className="cr" key={x.key}>
                  <span className="v">{fmt(us)}</span>
                  <span className="n">
                    <Term k={key}>{x.label}</Term>
                    {x.good && (
                      <span className={`dchip ${tone(edge)}`}>
                        {edge >= 0 ? "edge" : "behind"} {dd}
                      </span>
                    )}
                  </span>
                  <span className="v r">{fmt(opp)}</span>
                  <div className="b">
                    <i>
                      <u style={{ width: `${(us / tot) * 100}%` }} />
                    </i>
                    <i>
                      <u style={{ width: `${(opp / tot) * 100}%` }} />
                    </i>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <p className="fn">
          {prof.pace !== null && (
            <>
              <Term k="pace">Pace</Term> {c1(prof.pace)} possessions a game ·{" "}
            </>
          )}
          {prof.net !== null && (
            <>
              <Term k="net">net rating</Term> {sg1(prof.net)} per 100 possessions ·{" "}
            </>
          )}
          {prof.pythag !== null && (
            <>
              <Term k="pythag">Pythagorean</Term> win chance {Math.round(prof.pythag * 100)}%.
            </>
          )}{" "}
          Chips read from our side: green is an edge, red is behind. EasyStats does not log opponent assists, so that cell is blank.
        </p>
      </Section>

      <Section id="ov-k" title="Kill shots" note={`Runs of ${KILL_SHOT} or more unanswered points.`}>
        <div className="panel">
          {kills.list.length === 0 ? (
            <div className="empty">No run of {KILL_SHOT} straight points yet, by either team.</div>
          ) : (
            kills.list.map((k, i) => (
              <Link key={i} href={`${base}/games/${k.gameKey}`} className="runrow">
                <span className={`runbadge kill ${k.side ? "them" : "us"}`}>
                  {k.pts}-0<small>{k.when}</small>
                </span>
                <span>
                  <span className="t">
                    {k.side ? "Against us" : "For us"} · {k.opponent} <span className="mute">{dlabel(k.date)}</span>
                  </span>
                  <span className="d">
                    Score went {k.from[0]}-{k.from[1]} to {k.to[0]}-{k.to[1]}
                  </span>
                </span>
              </Link>
            ))
          )}
        </div>
        <p className="fn">
          <Term k="killshot">{kills.for} for us</Term>, {kills.against} against, across {kills.gamesWith} {kills.gamesWith === 1 ? "game" : "games"}. Tap one to open that game.
        </p>
      </Section>

      <ClosingTime data={closing} base={base} />
      <TurnoverLedger data={ledger} base={base} />

      <Section id="ov-pl" title="Players to know" note="The top scorers. Full table and cards are in Players.">
        <div className="four">
          {top.map((p) => (
            <PlayerCard key={p.id} jersey={p.jersey} name={p.name} line={p.line} href={`${base}/players/${p.id}`} />
          ))}
        </div>
        <p className="fn">
          <Link href={tabHref(base, "players")} className="lk">
            All players
          </Link>
        </p>
      </Section>
    </>
  );
}
