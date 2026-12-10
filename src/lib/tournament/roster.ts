/** D44/T1: explicit paste format, not a guessed CSV parser. No payment/arrival fields. */
export type RosterEntry = { name: string; players: string[] };
export type RosterTeam = RosterEntry & { id: string };
export type RosterIssue = "name" | "players";
export type CheckedRow = { entry: RosterEntry; errors: RosterIssue[]; duplicate: boolean };

export function parseRoster(text: string): RosterEntry[] {
  if (!text.trim()) return [];
  return text.trim().split(/\r?\n/).map((line) => {
    const [name, ...players] = line.split("|");
    return { name: name.trim(), players: players.map((p) => p.trim()) };
  });
}

export function entryErrors(entry: RosterEntry): RosterIssue[] {
  const errors: RosterIssue[] = [];
  if (!entry.name.trim() || [...entry.name.trim()].length > 120) errors.push("name");
  if (!entry.players.length || entry.players.length > 64 || entry.players.some((p) => !p.trim() || [...p.trim()].length > 100)) errors.push("players");
  return errors;
}

const normalized = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** Warnings only: same-name barangays or players can legitimately be different people. */
export function checkRoster(entries: RosterEntry[], existing: RosterEntry[] = []): CheckedRow[] {
  const names = new Map<string, number>();
  const players = new Map<string, number>();
  for (const entry of [...existing, ...entries]) {
    const name = normalized(entry.name);
    if (name) names.set(name, (names.get(name) ?? 0) + 1);
    for (const player of entry.players) {
      const key = normalized(player);
      if (key) players.set(key, (players.get(key) ?? 0) + 1);
    }
  }
  return entries.map((entry) => ({
    entry,
    errors: entryErrors(entry),
    duplicate: (names.get(normalized(entry.name)) ?? 0) > 1 || entry.players.some((p) => (players.get(normalized(p)) ?? 0) > 1),
  }));
}

/** D48: advisory checks use accent-insensitive names without changing the saved spelling. */
const reviewName = (s: string) => normalized(s.normalize("NFD").replace(/\p{M}/gu, ""));
const playerCount = (entry: RosterEntry) => entry.players.filter((player) => player.trim()).length;

export function rosterReview(entries: RosterEntry[], existing: RosterEntry[], eventSize: number | null) {
  const counts = new Map<number, number>();
  const teamNames = new Map<string, number>();
  const playerTeams = new Map<string, Map<number, string>>();
  const sizes = entries.map(playerCount);

  for (const size of sizes) {
    if (size > 0) counts.set(size, (counts.get(size) ?? 0) + 1);
  }
  // Prefer the larger size when equally common, so a tie has one reproducible benchmark.
  const usual = [...counts].sort(([a, aCount], [b, bCount]) => bCount - aCount || b - a)[0]?.[0] ?? null;
  const expected = eventSize ?? usual;

  for (const [index, entry] of [...entries, ...existing].entries()) {
    const team = reviewName(entry.name);
    if (team) teamNames.set(team, (teamNames.get(team) ?? 0) + 1);
    for (const player of entry.players) {
      const key = reviewName(player);
      if (!key) continue;
      const teams = playerTeams.get(key) ?? new Map<number, string>();
      teams.set(index, entry.name.trim());
      playerTeams.set(key, teams);
    }
  }

  const rows = entries.map((entry, index) => {
    const repeated = new Map<string, { player: string; other: string }>();
    for (const player of entry.players) {
      const key = reviewName(player);
      const other = [...(playerTeams.get(key) ?? [])].find(([teamIndex]) => teamIndex !== index);
      if (other) repeated.set(key, { player: player.trim(), other: other[1] });
    }
    return {
      count: sizes[index],
      size: expected !== null && sizes[index] !== expected,
      teamRepeated: (teamNames.get(reviewName(entry.name)) ?? 0) > 1,
      playersRepeated: [...repeated.values()],
    };
  });

  return { expected, fromEvent: eventSize !== null, rows, totalPlayers: sizes.reduce((total, count) => total + count, 0) };
}

/** The existing event composition can supply a total without checking any player categories. */
export function rosterEventSize(composition: unknown): number | null {
  if (!composition || typeof composition !== "object" || Array.isArray(composition)) return null;
  const counts = Object.values(composition);
  if (!counts.length || !counts.every((count) => Number.isInteger(count) && count > 0)) return null;
  return counts.reduce((total, count) => total + count, 0);
}
