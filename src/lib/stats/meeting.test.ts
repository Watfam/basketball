import test from "node:test";
import assert from "node:assert/strict";
import { compare, meetingInput, strengthsAndGrowth, trend, windowKeys, type MeetingInput } from "./meeting.ts";
import { emptyLine, type StatLine } from "./game.ts";

const line = (o: Partial<StatLine>): StatLine => ({ ...emptyLine(), gp: 1, ...o });

function build(): MeetingInput {
  const games = Array.from({ length: 8 }, (_, i) => ({ key: `g${i}`, opponent: `Opp${i}`, date: `2026-12-${String(i + 1).padStart(2, "0")}`, location: "home" as const, result: "W" as const, us: 50, opp: 40 }));
  const mk = (id: string, jersey: string, f: (i: number) => Partial<StatLine>) => ({ id, jersey, name: `P${jersey}`, fullName: `P${jersey}`, first: `P${jersey}`, games: games.map((g, i) => ({ key: g.key, line: line(f(i)) })) });
  return {
    games,
    players: [
      mk("a", "1", () => ({ pts: 20, fgm: 8, fga: 12, ftm: 4, fta: 4, tp: 40, tov: 1, oreb: 1, dreb: 3, ro: 10, rd: 10 })),
      mk("b", "2", () => ({ pts: 12, fgm: 5, fga: 12, ftm: 2, fta: 4, tp: 40, tov: 2, oreb: 1, dreb: 2, ro: 10, rd: 10 })),
      mk("c", "3", () => ({ pts: 8, fgm: 3, fga: 12, ftm: 2, fta: 4, tp: 40, tov: 3, oreb: 0, dreb: 1, ro: 10, rd: 10 })),
      mk("d", "4", (i) => ({ pts: i < 5 ? 2 : 14, fgm: 1, fga: 12, ftm: 0, fta: 4, tp: 40, tov: 5, oreb: 0, dreb: 1, ro: 10, rd: 10 })),
      mk("e", "5", () => ({ pts: 6, fgm: 2, fga: 12, ftm: 1, fta: 4, tp: 40, tov: 4, oreb: 0, dreb: 0, ro: 10, rd: 10 })),
    ],
    shots: [],
  };
}

test("the window is the team's last N games, and the whole season by default", () => {
  const { games } = build();
  assert.equal(windowKeys(games, "all").size, 8);
  assert.deepEqual([...windowKeys(games, "last3")], ["g5", "g6", "g7"]);
});

test("rank 1 is best, and a low-is-better stat ranks the fewest turnovers first", () => {
  const input = build();
  const keys = windowKeys(input.games, "all");
  const a = compare(input, "a", keys);
  assert.equal(a.find((r) => r.key === "pts")!.rank, 1);
  assert.equal(a.find((r) => r.key === "tov")!.rank, 1);
  const d = compare(input, "d", keys);
  assert.equal(d.find((r) => r.key === "tov")!.rank, 5);
  assert.equal(d.find((r) => r.key === "tov")!.tier, "bottom");
});

test("strengths come from the top of the team and growth from the bottom", () => {
  const input = build();
  const keys = windowKeys(input.games, "all");
  const { strengths, growth } = strengthsAndGrowth(compare(input, "a", keys));
  assert.ok(strengths.length > 0 && strengths.every((s) => s.tier === "top"));
  assert.equal(growth.length, 0);
  assert.ok(strengthsAndGrowth(compare(input, "d", keys)).growth.some((g) => g.key === "tov"));
});

test("nothing is ranked when fewer than four players have enough to compare", () => {
  const input = build();
  input.players = input.players.slice(0, 3);
  const rows = compare(input, "a", windowKeys(input.games, "all"));
  assert.ok(rows.every((r) => r.rank === null));
});

test("a trend compares the last three games with the ones before, and calls turnovers going up as bad", () => {
  const input = build();
  const keys = windowKeys(input.games, "all");
  const t = trend(input, "d", keys, "pts")!;
  assert.equal(t.points.length, 8);
  assert.equal(t.read!.dir, "up");
  assert.equal(t.read!.good, true);
  assert.equal(t.rolling[0], null);
  assert.equal(trend(input, "d", windowKeys(input.games, "last5"), "pts")!.read, null);
});

test("minutes and plus-minus never reach the meeting data", () => {
  const input = build();
  const json = JSON.stringify(meetingInput({ games: [], players: [], record: { w: 0, l: 0, t: 0 }, pf: 0, pa: 0, team: emptyLine(), oppTeam: emptyLine(), quarterAvg: { us: [], opp: [] }, close: { w: 0, l: 0 }, onOff: {} }));
  assert.ok(!/"sec"|"pm"/.test(json));
  assert.ok(compare(input, "a", windowKeys(input.games, "all")).every((r) => !/min|plus/i.test(r.key + r.label)));
});
