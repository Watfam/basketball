import { derive, fix, pct, teamRates } from "./derive";
import type { SeasonAnalysis } from "./season";
import { KILL_SHOT, killShots } from "./team-stats";
import { quarterDiagnosis } from "./quarters";

export interface Insight {
  /** Short label above the sentence. */
  tag: string;
  text: string;
}

/** Plain-language read of the season, every line backed by a number on the page. */
export function seasonInsights(s: SeasonAnalysis): Insight[] {
  const out: Insight[] = [];
  const n = s.games.length;
  if (!n) return out;

  const margin = (s.pf - s.pa) / n;
  out.push({
    tag: "Scoring",
    text: `${fix(s.pf / n)} for and ${fix(s.pa / n)} against per game, a ${margin >= 0 ? "+" : ""}${fix(margin)} margin.`,
  });

  const diffs = s.quarterAvg.us.map((u, q) => u - s.quarterAvg.opp[q]);
  const best = diffs.indexOf(Math.max(...diffs));
  const worst = diffs.indexOf(Math.min(...diffs));
  if (best !== worst) {
    out.push({
      tag: "Quarters",
      text: `Best quarter is Q${best + 1} (${diffs[best] >= 0 ? "+" : ""}${fix(diffs[best])} per game). Toughest is Q${worst + 1} (${diffs[worst] >= 0 ? "+" : ""}${fix(diffs[worst])}).`,
    });
  }

  if (best !== worst && diffs[worst] < -1) {
    const d = quarterDiagnosis(s.games, worst + 1);
    const top = d?.causes.filter((c) => c.pts <= -0.5).slice(0, 2);
    if (d && top && top.length) {
      out.push({
        tag: `Why Q${worst + 1}`,
        text: `Q${worst + 1} runs ${fix(Math.abs(d.gap))} points a game worse than our other quarters. Biggest reasons: ${top.map((c) => c.label.toLowerCase()).join(" and ")}. Details are on the Quarters tab.`,
      });
    }
  }

  const r = teamRates(s.team, s.oppTeam);
  out.push({
    tag: "Shot quality",
    text: `We shoot ${pct(r.us.efg)} effective FG against ${pct(r.opp.efg)} for opponents. Threes: ${s.team.tpm}-${s.team.tpa} (${pct(derive(s.team).tpPct)}).`,
  });

  out.push({
    tag: "Turnovers",
    text: `${fix(s.team.tov / n)} turnovers a game against ${fix(s.oppTeam.tov / n)} forced. ${s.oppTeam.tov >= s.team.tov ? "We win the turnover battle." : "We lose the turnover battle."}`,
  });

  out.push({
    tag: "Rebounding",
    text: `${pct(r.us.orbPct)} of our misses are rebounded on offense. ${s.team.oreb + s.team.dreb} boards to their ${s.oppTeam.oreb + s.oppTeam.dreb}.`,
  });

  if (s.team.fta > 0) {
    out.push({ tag: "Free throws", text: `${s.team.ftm}-${s.team.fta} at the line (${pct(derive(s.team).ftPct)}), ${fix(s.team.fta / n)} attempts a game.` });
  }

  const ks = killShots(s.games);
  if (ks.for + ks.against > 0) {
    out.push({
      tag: "Kill shots",
      text: `${ks.for} run${ks.for === 1 ? "" : "s"} of ${KILL_SHOT}+ unanswered points for us, ${ks.against} against${ks.best.for ? `. Our longest is ${ks.best.for}-0` : ""}.`,
    });
  }

  const scorers = s.players.filter((p) => p.line.gp > 0);
  const top = [...scorers].sort((a, b) => b.line.pts / b.line.gp - a.line.pts / a.line.gp)[0];
  if (top) out.push({ tag: "Leading scorer", text: `#${top.jersey} ${top.name}: ${fix(top.line.pts / top.line.gp)} points a game on ${pct(derive(top.line).ts)} true shooting.` });

  const comeback = s.games.filter((g) => g.result === "W").sort((a, b) => b.biggestLead.opp - a.biggestLead.opp)[0];
  if (comeback && comeback.biggestLead.opp >= 8) {
    out.push({
      tag: "Comeback",
      text: `Won against ${comeback.opponent} after trailing by ${comeback.biggestLead.opp}${comeback.wpMin < 0.2 ? `, when the win chance dipped to ${Math.round(comeback.wpMin * 100)}%` : ""}.`,
    });
  }

  if (s.close.w + s.close.l > 0) out.push({ tag: "Close games", text: `${s.close.w}-${s.close.l} in games decided by 5 or fewer, or in overtime.` });
  return out;
}
