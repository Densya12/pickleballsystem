import { describe, expect, it } from "vitest";
import type { OutboxItem } from "@/lib/outbox/rules";
import { blocker, callOrder, canActOnCourt, gameState, gamesWon, heldArrivals, maxGames, missingMatchTeams, resultLine, shownScore, suggestions, validResult, waitingToPlay } from "./courts";
import type { DeskMatch, DeskState, Rules } from "./desk";

const rules = { points: 11, margin: 2, games: 2, format: "side_out" };
let n = 0;
function match(a: string, b: string, extra: Partial<DeskMatch> = {}): DeskMatch {
  n += 1;
  return {
    id: `m${n}`, team_a: a, team_b: b, name_a: a.toUpperCase(), name_b: b.toUpperCase(), pool_number: 1, round_number: 1,
    status: "scheduled", court_number: null, score_revision: 0, games: [], scoring_rules: null, winner: null, finished_at: null, ineligible: null,
    ...extra,
  };
}
function desk(fixtures: DeskMatch[], extra: Partial<DeskState> = {}): DeskState {
  return {
    id: "e", name: "Event", revision: 1, admin: true, court_count: 3, rest: 600, points: 11, margin: 2, needed: 2, format: "side_out", confirmed: true,
    teams: ["n", "s", "e", "w", "x", "y"].map((id) => ({ id, name: id.toUpperCase(), arrived: "2026-12-05T08:00:00Z" })),
    assignments: [], fixtures, audit: [], ...extra,
  };
}
const action = (matchId: string, kind: string): OutboxItem =>
  ({ id: crypto.randomUUID(), sessionId: "k", kind: "tournament_score", createdAt: 0, label: kind, args: { match: matchId, revision: "1", kind, payload: "{}" } }) as OutboxItem;
const point = (matchId: string, side: "a" | "b", delta = 1, blocked?: string): OutboxItem =>
  ({ id: crypto.randomUUID(), sessionId: "k", kind: "tournament_score", createdAt: 0, label: "point", args: { match: matchId, revision: "1", kind: "point", payload: JSON.stringify({ side, delta }), ...(blocked ? { blocked } : {}) } }) as OutboxItem;

describe("suggestions (PD-2)", () => {
  it("gives each free court a different callable match, never sharing a team", () => {
    const first = match("n", "s");
    const sameTeam = match("n", "e");
    const third = match("e", "w");
    const blocked = match("x", "y", { ineligible: "arrival" });
    const result = suggestions(desk([first, sameTeam, blocked, third]));
    expect([...result.entries()].map(([court, m]) => [court, m.id])).toEqual([[1, first.id], [2, third.id]]);
  });
  it("skips a court that already has a match", () => {
    const playing = match("x", "y", { status: "playing", court_number: 1 });
    const next = match("n", "s");
    expect([...suggestions(desk([playing, next])).keys()]).toEqual([2]);
  });
});

describe("blocker: why a match waits, by team name", () => {
  it("targets only the absent participants of an arrival hold", () => {
    const held = match("n", "s", { ineligible: "arrival" });
    const state = desk([held]);
    state.teams[1].arrived = state.teams[2].arrived = null;
    expect(missingMatchTeams(state, held).map(({ id }) => id)).toEqual(["s"]);
    state.teams[0].arrived = null;
    expect(missingMatchTeams(state, held).map(({ id }) => id)).toEqual(["n", "s"]);
    expect(missingMatchTeams(state, { ...held, ineligible: "review" })).toEqual([]);
    expect(canActOnCourt(held)).toBe(false);
    expect(canActOnCourt({ ...held, ineligible: "rest" })).toBe(false);
    expect(canActOnCourt({ ...held, ineligible: null })).toBe(true);
    expect(canActOnCourt({ ...held, status: "called" })).toBe(true);
    expect(canActOnCourt({ ...held, status: "playing" })).toBe(false);
  });
  it("names the teams that haven't arrived", () => {
    const m = match("n", "s", { ineligible: "arrival" });
    const state = desk([m]);
    state.teams[1].arrived = null;
    expect(blocker(state, m)).toEqual({ kind: "arrival", names: ["S"] });
  });
  it("names the team on another court, and the court", () => {
    const busy = match("n", "e", { status: "called", court_number: 3 });
    const m = match("n", "s", { ineligible: "busy" });
    expect(blocker(desk([busy, m]), m)).toEqual({ kind: "busy", names: ["N"], court: 3 });
  });
  it("names both reserved teams without assigning them to the same court", () => {
    const north = match("n", "e", { status: "called", court_number: 1 });
    const south = match("s", "w", { status: "playing", court_number: 2 });
    const waiting = match("n", "s", { ineligible: "busy" });
    expect(blocker(desk([north, south, waiting]), waiting)).toEqual({ kind: "busy", names: ["N", "S"], court: null });
  });
  it("counts the rest minutes left from the team's last finish", () => {
    const now = Date.parse("2026-12-05T09:00:00Z");
    const done = match("n", "e", { status: "finished", finished_at: "2026-12-05T08:56:30Z", winner: "n" });
    const m = match("n", "s", { ineligible: "rest" });
    // 10 min rest from 8:56:30 ends at 9:06:30: 6.5 min left, shown as 7.
    expect(blocker(desk([done, m]), m, now)).toEqual({
      kind: "rest", names: ["N"], minutes: 7, releases: [{ name: "N", at: Date.parse("2026-12-05T09:06:30Z") }],
    });
  });
  it("is null for a callable match, and says the kind for the others", () => {
    expect(blocker(desk([]), match("n", "s"))).toBeNull();
    expect(blocker(desk([]), match("n", "s", { ineligible: "withdrawn" }))).toEqual({ kind: "withdrawn" });
  });
  it("orders callable matches first", () => {
    const waiting = match("x", "y", { ineligible: "arrival" });
    const ready = match("n", "s");
    expect(callOrder(desk([waiting, ready])).map((m) => m.id)).toEqual([ready.id, waiting.id]);
  });
});

