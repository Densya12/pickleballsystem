import { presentPlayers } from "./attendance";
import type { DeskMatch, DeskState } from "./desk";
import type { RosterTeam } from "./roster";

export type OverviewNeed =
  | { kind: "scorer"; court: number }
  | { kind: "arrival"; team: string; name: string; here: number; total: number }
  | { kind: "call"; match: DeskMatch; minutes: number }
  | { kind: "review"; match: DeskMatch };

const minutesFrom = (now: number, date: string | null | undefined) => date ? Math.floor((now - Date.parse(date)) / 60_000) : NaN;

export function overviewNeeds(
  state: Pick<DeskState, "court_count" | "assignments" | "teams" | "fixtures">,
  roster: readonly RosterTeam[],
  now = Date.now(),
): OverviewNeed[] {
  const needs: { item: OverviewNeed; since: number }[] = [];
  function add(item: OverviewNeed, timestamp?: string | null) {
    const since = timestamp ? Date.parse(timestamp) : NaN;
    needs.push({ item, since: Number.isFinite(since) ? since : Infinity });
  }

  const open = state.fixtures.filter((match) => match.status !== "finished" && match.ineligible !== "withdrawn");
  const expected = new Set(open.flatMap((match) => [match.team_a, match.team_b]));
  const assigned = new Set(state.assignments.map(({ court }) => court));
  const playersByTeam = new Map(roster.map(({ id, players }) => [id, players]));
  if (open.length) {
    for (let court = 1; court <= (state.court_count ?? 0); court++) {
      if (!assigned.has(court)) add({ kind: "scorer", court });
    }
  }

  for (const team of state.teams) {
    const players = playersByTeam.get(team.id);
    if (!players?.length || !expected.has(team.id)) continue;
    const here = presentPlayers(team, players).length;
    if (here < players.length) {
      add({ kind: "arrival", team: team.id, name: team.name, here, total: players.length }, team.arrived);
    }
  }

  for (const match of state.fixtures) {
    const minutes = minutesFrom(now, match.called_at);
    if (match.status === "called" && minutes >= 10) add({ kind: "call", match, minutes }, match.called_at);
    if (match.needs_review) add({ kind: "review", match }, match.finished_at ?? match.started_at ?? match.called_at);
  }

  // Untimed items follow dated ones in their original order. The snapshot has no time for a missing assignment or absent team.
  return needs.sort((left, right) => left.since - right.since).map(({ item }) => item);
}
