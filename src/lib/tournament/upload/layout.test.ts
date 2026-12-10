// @vitest-environment node
import { describe, expect, it } from "vitest";
import { strToU8 } from "fflate";
import { extractRoster, extractSource } from "./extract";
import { csvByPlayerFixture, csvByTeamFixture, excelByPlayerFixture, wordFixture } from "./fixtures";
import { applyMapping, columns, detectMapping, firstRow, withHeader } from "./layout";
import type { Grid } from "./tabular";
import { reviewError } from "./types";

/** A table from plain rows of text. */
const grid = (rows: string[][]): Grid => ({ source: {}, rows: rows.map((cells, i) => ({ cells: cells.map((text) => ({ text })), source: { row: i + 1 } })) });

describe("detectMapping (T7 step 13): any organizer's list", () => {
  it("one team per row, with the organizer's own headings and columns that aren't names", () => {
    const g = grid([["#", "Barangay", "Captain", "Partner", "Category", "Paid"], ["1", "Dummy 1", "Carla", "Dan", "Open", "Yes"]]);
    expect(detectMapping(g)).toEqual({ header: 0, team: 1, players: [2, 3], layout: "teams" });
    expect(applyMapping(g, detectMapping(g)).map((r) => r.entry)).toEqual([{ name: "Dummy 1", players: ["Carla", "Dan"] }]);
  });

  it("one player per row: a blank team cell continues the team above (merged cells)", () => {
    const g = grid([["No.", "Team", "Player", "Contact No."], ["1", "North", "Ana", "0917"], ["2", "", "Ben", "0917"], ["3", "South", "Cara", ""], ["4", "", "Dan", ""]]);
    const m = detectMapping(g);
    expect(m).toEqual({ header: 0, team: 1, players: [2], layout: "players" });
    expect(applyMapping(g, m).map((r) => r.entry)).toEqual([{ name: "North", players: ["Ana", "Ben"] }, { name: "South", players: ["Cara", "Dan"] }]);
  });

  it("one player per row with the team on every row joins First and Last name, and gathers a team listed twice", () => {
    const g = grid([["Team Name", "First Name", "Last Name", "Email"], ["Club 1", "Ella", "Cruz", "e@example.com"], ["Club 2", "Fred", "Lim", ""], ["club 1", "Gus", "Tan", ""]]);
    const m = detectMapping(g);
    expect(m).toEqual({ header: 0, team: 0, players: [1, 2], layout: "players" });
    const rows = applyMapping(g, m);
    expect(rows.map((r) => r.entry)).toEqual([{ name: "Club 1", players: ["Ella Cruz", "Gus Tan"] }, { name: "Club 2", players: ["Fred Lim"] }]);
    expect(rows[0].original.split("\n")).toHaveLength(2);
  });

  it("a title above the header is skipped; numbered Player columns keep their order", () => {
    const g = grid([["DUMMY CUP"], [], ["Player 2", "Team / Barangay", "Player 1"], ["Bea", "North", "Ana"]]);
    const m = detectMapping(g);
    expect(m).toMatchObject({ header: 2, team: 1, players: [2, 0], layout: "teams" });
    expect(applyMapping(g, m)[0].entry).toEqual({ name: "North", players: ["Ana", "Bea"] });
  });

  it("no header row: a numbering column is skipped, then team and players", () => {
    const g = grid([["1", "North", "Ana", "Bea"], ["2", "South", "Cara", "Dan"]]);
    expect(detectMapping(g)).toEqual({ header: null, team: 1, players: [2, 3], layout: "teams" });
  });

  it("the organizer can change the mapping; the preview follows it", () => {
    const g = grid([["Team", "Player", "Partner"], ["North", "Ana", "Bea"], ["", "Cara", "Dan"]]);
    const asTeams = applyMapping(g, { header: 0, team: 0, players: [1, 2], layout: "teams" });
    expect(asTeams.map((r) => r.entry)).toEqual([{ name: "North", players: ["Ana", "Bea"] }, { name: "", players: ["Cara", "Dan"] }]);
    const asPlayers = applyMapping(g, { header: 0, team: 0, players: [1], layout: "players" });
    expect(asPlayers.map((r) => r.entry)).toEqual([{ name: "North", players: ["Ana", "Cara"] }]);
  });

  it("names a player with no team above it as a row to fix, never inventing a team", () => {
    const rows = applyMapping(grid([["Team", "Player"], ["", "Ana"], ["North", "Ben"]]), { header: 0, team: 0, players: [1], layout: "players" });
    expect(rows[0]).toMatchObject({ entry: { name: "", players: ["Ana"] }, issues: ["layout"] });
    expect(reviewError(rows, [], false)).toBe("invalid");
  });

  it("lists columns by heading (or letter when there's none) with a sample value", () => {
    expect(columns(grid([["Team", "", "Player"], ["North", "x", "Ana"]]), 0)).toEqual([
      { index: 0, label: "Team", sample: "North" }, { index: 1, label: "B", sample: "x" }, { index: 2, label: "Player", sample: "Ana" },
    ]);
  });
});

