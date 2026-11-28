type RosterRow = {
  jersey_number: string | null;
  roster_name: string | null;
  players?: { display_name: string } | { display_name: string }[] | null;
};

/** Roster rows as the labels a coach scans for on a sheet: "#2 Marcus", in jersey order, unnumbered players last. */
export function rosterPlayers(rows: RosterRow[] | null | undefined): { id: string; label: string }[] {
  const named = (rows ?? []).flatMap((r, i) => {
    const joined = Array.isArray(r.players) ? r.players[0] : r.players;
    const name = (joined?.display_name ?? r.roster_name ?? "").trim();
    if (!name) return [];
    const num = r.jersey_number?.trim() ?? "";
    return [{ id: `r${i}`, label: num ? `#${num} ${name}` : name, order: num !== "" && !Number.isNaN(Number(num)) ? Number(num) : Infinity }];
  });
  return named.sort((a, b) => (a.order === b.order ? a.label.localeCompare(b.label) : a.order - b.order)).map(({ id, label }) => ({ id, label }));
}
