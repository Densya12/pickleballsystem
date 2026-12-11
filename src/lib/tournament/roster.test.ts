import { describe, expect, it } from "vitest";
import { checkRoster, compositionCheck, compositionText, entryPayload, eventCategories, matchCategory, parseRoster, playersText, rosterEventSize, rosterReview } from "./roster";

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

describe("T8 batch 5: player categories (RD-13)", () => {
  const categories = { labels: ["Intermediate", "Beginner"], rule: { Intermediate: 3, Beginner: 3 } };
  const m = {
    compositionWarning: (counts: string, rule: string) => `${counts} — rule says ${rule}`,
    notSetCount: (n: number) => `${n} not set`,
  };

  it("paste: a known label in brackets becomes the player's category; other brackets stay in the name", () => {
    expect(parseRoster("Dummy A | Ana Cruz (beginner) | Ben (Jr.) | Cai (Intermediate)", categories.labels)).toEqual([
      { name: "Dummy A", players: ["Ana Cruz", "Ben (Jr.)", "Cai"], categories: ["Beginner", null, "Intermediate"] },
    ]);
    expect(parseRoster("Dummy B | Ana (Beginner)")).toEqual([{ name: "Dummy B", players: ["Ana (Beginner)"] }]);
  });

  it("matches labels in any case and spacing, in the event's spelling", () => {
    expect(matchCategory("  INTERMEDIATE ", categories.labels)).toBe("Intermediate");
    expect(matchCategory("Advanced", categories.labels)).toBeNull();
    expect(matchCategory("", categories.labels)).toBeNull();
  });

  it("reads the saved settings and ignores anything malformed", () => {
    expect(eventCategories(["A", "B"], { A: 2, B: 0, C: 1 })).toEqual({ labels: ["A", "B"], rule: { A: 2 } });
    expect(eventCategories(null, null)).toEqual({ labels: [], rule: null });
  });

  it("warns in words when a team breaks the rule, never when it matches", () => {
    const team = { name: "Dummy", players: ["P1", "P2", "P3", "P4", "P5", "P6"], categories: ["Intermediate", "Intermediate", "Beginner", "Beginner", "Beginner", "Beginner"] };
    const check = compositionCheck(team, categories);
    expect(check && compositionText(check, m)).toBe("2 Intermediate, 4 Beginner — rule says 3 + 3");
    expect(compositionCheck({ ...team, categories: ["Intermediate", "Intermediate", "Intermediate", "Beginner", "Beginner", "Beginner"] }, categories)).toBeNull();
    const unset = compositionCheck({ ...team, categories: undefined }, categories);
    expect(unset && compositionText(unset, m)).toBe("6 not set — rule says 3 + 3");
    expect(compositionCheck(team, { ...categories, rule: null })).toBeNull();
  });

  it("sends one category per player, or none", () => {
    expect(entryPayload({ name: " Dummy ", players: [" A ", "B"], categories: ["Beginner"] })).toEqual({ name: "Dummy", players: ["A", "B"], categories: ["Beginner", null] });
    expect(entryPayload({ name: "Dummy", players: ["A"], categories: [null] })).toEqual({ name: "Dummy", players: ["A"] });
    expect(playersText({ name: "Dummy", players: ["A", "B"], categories: ["Beginner", null] })).toBe("A (Beginner) · B");
  });
});