describe("T7-QA-02: the \"First row is column headings\" switch", () => {
  // The CSV from Codex's QA report (docs/qa/tournament/QA-EVIDENCE-2026-12-05/odd-header.csv): unfamiliar headings.
  const odd = "Delegation,Starter One,Starter Two\nQA Odd A,Dummy A1,Dummy A2\nQA Odd B,Dummy B1,Dummy B2\n";

  it("unfamiliar headings aren't detected, so row 1 would be a team until the switch is turned on", async () => {
    const { grids } = await extractSource("odd-header.csv", strToU8(odd));
    const g = grids[0];
    const detected = detectMapping(g);
    expect(detected).toEqual({ header: null, team: 0, players: [1, 2], layout: "teams" });
    expect(applyMapping(g, detected).map((r) => r.entry.name)).toEqual(["Delegation", "QA Odd A", "QA Odd B"]);
    const on = withHeader(g, detected, true, detected.header);
    expect(on).toEqual({ header: 0, team: 0, players: [1, 2], layout: "teams" });
    expect(columns(g, on.header).map((c) => c.label)).toEqual(["Delegation", "Starter One", "Starter Two"]);
    expect(applyMapping(g, on).map((r) => r.entry)).toEqual([
      { name: "QA Odd A", players: ["Dummy A1", "Dummy A2"] },
      { name: "QA Odd B", players: ["Dummy B1", "Dummy B2"] },
    ]);
    expect(withHeader(g, on, false, detected.header)).toEqual(detected);
  });

  it("turning it back on uses the detected heading row (below a title), and the first non-empty row otherwise", () => {
    const titled = grid([["DUMMY CUP"], [], ["Team", "Player 1"], ["North", "Ana"]]);
    const m = detectMapping(titled);
    expect(m.header).toBe(2);
    const off = withHeader(titled, m, false, m.header);
    expect(off.header).toBeNull();
    expect(withHeader(titled, off, true, m.header).header).toBe(2);
    expect(firstRow(grid([[], ["", ""], ["A", "B"]]))).toBe(2);
  });
});

describe("made-up master lists, both layouts (fake names)", () => {
  it("Excel, one player per row with merged team cells, a title and a contact column: 16 teams of 2", async () => {
    const rows = await extractRoster("master.xlsx", await excelByPlayerFixture());
    expect(rows).toHaveLength(16);
    expect(rows[0]).toMatchObject({ entry: { name: "Brgy. Dummy 1", players: ["Ana Dummy 1", "Ben Dummy 1"] }, source: { sheet: "Master list", row: 4 } });
    expect(rows.every((r) => !r.issues.length)).toBe(true);
    expect(reviewError(rows, [], false)).toBeNull();
  });
  it("CSV, one team per row with Barangay / Captain / Partner headings", async () => {
    const rows = await extractRoster("list.csv", csvByTeamFixture());
    expect(rows).toHaveLength(8);
    expect(rows[7].entry).toEqual({ name: "Dummy Team 8", players: ["Carla Dummy 8", "Dan Dummy 8"] });
    expect(reviewError(rows, [], false)).toBeNull();
  });
  it("CSV, one player per row with First and Last name columns", async () => {
    const { grids } = await extractSource("list.csv", csvByPlayerFixture());
    const m = detectMapping(grids[0]);
    expect(m.layout).toBe("players");
    expect(applyMapping(grids[0], m)[0].entry).toEqual({ name: "Dummy Club 1", players: ["Ella Dummy1", "Fred Dummy1"] });
  });
  it("Word tables come back as one table each, and paragraphs stay loose text to check", async () => {
    expect((await extractSource("a.docx", wordFixture())).grids).toHaveLength(1);
    expect((await extractSource("a.docx", wordFixture(true))).loose[0].issues).toEqual(["unstructured"]);
  });
  it("a list of names only, one per row with no team, can't be guessed: it errors as empty, never invents teams", async () => {
    await expect(extractRoster("a.csv", strToU8("Player\n"))).rejects.toMatchObject({ code: "empty" });
  });
});

describe("T8 batch 5: the optional Category column", () => {
  it("is only looked for when the event has categories", () => {
    const g = grid([["Team", "Player", "Level"], ["North", "Ana", "Beginner"], ["", "Ben", "intermediate"], ["South", "Cara", ""]]);
    expect(detectMapping(g).category).toBeUndefined();
    const m = detectMapping(g, { category: true });
    expect(m).toEqual({ header: 0, team: 0, players: [1], category: 2, layout: "players" });
    expect(applyMapping(g, m).map((r) => r.entry)).toEqual([
      { name: "North", players: ["Ana", "Ben"], categories: ["Beginner", "intermediate"] },
      { name: "South", players: ["Cara"], categories: [null] },
    ]);
  });

  it("one team per row: one category per player, in player order", () => {
    const g = grid([["Team", "Player 1", "Player 2", "Category"], ["North", "Ana", "Ben", "Beginner, Intermediate"]]);
    const m = detectMapping(g, { category: true });
    expect(m.category).toBe(3);
    expect(applyMapping(g, m)[0].entry).toEqual({ name: "North", players: ["Ana", "Ben"], categories: ["Beginner", "Intermediate"] });
  });
});
