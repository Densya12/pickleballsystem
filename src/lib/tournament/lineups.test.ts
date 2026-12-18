import { describe, expect, it } from "vitest";
import type { GameRule } from "./desk";
import {
  lineupGames,
  lineupWarnings,
  meetsRule,
  parseLineupPaste,
  pasteCells,
  playersInSeveralGames,
  readGame,
  shortNames,
  sideFor,
  sideText,
  type DeskLineups,
} from "./lineups";
import { boardLineup } from "./public-board/lineup";
import { cleanGameRules } from "./settings";

// The Kapatid Cup pattern: G1 Intermediate pair, G2 Beginner pair, G3 and G4 mixed, G5 DreamBreaker (whole team).
const RULES: GameRule[] = [
  { game: 1, name: "Intermediate Doubles", lineup: "pair", rule: { kind: "both", category: "Intermediate" } },
  { game: 2, lineup: "pair", rule: { kind: "both", category: "Beginner" } },
  { game: 3, lineup: "pair", rule: { kind: "mixed", categories: ["Intermediate", "Beginner"] } },
  { game: 4, lineup: "pair", rule: { kind: "mixed", categories: ["Intermediate", "Beginner"] } },
  { game: 5, name: "DreamBreaker", lineup: "team" },
];
const TEAMS = [
  { id: "t1", name: "Kapatid A", players: ["Juan Cruz", "Pedro Reyes", "Ana Santos", "Ben Lim", "Cy Tan", "Dee Go"] },
  { id: "t2", name: "Kapatid B", players: ["Ana Cruz", "Ana Reyes", "Bo Uy", "Cel Ong", "Dan Yu", "Eve Sy"] },
  { id: "t3", name: "Twins", players: ["Lee Chan", "lee  chan", "Max Po"] },
];
const parse = (text: string) => parseLineupPaste(text, TEAMS, RULES, 3);

describe("line-up settings", () => {
  it("lists the games with a line-up that a match can reach, with their rule", () => {
    expect(lineupGames(RULES, 3).map((g) => [g.game, g.kind])).toEqual([[1, "pair"], [2, "pair"], [3, "pair"], [4, "pair"], [5, "team"]]);
    expect(lineupGames(RULES, 2).map((g) => g.game)).toEqual([1, 2, 3]);
    expect(lineupGames([{ game: 1, name: "Opener" }], 2)).toEqual([]);
  });
  it("keeps lineup and a pair's rule when cleaning game rules; drops a rule on a non-pair", () => {
    expect(cleanGameRules([{ game: 2, lineup: "single", rule: { kind: "both", category: "A" } }, { game: 1, lineup: "pair", rule: { kind: "both", category: "A" } }]))
      .toEqual([{ game: 1, lineup: "pair", rule: { kind: "both", category: "A" } }, { game: 2, lineup: "single" }]);
  });
});

