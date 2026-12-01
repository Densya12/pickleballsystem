import { describe, expect, it } from "vitest";
import { checkRoster, parseRoster } from "./roster";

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
