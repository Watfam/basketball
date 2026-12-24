import { parseCsv, parseCsvObjects } from "./csv";
import type { BoxRow, BoxScore, EventKind, GameLog, LogEvent, LogPlayer, Stint } from "./types";

const REG_PERIOD_SECONDS = 360;

const KIND: Record<string, { k: EventKind; m?: boolean }> = {
  TwoPointFG: { k: "fg2", m: true },
  TwoPointFGMiss: { k: "fg2", m: false },
  ThreePointFG: { k: "fg3", m: true },
  ThreePointFGMiss: { k: "fg3", m: false },
  OnePointFG: { k: "ft", m: true },
  OnePointFGMiss: { k: "ft", m: false },
  Assist: { k: "ast" },
  OffReb: { k: "oreb" },
  DefReb: { k: "dreb" },
  Steal: { k: "stl" },
  Turnover: { k: "tov" },
  Block: { k: "blk" },
};

/** "#3 L. Sparks" -> { jersey: "3", name: "L. Sparks" } */
export function splitPlayerLabel(label: string): { jersey: string; name: string } {
  const m = label.trim().match(/^#\s*(\w+)\s+(.*)$/);
  return m ? { jersey: m[1], name: m[2].trim() } : { jersey: "", name: label.trim() };
}

export class LogParseError extends Error {}

const num = (s: string | undefined) => {
  if (s === undefined || s.trim() === "") return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
};

/** Turn an EasyStats play-by-play CSV into a normalised game log. */
export function parsePlayByPlay(csv: string, opts: { date?: string | null } = {}): GameLog {
  const rows = parseCsvObjects(csv);
  if (rows.length === 0 || !("stat" in rows[0]) || !("is_opp" in rows[0])) {
    throw new LogParseError("That doesn't look like an EasyStats play-by-play CSV.");
  }

  const team = rows[0].user_team || "Our team";
  const opponent = rows[0].opp_team || "Opponent";

  const players = new Map<string, LogPlayer>();
  const idByLabel = new Map<string, string>();
  for (const r of rows) {
    if (r.is_opp === "1" || !r.player_id) continue;
    if (!players.has(r.player_id)) {
      const { jersey, name } = splitPlayerLabel(r.player);
      players.set(r.player_id, { id: r.player_id, jersey, name });
      idByLabel.set(r.player, r.player_id);
    }
  }
  // Lineups name players by label; make sure every label resolves to an id.
  const idFor = (label: string): string => {
    const hit = idByLabel.get(label.trim());
    if (hit) return hit;
    const { jersey, name } = splitPlayerLabel(label);
    const id = `j${jersey || name}`;
    if (!players.has(id)) players.set(id, { id, jersey, name });
    idByLabel.set(label.trim(), id);
    return id;
  };

  const stints: Stint[] = [];
  const parseLineup = (lineup: string) =>
    lineup
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map(idFor);
  const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  // A new stint starts whenever the five on the floor (or the period) changes.
  const stintFor = (q: number, lineup: string, clock: number | null): number => {
    const players = parseLineup(lineup);
    const cur = stints[stints.length - 1];
    if (players.length === 0 && cur) return stints.length - 1;
    if (cur && cur.q === q && sameSet(cur.players, players)) return stints.length - 1;
    stints.push({ q, start: clock, end: null, players });
    return stints.length - 1;
  };

  const events: LogEvent[] = [];
  const enteredAt: number[] = [];
  let hasClock = false;
  const lastClock = new Map<number, number>();

  for (const r of rows) {
    const q = Math.max(1, Math.round(num(r.time_period) ?? 1));
    const rawClock = num(r.game_time_sec);
    if (rawClock !== null && rawClock > 0) hasClock = true;
    // Clean the clock: it can only run down inside a period.
    let clock: number | null = rawClock;
    if (clock !== null) {
      const prev = lastClock.get(q);
      if (prev !== undefined && clock > prev) clock = prev;
      lastClock.set(q, clock);
    }

    if (r.stat === "FloorTime") {
      // Only the roster rows (ours) define a stint; the opponent's row repeats the same stamp.
      stintFor(q, r.lineup, clock);
      continue;
    }
    const kind = KIND[r.stat];
    if (!kind) continue;

    const s = r.is_opp === "1" ? 1 : 0;
    const l = stintFor(q, r.lineup, clock);
    const ev: LogEvent = { n: events.length, k: kind.k, s, p: s === 0 && r.player_id ? r.player_id : null, q, c: clock, l };
    if (kind.m !== undefined) ev.m = kind.m;
    const x = num(r.court_pos_x);
    const y = num(r.court_pos_y);
    if (x !== null && y !== null && (kind.k === "fg2" || kind.k === "fg3")) {
      ev.x = Math.round(x * 100) / 100;
      ev.y = Math.round(y * 100) / 100;
    }
    events.push(ev);
    enteredAt.push(Date.parse(r.created_at ?? ""));
  }

  if (events.length === 0) throw new LogParseError("No plays found in that file.");

  // When each play was keyed in, in seconds from the first. It keeps stoppages that the game clock hides, which is what lines plays up with film.
  if (enteredAt.every((t) => Number.isFinite(t))) {
    const t0 = enteredAt[0];
    events.forEach((e, i) => {
      e.w = Math.max(0, Math.round((enteredAt[i] - t0) / 1000));
    });
  }

  const periods = Math.max(...events.map((e) => e.q), ...stints.map((s) => s.q));

  // Overtime is shorter than a quarter, but EasyStats opens it on a full-length clock. The
  // first play logged shows how long it really was; round that up to the minute.
  const periodLen: number[] = [];
  for (let q = 1; q <= periods; q++) {
    if (q <= 4 || !hasClock) {
      periodLen.push(REG_PERIOD_SECONDS);
      continue;
    }
    const clocks = events.filter((e) => e.q === q && e.c !== null).map((e) => e.c as number);
    const top = clocks.length ? Math.max(...clocks) : REG_PERIOD_SECONDS;
    periodLen.push(Math.min(REG_PERIOD_SECONDS, Math.max(60, Math.ceil(top / 60) * 60)));
  }
  // Stint end = next stint's start in the same period, or the end of the period.
  for (let i = 0; i < stints.length; i++) {
    const st = stints[i];
    const next = stints.slice(i + 1).find((x) => x.q === st.q);
    const len = periodLen[st.q - 1] ?? REG_PERIOD_SECONDS;
    st.start = hasClock && st.start !== null ? Math.min(st.start, len) : null;
    st.end = hasClock ? Math.min(next?.start ?? 0, len) : null;
  }

  const first = rows.find((r) => r.created_at)?.created_at ?? "";
  const date = opts.date ?? (first ? first.slice(0, 10) : null);

  return {
    version: 1,
    source: "easystats",
    esId: rows[0].game_id || null,
    team,
    opponent,
    date,
    players: [...players.values()],
    stints,
    events,
    periods,
    periodLen,
    hasClock,
  };
}

const iv = (s: string | undefined) => {
  const v = Number((s ?? "").trim());
  return Number.isFinite(v) ? v : 0;
};
const made = (s: string | undefined): [number, number] => {
  const m = (s ?? "").trim().match(/^(\d+)-(\d+)$/);
  return m ? [Number(m[1]), Number(m[2])] : [0, 0];
};

function boxRow(r: Record<string, string>): BoxRow {
  const { jersey, name } = splitPlayerLabel(r.player ?? "");
  const [fgm, fga] = made(r.fg);
  const [tpm, tpa] = made(r["3pt"]);
  const [ftm, fta] = made(r.ft);
  const pmRaw = (r["+/-"] ?? "").trim();
  const minRaw = (r.min ?? "").trim();
  return {
    jersey,
    name,
    fgm,
    fga,
    tpm,
    tpa,
    ftm,
    fta,
    oreb: iv(r.oreb),
    dreb: iv(r.dreb),
    foul: iv(r.foul),
    stl: iv(r.stl),
    tov: iv(r.to),
    blk: iv(r.blk),
    ast: iv(r.asst),
    pm: /^-?\d+$/.test(pmRaw) ? Number(pmRaw) : null,
    min: /^\d+$/.test(minRaw) && minRaw !== "0" ? Number(minRaw) : minRaw === "0" ? 0 : null,
    pts: iv(r.pts),
  };
}

/** Parse an EasyStats box-score CSV (player rows, then our team row, then the opponent's). */
export function parseBoxCsv(csv: string): BoxScore {
  const rows = parseCsvObjects(csv);
  if (rows.length < 3 || !("fg" in rows[0])) throw new LogParseError("That doesn't look like an EasyStats box-score CSV.");
  const all = rows.map(boxRow);
  const opp = all[all.length - 1];
  const us = all[all.length - 2];
  return { players: all.slice(0, -2), us, opp, oppName: opp.name, teamName: us.name };
}

/** Pull a game date out of an EasyStats export filename ("..._Dec_2_2026.csv"). */
export function dateFromFilename(name: string): string | null {
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const m = name.match(/([A-Za-z]{3})[A-Za-z]*_(\d{1,2})_(\d{4})/);
  if (!m) return null;
  const mi = months.indexOf(m[1].toLowerCase());
  if (mi < 0) return null;
  return `${m[3]}-${String(mi + 1).padStart(2, "0")}-${String(Number(m[2])).padStart(2, "0")}`;
}

export { parseCsv };
