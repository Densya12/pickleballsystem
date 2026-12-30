import { describe, expect, it } from "vitest";
import type { DeskMatch, DeskState } from "./desk";
import { overviewNeeds } from "./overview";

const date = (minute: number) => new Date(Date.UTC(2026, 0, 24, 8, minute)).toISOString();
const match = (changes: Partial<DeskMatch> = {}): DeskMatch => ({
  id: "match", team_a: "a", team_b: "b", name_a: "Dummy A", name_b: "Dummy B",
  pool_number: 1, round_number: 1, status: "scheduled", court_number: null,
  score_revision: 0, games: [], scoring_rules: null, winner: null, finished_at: null,
  ineligible: null, ...changes,
});
const roster = [
  { id: "a", name: "Dummy A", players: ["Player A1", "Player A2"] },
  { id: "b", name: "Dummy B", players: ["Player B1", "Player B2"] },
];
const state = (changes: Partial<Pick<DeskState, "court_count" | "assignments" | "teams" | "fixtures">> = {}) => ({
  court_count: 1,
  assignments: [{ court: 1, user: "scorer" }],
  teams: roster.map(({ id, name }) => ({ id, name, arrived: date(0) })),
  fixtures: [match()],
  ...changes,
});
const now = Date.parse(date(20));

describe("Overview Needs you", () => {
  it("lists each unassigned court while there are matches to play", () => {
    expect(overviewNeeds(state({ court_count: 3, assignments: [{ court: 2, user: "scorer" }] }), roster, now))
      .toEqual([{ kind: "scorer", court: 1 }, { kind: "scorer", court: 3 }]);
  });

  it("lists partial and absent teams once for open matches, including a team that blocks several fixtures", () => {
    const teams = [
      { id: "a", name: "Dummy A", arrived: date(0), present_players: [1] },
      { id: "b", name: "Dummy B", arrived: null },
    ];
    expect(overviewNeeds(state({ teams, fixtures: [match(), match({ id: "other" })] }), roster, now)).toEqual([
      { kind: "arrival", team: "a", name: "Dummy A", here: 1, total: 2 },
      { kind: "arrival", team: "b", name: "Dummy B", here: 0, total: 2 },
    ]);
    expect(overviewNeeds(state({ teams, fixtures: [match({ ineligible: "withdrawn" })] }), roster, now)).toEqual([]);
  });

  it("flags a match at ten minutes while it is still called", () => {
    const stalled = match({ status: "called", court_number: 1, called_at: date(10) });
    const fresh = match({ id: "fresh", status: "called", called_at: date(11) });
    const playing = match({ id: "playing", status: "playing", called_at: date(1) });
    const undated = match({ id: "undated", status: "called" });
    expect(overviewNeeds(state({ fixtures: [fresh, playing, undated, stalled] }), roster, now))
      .toEqual([{ kind: "call", match: stalled, minutes: 10 }]);
  });

  it("keeps a match flagged for review even when it is the only finished fixture", () => {
    const flagged = match({ status: "finished", needs_review: true, finished_at: date(5) });
    expect(overviewNeeds(state({ fixtures: [flagged], assignments: [] }), roster, now))
      .toEqual([{ kind: "review", match: flagged }]);
  });

  it("sorts dated issues oldest first, then keeps a stable order for untimed issues", () => {
    const teams = [
      { id: "a", name: "Dummy A", arrived: date(2), present_players: [1] },
      { id: "b", name: "Dummy B", arrived: null },
    ];
    const called = match({ status: "called", called_at: date(9) });
    const review = match({ id: "review", needs_review: true, finished_at: date(5) });
    const undated = match({ id: "undated", needs_review: true });
    expect(overviewNeeds(state({ teams, assignments: [], fixtures: [undated, called, review] }), roster, now).map((item) => item.kind))
      .toEqual(["arrival", "review", "call", "scorer", "arrival", "review"]);
  });

  it("has no issues when assigned courts and the teams are ready, or the tournament has finished", () => {
    expect(overviewNeeds(state(), roster, now)).toEqual([]);
    expect(overviewNeeds(state({ assignments: [], fixtures: [match({ status: "finished" })] }), roster, now)).toEqual([]);
  });
});
