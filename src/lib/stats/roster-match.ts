import type { LogPlayer } from "./types";

export interface RosterEntry {
  id: string;
  name: string;
  jersey: string | null;
}

export interface RosterMatch {
  player: LogPlayer;
  member: RosterEntry | null;
  how: "jersey+name" | "jersey" | "name" | null;
}

const lastName = (n: string) =>
  n
    .trim()
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .pop() ?? "";

const firstInitial = (n: string) => n.trim().replace(/[^A-Za-z]/g, "").charAt(0).toLowerCase();

/** Pair players in an EasyStats log with roster entries: same jersey and last name first, then jersey alone, then a unique last name. */
export function matchRoster(players: LogPlayer[], roster: RosterEntry[]): RosterMatch[] {
  const taken = new Set<string>();
  const out: RosterMatch[] = players.map((p) => ({ player: p, member: null, how: null }));
  const free = () => roster.filter((r) => !taken.has(r.id));
  const claim = (m: RosterMatch, r: RosterEntry, how: RosterMatch["how"]) => {
    m.member = r;
    m.how = how;
    taken.add(r.id);
  };

  for (const m of out) {
    const hit = free().find((r) => r.jersey && r.jersey === m.player.jersey && lastName(r.name) === lastName(m.player.name));
    if (hit) claim(m, hit, "jersey+name");
  }
  for (const m of out.filter((x) => !x.member)) {
    const hits = free().filter((r) => r.jersey && r.jersey === m.player.jersey);
    if (hits.length === 1) claim(m, hits[0], "jersey");
  }
  for (const m of out.filter((x) => !x.member)) {
    const hits = free().filter((r) => lastName(r.name) === lastName(m.player.name) && firstInitial(r.name) === firstInitial(m.player.name));
    const loose = hits.length ? hits : free().filter((r) => lastName(r.name) === lastName(m.player.name));
    if (loose.length === 1) claim(m, loose[0], "name");
  }
  return out;
}
