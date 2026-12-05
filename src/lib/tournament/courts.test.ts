import { describe, expect, it } from "vitest";
import type { OutboxItem } from "@/lib/outbox/rules";
import { blocker, callOrder, gameState, gamesWon, maxGames, shownScore, suggestions, validResult } from "./courts";
import type { DeskMatch, DeskState } from "./desk";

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
  it("counts the rest minutes left from the team's last finish", () => {
    const now = Date.parse("2026-12-05T09:00:00Z");
    const done = match("n", "e", { status: "finished", finished_at: "2026-12-05T08:56:30Z", winner: "n" });
    const m = match("n", "s", { ineligible: "rest" });
    // 10 min rest from 8:56:30 ends at 9:06:30: 6.5 min left, shown as 7.
    expect(blocker(desk([done, m]), m, now)).toEqual({ kind: "rest", names: ["N"], minutes: 7 });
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
  });
});
