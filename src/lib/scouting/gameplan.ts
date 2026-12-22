/**
 * Draft game-plan lines from what the coach has already written in the scouting note: the player
 * cards, how they defend, how they run the ball screen. Plain rules, not a guess: a line only
 * appears when the note says something that calls for it, and every line names what it came from.
 */
import { sectionLines, type ScoutDoc, type ScoutPlayer } from "./report";

function ppg(p: ScoutPlayer): number {
  const m = /(\d+(?:\.\d+)?)\s*ppg/i.exec(p.stats);
  return m ? Number(m[1]) : 0;
}

function who(p: ScoutPlayer): string {
  const n = p.number.trim();
  return [n ? `#${n}` : "", p.name.trim()].filter(Boolean).join(" ") || "Their player";
}

const KEY_LABEL = /best|top|leading|go-to|scorer|star|key|point guard|ball ?handler/i;

export function suggestGamePlan(doc: ScoutDoc): string[] {
  const out: string[] = [];
  const s = doc.sections;
  const text = (k: keyof ScoutDoc["sections"]) => s[k].toLowerCase();

  const ranked = [...doc.players].filter((p) => p.name.trim() || p.number.trim());
  const keyed = ranked.filter((p) => KEY_LABEL.test(p.label) || p.ranking.trim());
  const top = [...ranked].sort((a, b) => ppg(b) - ppg(a))[0];
  const stars = keyed.length ? keyed : top && ppg(top) > 0 ? [top] : [];
  for (const p of stars.slice(0, 2)) {
    const plan = p.plan.trim();
    const hand = p.hand === "L" ? " He is left-handed, so force him right." : p.hand === "R" ? " He is right-handed, so force him left." : "";
    out.push(`${who(p)}${p.label ? ` (${p.label.toLowerCase()})` : ""}: ${plan || "make every touch a hard one, no easy catches."}${plan ? "" : hand}`.trim());
  }
  for (const p of ranked) {
    if (stars.includes(p) || !p.plan.trim()) continue;
    out.push(`${who(p)}: ${p.plan.trim()}`);
  }

  const half = text("defense_half");
  if (/zone|2-3|3-2|1-3-1|box|triangle/.test(half)) out.push("They play zone: reverse the ball, get a shooter in the gaps and keep a man at the high post.");
  else if (/man|pack/.test(half)) out.push("They play man: use screens, cut off the ball and make the help defense choose.");

  const press = text("defense_full");
  if (/press|trap|full court|full-court/.test(press)) out.push("They press: bring a second ball handler up, pass over the trap and attack the middle after the first pass.");

  const bs = text("ball_screen");
  if (/hedge|show|trap/.test(bs)) out.push("They hedge the ball screen: split it or slip the screen, and be ready for the pocket pass.");
  if (/drop/.test(bs)) out.push("They drop on the ball screen: the ball handler pulls up from the elbow and the screener pops.");
  if (/switch/.test(bs)) out.push("They switch the ball screen: hunt the mismatch and post the smaller defender.");

  const tr = text("transition");
  if (/fast|run|leak|push|quick/.test(tr)) out.push("They run: send two to the glass, one back, and stop the ball first.");

  if (sectionLines(s.blob_defense).length || sectionLines(s.blob_offense).length) out.push("Run their BLOB look in practice before the game, ours and theirs.");
  if (sectionLines(s.tip).length) out.push("Tip: walk through their alignment and who jumps before the game.");

  const have = sectionLines(s.game_plan).join(" ").toLowerCase();
  return out.filter((l) => !have.includes(l.slice(0, 24).toLowerCase()));
}
