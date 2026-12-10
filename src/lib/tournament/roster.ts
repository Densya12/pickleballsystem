import type { Dictionary } from "@/lib/i18n/dictionary";
/** D44/T1: explicit paste format, not a guessed CSV parser. No payment/arrival fields. */
export type RosterEntry = {
  name: string;
  players: string[];
  /** T8 batch 5 (RD-13): one category (or null, not set) per player, same order as players. Absent: none set. */
  categories?: (string | null)[];
};
export type RosterTeam = RosterEntry & { id: string };
export type RosterIssue = "name" | "players";
export type CheckedRow = { entry: RosterEntry; errors: RosterIssue[]; duplicate: boolean };

/**
 * With the event's categories, a player may end in "(Label)": "Ana Cruz (Beginner)".
 * Brackets that aren't one of the labels stay part of the name, as before T8.
 */
export function parseRoster(text: string, labels: readonly string[] = []): RosterEntry[] {
  if (!text.trim()) return [];
  return text.trim().split(/\r?\n/).map((line) => {
    const [name, ...cells] = line.split("|");
    const players: string[] = [];
    const categories: (string | null)[] = [];
    for (const cell of cells) {
      const match = /^(.*\S)\s*\(([^()]+)\)$/.exec(cell.trim());
      const label = match ? matchCategory(match[2], labels) : null;
      players.push(label && match ? match[1].trim() : cell.trim());
      categories.push(label);
    }
    return categories.some(Boolean) ? { name: name.trim(), players, categories } : { name: name.trim(), players };
  });
}

/** T8 batch 5: the event's categories (0–8 labels) and its optional rule ("Each team has…"). */
export type EventCategories = { labels: string[]; rule: Record<string, number> | null };
export const NO_CATEGORIES: EventCategories = { labels: [], rule: null };

/** The saved settings as the admin list returns them; anything malformed reads as none. */
export function eventCategories(labels: unknown, rule: unknown): EventCategories {
  const list = Array.isArray(labels) ? labels.filter((x): x is string => typeof x === "string") : [];
  const counts = rule && typeof rule === "object" && !Array.isArray(rule)
    ? Object.entries(rule).filter(([label, n]) => list.includes(label) && Number.isInteger(n) && (n as number) > 0) : [];
  return { labels: list, rule: counts.length ? Object.fromEntries(counts) as Record<string, number> : null };
}

/** One of the event's labels in any case and spacing, in the event's spelling; null when it isn't one. */
export function matchCategory(text: string | null | undefined, labels: readonly string[]): string | null {
  const key = (text ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  return key ? labels.find((label) => label.toLowerCase() === key) ?? null : null;
}

/** What the RPCs take: one category per player (padded or cut to the players), or none when all are unset. */
export function entryPayload(entry: RosterEntry): { name: string; players: string[]; categories?: (string | null)[] } {
  const players = entry.players.map((p) => p.trim());
  const categories = players.map((_, i) => entry.categories?.[i] ?? null);
  return categories.some(Boolean) ? { name: entry.name.trim(), players, categories } : { name: entry.name.trim(), players };
}

/** "Ana Cruz (Beginner) · Ben Reyes": the players with their categories, when set. */
export function playersText(entry: RosterEntry): string {
  return entry.players.map((player, i) => (entry.categories?.[i] ? `${player} (${entry.categories[i]})` : player)).join(" · ");
}

export type CompositionCheck = { counts: { label: string; count: number }[]; unset: number; rule: { label: string; count: number }[] };

/**
 * RD-13: a team that doesn't match the rule (warns only, never blocks). Null when it matches or
 * there is no rule. Blank player lines aren't players.
 */
export function compositionCheck(entry: RosterEntry, categories: EventCategories): CompositionCheck | null {
  if (!categories.rule) return null;
  const counts = new Map<string, number>();
  let unset = 0;
  entry.players.forEach((player, i) => {
    if (!player.trim()) return;
    const label = matchCategory(entry.categories?.[i], categories.labels);
    if (label) counts.set(label, (counts.get(label) ?? 0) + 1); else unset++;
  });
  const rule = categories.labels.filter((label) => categories.rule?.[label]).map((label) => ({ label, count: categories.rule![label] }));
  if (!unset && categories.labels.every((label) => (counts.get(label) ?? 0) === (categories.rule?.[label] ?? 0))) return null;
  return { counts: categories.labels.filter((label) => counts.get(label)).map((label) => ({ label, count: counts.get(label)! })), unset, rule };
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

/** "2 Intermediate, 4 Beginner — rule says 3 + 3" (RD-13), in the device's language. */
export function compositionText(check: CompositionCheck, m: Pick<Dictionary["tournamentTeams"], "compositionWarning" | "notSetCount">): string {
  const counts = [...check.counts.map(({ label, count }) => `${count} ${label}`), ...(check.unset ? [m.notSetCount(check.unset)] : [])];
  return m.compositionWarning(counts.join(", ") || "0", check.rule.map(({ count }) => count).join(" + "));
}
