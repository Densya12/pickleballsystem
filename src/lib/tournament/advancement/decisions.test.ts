import { describe, expect, it } from "vitest";
import { affectedMatches, defaultMatch, forfeitSelection, knockoutClear, needsDecision, poolMatchesLeft } from "./decisions";
import { PRESET } from "./rules";
import type { AdvancementState, Standing, StandingPool } from "./types";

type Match = AdvancementState["matches"][number];

const row = (team: string, over: Partial<Standing> = {}): Standing => ({
  team, name: `Team ${team.toUpperCase()}`, played: 3, wins: 1, losses: 2, scored: 0, conceded: 0, difference: 0,
  games_won: 0, games_lost: 0, game_difference: 0, eligible: true, rank: 1, metrics: [], unresolved: false,
  decided_by: "", director_position: null, ...over,
});
const pool = (number: number, rows: Standing[], complete = true): StandingPool => ({ id: `p${number}`, number, rows, complete, basis: "" });
let n = 0;
const match = (poolNumber: number, over: Partial<Match> = {}): Match => ({
  id: `m${++n}`, team_a: "a", team_b: "b", name_a: "Team A", name_b: "Team B", pool_number: poolNumber, pool_id: `p${poolNumber}`,
  round_number: 1, status: "finished", court_number: null, score_revision: 1, games: [], scoring_rules: null, winner: "a",
  finished_at: null, ineligible: null, stage: "pool", ...over,
});
const state = (over: Partial<AdvancementState>): AdvancementState => ({
  id: "t", name: "Cup", revision: 1, token: "x", rules: PRESET, rules_confirmed: true,
  pools: [], qualifiers: [], qualification_issue: null, qualification_pending: false, bracket_confirmed: false, nodes: [],
  champion: null, matches: [], exceptions: [], audit: [], ...over,
});

it("prefills a forfeit only for an open event match and one of its participants", () => {
  const open = match(1, { status: "scheduled" });
  const finished = match(1);
  const matches = [open, finished];
  expect(forfeitSelection(matches, "b", open.id)).toEqual({ team: "b", match: open.id });
  expect(forfeitSelection(matches, "other", open.id)).toBeUndefined();
  expect(forfeitSelection(matches, ["a", "b"], open.id)).toBeUndefined();
  expect(forfeitSelection(matches, "b", finished.id)).toBeUndefined();
  expect(forfeitSelection(matches, "b", "other")).toBeUndefined();
});

