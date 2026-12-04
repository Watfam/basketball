import type { GameAnalysis } from "./game";
import type { BoxScore } from "./types";

export interface BoxCheck {
  /** Numbers compared. */
  checked: number;
  /** Plain-language disagreements, empty when everything lines up. */
  problems: string[];
}

/** Compare a game's numbers with EasyStats' own box score, so a coach can trust (or question) what they see. */
export function checkAgainstBox(a: GameAnalysis, box: BoxScore | null): BoxCheck {
  if (!box) return { checked: 0, problems: [] };
  let checked = 0;
  const problems: string[] = [];
  const cmp = (what: string, got: number | string, want: number | string) => {
    checked++;
    if (got !== want) problems.push(`${what}: ${got} here, ${want} in EasyStats`);
  };
  cmp("Our score", a.us, box.us.pts);
  cmp("Their score", a.opp, box.opp.pts);
  for (const row of box.players) {
    const p = a.log.players.find((x) => x.jersey === row.jersey);
    if (!p) continue;
    const l = a.lines[p.id];
    if (!l) continue;
    const tag = `#${row.jersey} ${row.name}`;
    cmp(`${tag} points`, l.pts, row.pts);
    cmp(`${tag} FG`, `${l.fgm}-${l.fga}`, `${row.fgm}-${row.fga}`);
    cmp(`${tag} 3PT`, `${l.tpm}-${l.tpa}`, `${row.tpm}-${row.tpa}`);
    cmp(`${tag} FT`, `${l.ftm}-${l.fta}`, `${row.ftm}-${row.fta}`);
    cmp(`${tag} rebounds`, l.oreb + l.dreb, row.oreb + row.dreb);
    cmp(`${tag} assists`, l.ast, row.ast);
    cmp(`${tag} steals`, l.stl, row.stl);
    cmp(`${tag} turnovers`, l.tov, row.tov);
    cmp(`${tag} blocks`, l.blk, row.blk);
    if (row.pm !== null) cmp(`${tag} +/-`, l.pf - l.pa, row.pm);
  }
  return { checked, problems };
}