describe("the desk's waiting list", () => {
  it("shows arrival holds first, then other holds and ready matches, with no repeated suggestions", () => {
    const ready = match("n", "s");
    const onCard = match("n", "e");
    const resting = match("s", "e", { ineligible: "rest" });
    const absent = match("x", "y", { ineligible: "arrival" });
    const withdrawn = match("n", "x", { ineligible: "withdrawn" });
    const started = match("w", "y", { status: "called" });
    expect(waitingToPlay(desk([ready, onCard, resting, absent, withdrawn, started]), [onCard]))
      .toEqual([absent, resting, ready]);
  });

  it("names both absent teams and counts every fixture they hold without counting finished matches", () => {
    const state = desk([
      match("n", "s", { ineligible: "arrival", pool_number: 3 }),
      match("s", "x", { ineligible: "arrival", pool_number: 3 }),
      match("n", "x", { status: "finished" }),
    ]);
    state.teams[0].arrived = state.teams[1].arrived = null;
    expect(heldArrivals(state)).toEqual([
      { id: "n", name: "N", pools: new Set([3]), matches: 1 },
      { id: "s", name: "S", pools: new Set([3]), matches: 2 },
    ]);
  });
});

describe("shownScore (PD-6)", () => {
  const playing = () => match("n", "s", { status: "playing", court_number: 1, games: [{ a: 3, b: 2 }], scoring_rules: rules });
  it("adds this device's unsent points and counts them per side", () => {
    const m = playing();
    const shown = shownScore(m, [point(m.id, "a"), point(m.id, "a"), point(m.id, "b"), point(m.id, "a", -1)]);
    expect(shown.games).toEqual([{ a: 4, b: 3 }]);
    expect(shown.unsent).toEqual({ a: 1, b: 1 });
    expect(shown.waiting).toBe(4);
  });
  it("shows only the saved score when a conflict stopped this match", () => {
    const m = playing();
    const shown = shownScore(m, [point(m.id, "a", 1, "score_stale"), point(m.id, "a")]);
    expect(shown.games).toEqual([{ a: 3, b: 2 }]);
    expect(shown.blocked).toBe(1);
  });
  it("T8: applies unsent Game over / Reopen taps to the game being played", () => {
    const m = match("n", "s", { status: "playing", court_number: 1, games: [{ a: 11, b: 9 }], scoring_rules: { ...rules, confirm_end: true } });
    expect(shownScore(m, [action(m.id, "end_game")]).games).toEqual([{ a: 11, b: 9, end: true }]);
    expect(shownScore(m, [action(m.id, "end_game"), action(m.id, "reopen_game"), point(m.id, "a")]).games).toEqual([{ a: 12, b: 9 }]);
    expect(shownScore(m, [action(m.id, "end_game"), action(m.id, "next")]).games).toEqual([{ a: 11, b: 9, end: true }, { a: 0, b: 0 }]);
  });
  it("ignores other matches' actions", () => {
    const m = playing();
    expect(shownScore(m, [point("other", "a")]).waiting).toBe(0);
  });
});

