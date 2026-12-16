export const rosterPositions = (players: string[]) => players.map((_, index) => index + 1);

/** A historical team check-in represents the full roster. */
export function presentPlayers(team: { arrived: string | null; present_players?: number[] | null }, players: string[]) {
  return team.present_players ?? (team.arrived ? rosterPositions(players) : []);
}

export function attendanceState(present: number, total: number) {
  if (present === 0) return "absent";
  return present === total ? "complete" : "partial";
}

/** A snapshot of the card order. Updating live counts must not reorder the cards by itself. */
export function arrivalOrder<T extends { id: string; present: number[]; players: string[] }>(teams: T[]) {
  const rank = { partial: 0, absent: 1, complete: 2 } as const;
  return [...teams].sort((a, b) =>
    rank[attendanceState(a.present.length, a.players.length)] - rank[attendanceState(b.present.length, b.players.length)]
  ).map((team) => team.id);
}
