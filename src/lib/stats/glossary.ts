export interface Entry {
  name: string;
  plain: string;
  formula?: string;
  guide?: string;
}

/** Plain-language definitions for every stat the hub shows. Guides are rough rules of thumb, not league data. */
export const GLOSSARY: Record<string, Entry> = {
  pts: { name: "Points", plain: "Points scored. Threes count 3, other baskets 2, free throws 1." },
  reb: { name: "Rebounds", plain: "Missed shots a player or team grabs. Offensive rebounds keep your own possession alive; defensive rebounds end theirs." },
  oreb: { name: "Offensive rebounds", plain: "Grabbing your own team's miss. It gives you another shot without a new possession.", guide: "Each one is worth roughly a point of extra chance. Giving up fewer to them matters as much as getting your own." },
  ast: { name: "Assists", plain: "A pass that leads straight to a made basket." },
  stl: { name: "Steals", plain: "Taking the ball away from the other team." },
  blk: { name: "Blocks", plain: "Swatting a shot attempt." },
  tov: { name: "Turnovers", plain: "Giving the ball away without getting a shot up. Every one costs you a full possession.", guide: "Lower is better. Roughly 1 turnover costs about a point." },
  fg: { name: "FG", plain: "Field goals made and attempted. Free throws are not included." },
  fgpct: { name: "FG%", plain: "Share of shots that go in. Treats a three the same as a two.", formula: "made / attempted" },
  tppct: { name: "3P%", plain: "Share of three-point attempts that go in.", guide: "About 33% is a solid number at this level; a three at 33% scores as much as a two at 50%." },
  ftpct: { name: "FT%", plain: "Share of free throws that go in.", guide: "Around 65-70% is typical; 75%+ is strong." },
  efg: {
    name: "eFG% (effective field goal %)",
    plain: "Shooting percentage that gives a three its true value. A made three is worth 1.5 made twos, so a player who shoots a lot of threes is not shortchanged.",
    formula: "(made + 0.5 x made threes) / attempted",
    guide: "50% is good, 55%+ is excellent, under 40% means the shots are not falling or are poor looks.",
  },
  ts: {
    name: "TS% (true shooting %)",
    plain: "Scoring efficiency per shot including free throws and threes. It answers: how many points do you get for each time you shoot?",
    formula: "points / (2 x (attempts + 0.44 x free throw attempts))",
    guide: "Around 50% is average here; 55%+ is very good.",
  },
  pm: { name: "+/- (plus-minus)", plain: "How many more points your team scored than the other team while this player was on the floor.", guide: "Noisy in a few games. A starter on a team that wins will usually be positive; look for patterns across many games." },
  min: { name: "Minutes", plain: "Time on the floor. Only games tracked with a game clock have minutes." },
  gp: { name: "Games played", plain: "Games the player appeared in." },
  margin: { name: "Margin", plain: "Average points scored minus points allowed per game." },
  close: { name: "Close games", plain: "Record in games decided by five points or fewer." },
  pace: { name: "Pace", plain: "How many possessions each team gets in a 24 minute game. A high number means a fast game with lots of shots.", guide: "Pace by itself is not good or bad. It tells you how many chances there are." },
  poss: { name: "Possessions", plain: "Each time a team has the ball and tries to score. Estimated from shots, offensive rebounds, turnovers and free throws.", formula: "shots - offensive rebounds + turnovers + 0.44 x free throws" },
  net: { name: "Net rating", plain: "Points scored minus points allowed per 100 possessions. It is margin with pace taken out, so a slow team and a fast team compare fairly.", guide: "+10 or better is dominant; 0 is dead even." },
  ortg: { name: "Points per 100 possessions", plain: "Efficiency. Offense is points we score every 100 times we have the ball; defense is the same for the other team.", guide: "At this level, around 90 is average. Offense higher and defense lower is better." },
  pythag: { name: "Pythagorean win %", plain: "The win percentage a team 'should' have based on points scored and allowed. A team that wins close games and loses blowouts will see a gap between this and the real record.", formula: "PF^11.5 / (PF^11.5 + PA^11.5)", guide: "With only a few games this is a rough read." },
  tovpct: { name: "Turnover rate", plain: "How often a possession ends in a giveaway. For the team and for lineups it is turnovers per possession, with offensive rebounds taken out so second chances do not make the rate look better than it is. For a player it is his turnovers per team possession while he was on the floor, so it is not about his own shots. It runs about a fifth of the team rate because the team rate counts all five players. Lower is better for us and higher is better when it is the other team.", formula: "Team: TO / (shots - offensive rebounds + TO + 0.44 x FT attempts). Player: his TO / the team possessions while he was in", guide: "Under 20% is good at a high level. JV teams often run 25% to 35%, so compare against your own earlier games and the opponent." },
  rebpct: { name: "Rebound %", plain: "Every missed shot while he is on the floor, ours or theirs, is a rebound chance. This is the share of those chances he turns into his own rebound. It judges him on the shots that were actually missed while he was in, so a player on the floor for few misses is not ranked below one who plays when more shots are missed. A miss nobody rebounds, such as one that goes out of bounds, still counts as a chance.", formula: "His rebounds / missed shots by either team while he was in. Offensive: his offensive rebounds / our misses. Defensive: his defensive rebounds / their misses.", guide: "With ten players on the floor an even share is 10%. About 8% to 10% is solid for a guard and 18% or more is a real rebounder for a big. Compare players at the same position, and treat a small number of misses with caution." },
  orbpct: { name: "Offensive rebound %", plain: "Share of your own misses that you grab back.", guide: "30% is strong." },
  ftr: { name: "Free throw rate", plain: "Free throw attempts per field goal attempt. It shows how often you get to the line.", formula: "FTA / FGA" },
  p3r: { name: "Three-point rate", plain: "Share of all shots that are threes. Describes style, not quality." },
  p2: { name: "2P%", plain: "Share of two-point shots that go in." },
  astrate: { name: "Assist rate", plain: "Share of made baskets that were assisted. A higher number means more of your scoring comes off passing." },
  secondchance: { name: "Second-chance points", plain: "Points scored on the possession right after an offensive rebound: the putback, a kick-out three, or the free throws that follow.", formula: "Counted from the play-by-play order. The chance ends on a made basket (an and-one free throw still counts), a turnover, a defensive rebound, or the other team shooting.", guide: "Shows whether crashing the boards turns into points, and whether we let them have extra tries." },
  offtov: { name: "Points off turnovers", plain: "Points scored on the possession right after the other team turns it over (or we steal it), counting until the possession ends.", formula: "Counted from the play-by-play order, the same way as second-chance points.", guide: "A team that forces turnovers but does not score off them is leaving points on the table." },
  stlrate: { name: "Steal rate", plain: "Steals per opponent possession." },
  blkrate: { name: "Block rate", plain: "Blocks per opponent two-point attempt." },
  killshot: { name: "Kill shot", plain: "A run of 10 or more points in a row without the other team scoring. Big runs decide games, so it is worth knowing who is making them and who is giving them up." },
  netper100: { name: "Net per 100 possessions", plain: "Points we score minus points we give up per 100 possessions while this group was on the floor. Only groups with 10+ possessions are ranked, since fewer is mostly luck.", guide: "+10 or better is very good. Zero means the group broke even." },
  swing: { name: "Net on, net off, swing", plain: "Team points margin per 24 minutes with the player on the floor and off it. Swing is the difference: a big positive means the team does better when that player plays.", guide: "Small samples; do not hang a lot on one player's number." },
  wherepoints: { name: "Where the points went", plain: "The gap between this quarter and your other quarters, split into causes: shooting, turnovers, offensive rebounds, free throws and pace. The rows add up exactly to the gap." },
  starters: { name: "Starters on floor", plain: "How many of the game's opening five are on the court. 4 to 5 means mostly starters; 0 to 1 means mostly the bench." },
  plays: { name: "Plays", plain: "Shots and turnovers recorded while a group was on the floor. It shows who actually plays in each quarter." },
};

export const TABLE_GUIDE = ["pts", "reb", "rebpct", "ast", "stl", "blk", "tov", "fg", "fgpct", "tppct", "ftpct", "efg", "tovpct", "ts", "pm", "min"];

/** How the Stat guide groups its entries; anything not listed lands under "Other". */
export const GUIDE_GROUPS: [string, string[]][] = [
  ["Scoring", ["pts", "fg", "fgpct", "tppct", "ftpct", "efg", "ts", "p2", "p3r", "ftr"]],
  ["Boards", ["reb", "rebpct", "oreb", "orbpct", "secondchance"]],
  ["Ball and defense", ["ast", "astrate", "tov", "tovpct", "stl", "stlrate", "blk", "blkrate", "offtov"]],
  ["Team and pace", ["margin", "close", "pace", "poss", "net", "ortg", "netper100", "pythag", "killshot", "swing", "wherepoints"]],
  ["Playing time", ["min", "gp", "pm", "starters", "plays"]],
];