describe("games, game state and a valid final result", () => {
  it("counts games won and the most games a match can take", () => {
    expect(gamesWon([{ a: 11, b: 4 }, { a: 7, b: 11 }, { a: 5, b: 3 }], rules)).toEqual({ a: 1, b: 1 });
    expect(maxGames(rules)).toBe(3);
    expect(maxGames({ ...rules, games: 1 })).toBe(1);
  });
  it("knows a won game from a won match", () => {
    expect(gameState([{ a: 11, b: 9 }], rules)).toMatchObject({ gameWon: "a", matchWon: null, index: 1 });
    expect(gameState([{ a: 11, b: 9 }, { a: 12, b: 10 }], rules)).toMatchObject({ gameWon: "a", matchWon: "a", index: 2 });
    expect(gameState([{ a: 10, b: 10 }], rules).gameWon).toBeNull();
  });
  it("accepts only results that finish the match on the last game", () => {
    expect(validResult([{ a: 11, b: 3 }, { a: 11, b: 5 }], rules)).toBe(true);
    expect(validResult([{ a: 11, b: 3 }, { a: 11, b: 5 }, { a: 11, b: 0 }], rules)).toBe(false);
    expect(validResult([{ a: 11, b: 10 }, { a: 11, b: 5 }], rules)).toBe(false);
    expect(validResult([{ a: 11, b: 3 }], rules)).toBe(false);
    expect(validResult([{ a: 13, b: 3 }, { a: 11, b: 5 }], rules)).toBe(false);
  });
});

describe("T8: per-game rules and Game over?", () => {
  const bo3: Rules = { points: 11, margin: 2, games: 2, format: "side_out", per_game: [{ game: 2, name: "Mixed" }, { game: 3, name: "Deciding game", points: 21, confirm_end: true }] };
  it("names the game and waits for the scorer once a Game over? game reaches its target", () => {
    expect(gameState([{ a: 11, b: 3 }, { a: 3, b: 11 }], bo3)).toMatchObject({ name: "Mixed", gameWon: "b", confirmEnd: false, reached: null });
    const third = [{ a: 11, b: 3 }, { a: 3, b: 11 }, { a: 21, b: 19 }];
    expect(gameState(third, bo3)).toMatchObject({ name: "Deciding game", gameWon: null, matchWon: null, confirmEnd: true, reached: "a", ended: false });
    expect(gameState([...third.slice(0, 2), { a: 22, b: 19, end: true }], bo3)).toMatchObject({ gameWon: "a", matchWon: "a", ended: true, reached: null });
    expect(gameState([{ a: 11, b: 3 }, { a: 3, b: 11 }, { a: 11, b: 3 }], bo3)).toMatchObject({ reached: null, gameWon: null });
  });
  it("counts games with their own target", () => {
    expect(gamesWon([{ a: 11, b: 3 }, { a: 3, b: 11 }, { a: 21, b: 3, end: true }], bo3)).toEqual({ a: 2, b: 1 });
  });
  it("a correction may go past the target in a Game over? game, never in an auto-end one", () => {
    expect(validResult([{ a: 11, b: 3 }, { a: 3, b: 11 }, { a: 24, b: 21 }], bo3)).toBe(true);
    expect(validResult([{ a: 11, b: 3 }, { a: 3, b: 11 }, { a: 20, b: 18 }], bo3)).toBe(false);
    expect(validResult([{ a: 11, b: 3 }, { a: 3, b: 11 }, { a: 11, b: 3 }], bo3)).toBe(false);
    expect(validResult([{ a: 11, b: 3 }, { a: 5, b: 14 }, { a: 21, b: 3 }], bo3)).toBe(false);
  });
});

describe("resultLine (desk Latest results, Batch C P3-3)", () => {
  const words = { won: "Won", wonBy: { forfeit: "Won by forfeit", withdrawal: "Won by withdrawal", retirement: "Won by retirement" } };
  it("played: the games, then the winner", () => {
    const m = match("north", "south", { status: "finished", games: [{ a: 11, b: 4 }, { a: 11, b: 9 }] });
    expect(resultLine({ ...m, winner: m.team_a }, words)).toBe("11–4 · 11–9 · Won: NORTH");
  });
  it("decided at the desk: says how, with no stray separator", () => {
    const m = match("north", "south", { status: "finished", games: [] });
    expect(resultLine({ ...m, winner: m.team_b, administrative_kind: "forfeit" }, words)).toBe("Won by forfeit: SOUTH");
    expect(resultLine({ ...m, winner: m.team_a, administrative_kind: "withdrawal", games: [{ a: 5, b: 3 }] }, words)).toBe("5–3 · Won by withdrawal: NORTH");
  });
});
