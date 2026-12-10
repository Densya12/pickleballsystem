import { describe, expect, it } from "vitest";
import { checkRoster, parseRoster, rosterEventSize, rosterReview } from "./roster";

describe("D44 draft roster", () => {
  it("parses CRLF, Unicode, and squads without requiring two players", () => {
    expect(parseRoster("  Barangay Niño | Ana | Bea | Cai\r\nSolo | Dan  ")).toEqual([
      { name: "Barangay Niño", players: ["Ana", "Bea", "Cai"] }, { name: "Solo", players: ["Dan"] },
    ]);
  });
  it("does not silently discard internal blank rows or empty player columns", () => {
    const result = checkRoster(parseRoster("Good | Ana\n\nBad | Bea |"));
    expect(result.map((r) => r.errors)).toEqual([[], ["name", "players"], ["players"]]);
  });
  it("flags normalized names against saved teams and all rows, including repeated players", () => {
    const rows = checkRoster(parseRoster(" barangay a | Bea\nOther | ana\nThird | Dan | dan"), [{ name: "Barangay  A", players: ["Ana"] }]);
    expect(rows.map((r) => r.duplicate)).toEqual([true, true, true]);
    expect(rows.every((r) => !r.errors.length)).toBe(true);
  });
  it("preserves the row needing correction and validates limits", () => {
    const [row] = checkRoster([{ name: "x".repeat(121), players: ["x".repeat(101)] }]);
    expect(row.errors).toEqual(["name", "players"]);
    expect(checkRoster([{ name: "Squad", players: Array(65).fill("Ana") }])[0].errors).toEqual(["players"]);
    expect(parseRoster(" \n ")).toEqual([]);
  });
});

describe("D48 upload review", () => {
  it("names a cross-team player match across accents and counts blank cells as missing players", () => {
    const rows = parseRoster("Dummy North | Dummy Peña | \nDummy South | Dummy A | Dummy B\nDummy West | Dummy C | Dummy D");
    const review = rosterReview(rows, [{ name: "Dummy East", players: ["Dummy Pena"] }], null);
    expect(review).toMatchObject({ expected: 2, fromEvent: false, totalPlayers: 5 });
    expect(review.rows[0]).toMatchObject({
      count: 1, size: true, playersRepeated: [{ player: "Dummy Peña", other: "Dummy East" }],
    });
    expect(review.rows[1]).toMatchObject({ count: 2, size: false, playersRepeated: [] });
    expect(rows[0].players[0]).toBe("Dummy Peña");
  });

  it("uses the event's configured total without validating category composition", () => {
    const expected = rosterEventSize({ DummyA: 3, DummyB: 3 });
    expect(expected).toBe(6);
    expect(rosterEventSize(null)).toBeNull();
    expect(rosterEventSize({ DummyA: "3" })).toBeNull();
    expect(rosterReview(parseRoster("Dummy Team | A | B"), [], expected))
      .toMatchObject({ expected: 6, fromEvent: true, rows: [{ size: true }] });
  });

  it("flags team-name variants and compares only across teams for the advisory player check", () => {
    const rows = parseRoster("Niño Team | Dummy P | dummy p\nNino Team | Dummy R");
    expect(rosterReview(rows, [], null).rows).toMatchObject([
      { teamRepeated: true, playersRepeated: [] },
      { teamRepeated: true, playersRepeated: [] },
    ]);
    expect(checkRoster(rows).map((row) => row.duplicate)).toEqual([true, false]);
  });
});