describe("paste: Team, Game, Players", () => {
  it("reads tab, comma (with quotes) and bar separated rows", () => {
    expect(pasteCells("Kapatid A\tG1\tJuan Cruz & Pedro Reyes")).toEqual(["Kapatid A", "G1", "Juan Cruz & Pedro Reyes"]);
    expect(pasteCells('"Kapatid, A", 1, "Juan Cruz & Pedro Reyes"')).toEqual(["Kapatid, A", "1", "Juan Cruz & Pedro Reyes"]);
    expect(pasteCells("Kapatid A | 1 | Juan Cruz | Pedro Reyes")).toEqual(["Kapatid A", "1", "Juan Cruz", "Pedro Reyes"]);
  });
  it("reads the game as 1, G1, Game 1, Laro 1 or its name", () => {
    for (const cell of ["1", "G1", "g 1", "Game 1", "laro 1", " intermediate  doubles "]) expect(readGame(cell, RULES)).toBe(1);
    expect(readGame("dreambreaker", RULES)).toBe(5);
    expect(readGame("Final", RULES)).toBeNull();
  });
  it("matches teams and players ignoring case and spacing, and keeps the order as positions", () => {
    const r = parse("team,game,players\nkapatid  a, G1, juan cruz & PEDRO  REYES\nKapatid A\tDreamBreaker\tDee Go, Cy Tan, Ben Lim, Ana Santos, Pedro Reyes, Juan Cruz");
    expect(r.errors).toEqual([]);
    expect(r.rows).toEqual([
      { line: 2, team: "t1", game: 1, players: [1, 2] },
      { line: 3, team: "t1", game: 5, players: [6, 5, 4, 3, 2, 1] },
    ]);
  });
  it("takes extra columns as players, any of & + / ; as separators, and ignores a trailing (Category)", () => {
    const r = parse("Kapatid B,2,Ana Cruz,Bo Uy\nKapatid B,3,Ana Reyes + Cel Ong\nKapatid B,4,Dan Yu (Intermediate) / Eve Sy (Beginner)");
    expect(r.errors).toEqual([]);
    expect(r.rows.map((x) => x.players)).toEqual([[1, 3], [2, 4], [5, 6]]);
  });
  it("lists every wrong row with its line number and why, and saves none of them", () => {
    const r = parse([
      "Kapatid A, G1, Juan Cruz & Pedro Reyes",
      "Kapatid Z, G1, Juan & Pedro",
      "Kapatid A, G9, Juan Cruz & Pedro Reyes",
      "Kapatid A, G2, Juan Cruz & Nobody",
      "Kapatid A, G3, Juan Cruz",
      "Kapatid A, G1, Ana Santos & Ben Lim",
      "Twins, G1, Lee Chan & Max Po",
      "Kapatid A, G1",
      "",
    ].join("\n"));
    expect(r.rows.map((x) => x.line)).toEqual([1]);
    expect(r.errors.map((e) => [e.line, e.code, e.detail])).toEqual([
      [2, "team", "Kapatid Z"],
      [3, "game", "G9"],
      [4, "player", "Nobody"],
      [5, "count", "2"],
      [6, "repeat", "1"],
      [7, "ambiguous", "Lee Chan"],
      [8, "columns", undefined],
    ]);
  });
  it("refuses a game with no line-up in Setup and a short whole-team order below two players", () => {
    const rules: GameRule[] = [{ game: 1, lineup: "pair" }, { game: 3, lineup: "team" }];
    const r = parseLineupPaste("Kapatid A, 2, Juan Cruz & Pedro Reyes\nKapatid A, 3, Juan Cruz", TEAMS, rules, 2);
    expect(r.errors.map((e) => e.code)).toEqual(["noLineup", "count"]);
    expect(parseLineupPaste("Kapatid A, 3, Juan Cruz & Pedro Reyes", TEAMS, rules, 2).errors).toEqual([]);
  });
  it("allows the same player twice in one game (a warning, not an error)", () => {
    expect(parse("Kapatid A, 1, Juan Cruz & juan cruz").rows[0].players).toEqual([1, 1]);
  });
  it("handles 32 teams × 5 games in one paste", () => {
    const teams = Array.from({ length: 32 }, (_, i) => ({ id: `id${i}`, name: `Team ${i + 1}`, players: ["A1", "A2", "B1", "B2", "C1", "C2"].map((p) => `${p} ${i}`) }));
    const text = teams.flatMap((t) => [1, 2, 3, 4].map((g) => `${t.name}\t${g}\t${t.players[0]} & ${t.players[g]}`).concat(`${t.name}\t5\t${t.players.join(" & ")}`)).join("\n");
    const r = parseLineupPaste(text, teams, RULES, 3);
    expect(r.errors).toEqual([]);
    expect(r.rows).toHaveLength(160);
  });
});

