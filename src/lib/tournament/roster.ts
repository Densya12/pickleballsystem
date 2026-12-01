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
