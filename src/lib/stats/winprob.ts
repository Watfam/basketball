// Win probability from score margin and time left.
//
// The final margin of a game from here is modelled as normal: mean = lead (plus an optional
// pre-game edge that fades as the clock runs), spread = sigma * sqrt(share of the game left).
// sigma is the spread of a full 24-minute game's final margin; ~10.5 points fits high-school
// scoring (about 50 points a side). It's a model, not a promise: it ignores who has the ball.

export const GAME_SIGMA = 10.5;
export const REGULATION_SECONDS = 1440;

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return sign * y;
}

export const normalCdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));

/**
 * Chance the team in question wins.
 * @param lead      its lead (negative when trailing)
 * @param secLeft   seconds of regulation left; in overtime, the seconds left in that period
 * @param edge      pre-game expected margin (points) over a full game; 0 = even matchup
 */
export function winProbability(lead: number, secLeft: number, edge = 0, overtime = false): number {
  const rem = Math.max(0, secLeft);
  if (rem <= 0) return lead > 0 ? 1 : lead < 0 ? 0 : 0.5;
  const share = overtime ? Math.max(rem, 45) / 240 : rem / REGULATION_SECONDS;
  const sd = GAME_SIGMA * Math.sqrt(Math.min(1, share));
  const mean = lead + (overtime ? 0 : edge * (rem / REGULATION_SECONDS));
  return normalCdf(mean / sd);
}