describe("warnings never block", () => {
  const lineups: DeskLineups = {
    locked_at: null, auto: false,
    teams: {
      t1: {
        players: TEAMS[0].players,
        categories: ["Intermediate", "Intermediate", "Beginner", "Beginner", "Intermediate", null],
        games: { "1": { p: [1, 2], c: false }, "2": { p: [3, 3], c: false }, "3": { p: [1, 3], c: false }, "4": { p: [1, 6], c: false }, "5": { p: [1, 2, 3], c: false } },
      },
    },
  };
  it("flags a missing game, a rule not met, a player twice and a short team order", () => {
    const w = lineupWarnings(lineups, lineupGames(RULES, 3), ["t1", "t2"]);
    expect(w.filter((x) => x.team === "t1").map((x) => [x.game, x.kind])).toEqual([[2, "twice"], [4, "rule"], [5, "short"]]);
    expect(w.filter((x) => x.team === "t2").map((x) => x.kind)).toEqual(["missing", "missing", "missing", "missing", "missing"]);
  });
  it("checks category rules in any order and any case", () => {
    expect(meetsRule({ kind: "mixed", categories: ["Intermediate", "Beginner"] }, ["beginner", "INTERMEDIATE"])).toBe(true);
    expect(meetsRule({ kind: "both", category: "Beginner" }, ["Beginner", null])).toBe(false);
  });
  it("notes (not warns) players in more than one pair game; the whole-team game doesn't count", () => {
    expect(playersInSeveralGames(lineups.teams.t1, lineupGames(RULES, 3))).toEqual([1, 3]);
  });
});

describe("showing a line-up", () => {
  const lineups: DeskLineups = { locked_at: "2026-12-20T07:00:00Z", auto: false, teams: { t1: { players: ["Juan Cruz", "Pedro Reyes"], present: [1], games: { "1": { p: [1, 2], c: true } } } } };
  it("gives names, who isn't checked in and changed after lock", () => {
    expect(sideFor(lineups, "t1", 1)).toEqual({ names: ["Juan Cruz", "Pedro Reyes"], positions: [1, 2], away: [false, true], changed: true });
    expect(sideFor(lineups, "t1", 2)).toBeNull();
  });
  it("shortens to first names, adding the last initial only when two first names match", () => {
    expect(shortNames(["Juan Cruz", "Pedro Reyes", "Ana Santos", "Ben"])).toEqual(["Juan", "Pedro", "Ana", "Ben"]);
    expect(shortNames(["Ana Cruz", "Ana Reyes", "Juan Cruz"])).toEqual(["Ana C.", "Ana R.", "Juan"]);
    expect(shortNames(["Ana Cruz", "Ana Cole"])).toEqual(["Ana Cruz", "Ana Cole"]);
    expect(shortNames(["Juan Cruz", "Juan Cruz"])).toEqual(["Juan", "Juan"]);
  });
  it("writes a pair with & and the whole team as a numbered order", () => {
    expect(sideText(["Juan", "Pedro"])).toBe("Juan & Pedro");
    expect(sideText(["Juan", "Pedro", "Ana"])).toBe("1 Juan · 2 Pedro · 3 Ana");
  });
  it("public board: short names across both teams, nothing without a line-up", () => {
    const m = { lineup: { game: 1, a: ["Juan Cruz", "Ana Reyes"], b: ["Ana Santos", "Ben Lim"] } } as Parameters<typeof boardLineup>[0];
    expect(boardLineup(m)).toEqual({ game: 1, team: false, a: "Juan & Ana\u00a0R.", b: "Ana\u00a0S. & Ben", places: { a: ["Juan", "Ana\u00a0R."], b: ["Ana\u00a0S.", "Ben"] } });
    expect(boardLineup({ lineup: { game: 5, a: ["A B", "C D", "E F"], b: null } } as Parameters<typeof boardLineup>[0])).toMatchObject({ game: 5, team: true, a: "1\u00a0A · 2\u00a0C · 3\u00a0E", b: null, places: { a: ["1\u00a0A", "2\u00a0C", "3\u00a0E"], b: [] } });
    expect(boardLineup(undefined)).toBeNull();
    // Words every player shares are dropped first (dummy rosters, "Ma." for everyone).
    expect(boardLineup({ lineup: { game: 1, a: ["Demo Player 01-1", "Demo Player 01-2"], b: ["Demo Player 02-1", "Demo Player 02-2"] } } as Parameters<typeof boardLineup>[0])?.a).toBe("Player\u00a001-1 & Player\u00a001-2");
  });
});