describe("needsDecision (T1, TUX-05)", () => {
  it("is empty when every pool is settled", () => {
    const s = state({ pools: [pool(1, [row("a"), row("b")]), pool(2, [row("c"), row("d")])], matches: [match(1), match(2)] });
    expect(needsDecision(s, { left: true })).toEqual([]);
  });

  it("names each pool with a tie, pool A first, with the tied teams", () => {
    const s = state({ pools: [
      pool(3, [row("e", { unresolved: true }), row("f", { unresolved: true }), row("g")]),
      pool(1, [row("a", { unresolved: true }), row("b", { unresolved: true })]),
      pool(2, [row("c"), row("d")]),
    ] });
    expect(needsDecision(s)).toEqual([
      { kind: "tie", pool: 1, teams: ["Team A", "Team B"] },
      { kind: "tie", pool: 3, teams: ["Team E", "Team F"] },
    ]);
  });

  it("waits for a pool to finish before asking for its tie order", () => {
    const s = state({ pools: [pool(1, [row("a", { unresolved: true }), row("b", { unresolved: true })], false)] });
    expect(needsDecision(s)).toEqual([]);
  });

  it("lists matches left only when asked, named from the standings (advancement matches have no names), skipping a withdrawn team's unplayed match", () => {
    const s = state({
      pools: [pool(1, [row("a"), row("b")], false), pool(2, [row("c"), row("d")])],
      matches: [
        match(1, { status: "playing", team_a: "a", team_b: "b", name_a: undefined as unknown as string, name_b: undefined as unknown as string }),
        match(1, { status: "scheduled", ineligible: "withdrawn" }),
        match(2),
      ],
    });
    expect(poolMatchesLeft(s)).toBe(1);
    expect(needsDecision(s)).toEqual([]);
    expect(needsDecision(s, { left: true })).toEqual([{ kind: "left", pool: 1, count: 1, matches: [{ a: "Team A", b: "Team B" }] }]);
  });

  it("counts matches to review by pool, and knockout ones last", () => {
    const s = state({
      pools: [pool(1, [row("a"), row("b")]), pool(2, [row("c"), row("d")])],
      matches: [match(2, { needs_review: true }), match(2, { needs_review: true }), match(1, { stage: "final", needs_review: true, pool_id: null })],
    });
    expect(needsDecision(s)).toEqual([{ kind: "review", pool: 2, count: 2 }, { kind: "review", pool: null, count: 1 }]);
  });

  it("asks for replacements only in a complete pool with a withdrawn team, when the director picks", () => {
    const pools = [pool(1, [row("a", { eligible: false }), row("b")]), pool(2, [row("c"), row("d")])];
    const director = { ...PRESET, replacement: "director" as const };
    expect(needsDecision(state({ pools, rules: director, qualification_issue: "replacement_required" }))).toEqual([{ kind: "replacement", pool: 1 }]);
    expect(needsDecision(state({ pools, rules: director }))).toEqual([]);
  });

  it("puts unconfirmed knockout rules first; they alone don't hold back Confirm knockout", () => {
    const tied = [pool(1, [row("a", { unresolved: true }), row("b", { unresolved: true })])];
    const rulesOnly = needsDecision(state({ rules_confirmed: false, pools: [pool(1, [row("a"), row("b")])] }));
    expect(rulesOnly).toEqual([{ kind: "rules" }]);
    expect(knockoutClear(rulesOnly)).toBe(true);
    const withTie = needsDecision(state({ rules_confirmed: false, pools: tied }));
    expect(withTie.map((d) => d.kind)).toEqual(["rules", "tie"]);
    expect(knockoutClear(withTie)).toBe(false);
    expect(knockoutClear([])).toBe(true);
  });

  it("is empty once the knockout is confirmed", () => {
    const s = state({ bracket_confirmed: true, pools: [pool(1, [row("a", { unresolved: true }), row("b", { unresolved: true })])] });
    expect(needsDecision(s)).toEqual([]);
  });

  it("finds a match's pool by its number when it has no pool id", () => {
    const s = state({ pools: [pool(1, [row("a"), row("b")], false)], matches: [match(1, { pool_id: null, status: "scheduled" })] });
    expect(needsDecision(s, { left: true })).toMatchObject([{ kind: "left", pool: 1, count: 1 }]);
  });
});

describe("affected match (T1, TUX-06)", () => {
  const played1 = match(1, { id: "played1", team_a: "x", team_b: "y", round_number: 1 });
  const played2 = match(1, { id: "played2", team_a: "x", team_b: "z", round_number: 2 });
  const open = match(1, { id: "open", team_a: "w", team_b: "x", round_number: 3, status: "scheduled", winner: null });
  const other = match(1, { id: "other", team_a: "y", team_b: "z", status: "scheduled", winner: null });

  it("lists the team's unplayed match first and defaults to it, never a played one", () => {
    const list = affectedMatches([played1, played2, open, other], "x");
    expect(list.map((m) => m.id)).toEqual(["open", "played1", "played2"]);
    expect(defaultMatch(list)).toBe("open");
  });

  it("puts the match being played before a called one, and pool before knockout", () => {
    const called = match(1, { id: "called", team_a: "x", team_b: "q", status: "called", round_number: 1 });
    const playing = match(1, { id: "playing", team_a: "x", team_b: "r", status: "playing", round_number: 4 });
    const ko = match(1, { id: "ko", team_a: "x", team_b: "s", status: "scheduled", stage: "quarterfinal", round_number: 1 });
    expect(affectedMatches([ko, called, open, playing], "x").map((m) => m.id)).toEqual(["playing", "called", "open", "ko"]);
  });

  it("chooses nothing when every match of the team is played", () => {
    expect(defaultMatch(affectedMatches([played1, played2], "x"))).toBe("");
  });
});
