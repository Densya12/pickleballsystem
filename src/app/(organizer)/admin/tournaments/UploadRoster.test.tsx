import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Extracted, Grid } from "@/lib/tournament/upload/tabular";
import { TeamsScreen } from "./RosterEditor";
import { UploadRoster } from "./UploadRoster";
import { en } from "@/lib/i18n/dictionary";
import { importRosterAction, importUploadedRosterAction, saveCategoriesAction, saveTeamAction } from "./actions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./actions", () => ({ importUploadedRosterAction: vi.fn(async () => ({})), importRosterAction: vi.fn(async () => ({})), saveTeamAction: vi.fn(async () => ({})), removeTeamAction: vi.fn(async () => ({})), saveCategoriesAction: vi.fn(async () => ({})) }));

const grid = (rows: string[][], issues: Grid["rows"][number]["issues"] = []): Grid => ({ source: {}, rows: rows.map((cells, i) => ({ cells: cells.map((text) => ({ text })), source: { row: i + 1 }, issues })) });
/** A made-up master list, one player per row, the team merged down (blank below its first row). */
const byPlayer = grid([["No.", "Team", "Player", "Contact"], ["1", "North", "Ana", "0917"], ["2", "", "Ben", "0917"], ["3", "South", "Cara", ""], ["4", "", "Dan", ""]]);
let response: Extracted;
beforeEach(() => {
  response = { grids: [structuredClone(byPlayer)], loose: [] };
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => structuredClone(response) })));
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:local-source") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

async function upload(onSaved = vi.fn()) {
  render(<UploadRoster tournamentId="dummy" revision={1} teams={[]} onSaved={onSaved} />);
  fireEvent.change(screen.getByLabelText("Roster file"), { target: { files: [new File(["dummy"], "master.xlsx")] } });
  return await screen.findByRole("region", { name: "Check the columns" });
}

describe("Upload any list (T7 step 13)", () => {
  it("reads the file at once, shows the detected columns, and previews one line per team", async () => {
    const onSaved = vi.fn();
    const columns = await upload(onSaved);
    expect(within(columns).getByRole("radio", { name: /^One player/ })).toBeChecked();
    expect(within(columns).getByLabelText("Team column")).toHaveDisplayValue("Team (e.g. North)");
    expect(within(columns).getByRole("checkbox", { name: "Player (e.g. Ana)" })).toBeChecked();
    expect(within(columns).getByText("Not used: No., Contact")).toBeInTheDocument();
    fireEvent.click(within(columns).getByRole("button", { name: "Preview teams" }));
    const preview = await screen.findByRole("form", { name: "Check the teams" });
    expect(within(preview).getByRole("status")).toHaveTextContent("2 of 2 look right");
    // No problems: one line each, with Edit; no fields.
    fireEvent.click(within(preview).getByText("Other teams", { exact: true }));
    expect(within(preview).getByRole("listitem", { name: "North" })).toHaveTextContent("Ana · Ben");
    expect(within(preview).queryByLabelText("Team or barangay name")).not.toBeInTheDocument();
    fireEvent.click(within(preview).getByRole("button", { name: "Save 2 teams" }));
    await waitFor(() => expect(importUploadedRosterAction).toHaveBeenCalledWith("dummy", 1, [
      expect.objectContaining({ entry: { name: "North", players: ["Ana", "Ben"] } }), expect.objectContaining({ entry: { name: "South", players: ["Cara", "Dan"] } }),
    ], false));
    expect(onSaved).toHaveBeenCalledWith(2);
  });

  it("changing the mapping drops the preview; one team per row then shows the blank team as a problem row", async () => {
    const columns = await upload();
    fireEvent.click(within(columns).getByRole("button", { name: "Preview teams" }));
    await screen.findByRole("form", { name: "Check the teams" });
    fireEvent.click(within(columns).getByRole("radio", { name: /^One team/ }));
    expect(screen.queryByRole("form", { name: "Check the teams" })).not.toBeInTheDocument();
    fireEvent.click(within(columns).getByRole("button", { name: "Preview teams" }));
    const preview = await screen.findByRole("form", { name: "Check the teams" });
    expect(within(preview).getByRole("status")).toHaveTextContent("2 of 4 look right");
    expect(within(preview).getByRole("region", { name: "Needs a look · 2" })).toBeInTheDocument();
    fireEvent.click(within(preview).getByRole("button", { name: "Fix Row 2" }));
    expect(within(preview).getByLabelText("Team or barangay name")).toBeInTheDocument();
  });

  it("T7-QA-02: unfamiliar headings: the switch is off, row 1 is shown as a team; turning it on drops that row", async () => {
    // The CSV from Codex's QA report: none of these headings is a known word.
    response = { grids: [grid([["Delegation", "Starter One", "Starter Two"], ["QA Odd A", "Dummy A1", "Dummy A2"], ["QA Odd B", "Dummy B1", "Dummy B2"]])], loose: [] };
    const columns = await upload();
    const headings = within(columns).getByRole("switch", { name: "First row is column headings" });
    expect(headings).not.toBeChecked();
    expect(within(columns).getByText("Row 1 will be a team: Delegation · Starter One · Starter Two")).toBeInTheDocument();
    fireEvent.click(within(columns).getByRole("button", { name: "Preview teams" }));
    expect(within(await screen.findByRole("form", { name: "Check the teams" })).getAllByRole("status")[0]).toHaveTextContent("3 of 3 look right");
    fireEvent.click(headings);
    expect(headings).toBeChecked();
    expect(screen.queryByRole("form", { name: "Check the teams" })).not.toBeInTheDocument();
    expect(within(columns).getByText("Row 1 is read as headings: Delegation · Starter One · Starter Two")).toBeInTheDocument();
    expect(within(columns).getByLabelText("Team column")).toHaveDisplayValue("Delegation (e.g. QA Odd A)");
    fireEvent.click(within(columns).getByRole("button", { name: "Preview teams" }));
    const preview = await screen.findByRole("form", { name: "Check the teams" });
    expect(within(preview).getAllByRole("status")[0]).toHaveTextContent("2 of 2 look right");
    expect(within(preview).queryByRole("listitem", { name: "Delegation" })).not.toBeInTheDocument();
  });

  it("detected headings preset the switch on; no row-1 line is needed", async () => {
    const columns = await upload();
    expect(within(columns).getByRole("switch", { name: "First row is column headings" })).toBeChecked();
    expect(within(columns).queryByText(/^Row 1 /)).not.toBeInTheDocument();
  });

  it("needs a player column before the preview", async () => {
    const columns = await upload();
    fireEvent.click(within(columns).getByRole("checkbox", { name: "Player (e.g. Ana)" }));
    fireEvent.click(within(columns).getByRole("button", { name: "Preview teams" }));
    expect(within(columns).getByText("Choose at least one player column.")).toBeInTheDocument();
  });

  it("Save stays enabled; pressing it with rows to check says so and saves nothing (PD-15)", async () => {
    response = { grids: [grid([["Team", "Player 1", "Player 2"], ["Niño", "José", "Zoë"]], ["pdfLayout"])], loose: [] };
    const columns = await upload();
    fireEvent.click(within(columns).getByRole("button", { name: "Preview teams" }));
    const preview = await screen.findByRole("form", { name: "Check the teams" });
    const save = within(preview).getByRole("button", { name: "Save 1 team" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(await within(preview).findByText("Review every marked extraction issue before saving.")).toBeInTheDocument();
    expect(importUploadedRosterAction).not.toHaveBeenCalled();
    const row = within(preview).getByRole("listitem", { name: "Niño" });
    fireEvent.click(within(row).getByRole("checkbox"));
    // Any edit clears the ticks again.
    fireEvent.change(within(row).getByLabelText("Team or barangay name"), { target: { value: "Niño 2" } });
    expect(within(preview).getByRole("listitem", { name: "Niño 2" }).querySelector("input[type=checkbox]")).not.toBeChecked();
  });

  it("choosing another file clears the preview and releases the old comparison link", async () => {
    await upload();
    fireEvent.change(screen.getByLabelText("Roster file"), { target: { files: [new File(["new"], "replacement.csv")] } });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:local-source");
    expect(importUploadedRosterAction).not.toHaveBeenCalled();
  });
});

describe("Teams page (pattern C)", () => {
  it("Add one team shows no errors before Save; Save stays enabled and then marks the fields", async () => {
    render(<TeamsScreen tournamentId="dummy" revision={1} teams={[]} />);
    expect(screen.getByRole("tab", { name: "Upload" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: "Add team" }));
    const form = screen.getByRole("form", { name: "Add one team" });
    expect(within(form).queryByText("Enter a name of 1–120 characters.")).not.toBeInTheDocument();
    const save = within(form).getByRole("button", { name: "Save team" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(await within(form).findByText("Enter a name of 1–120 characters.")).toBeInTheDocument();
    expect(within(form).getByLabelText("Team or barangay name")).toHaveAttribute("aria-invalid", "true");
    expect(saveTeamAction).not.toHaveBeenCalled();
    fireEvent.change(within(form).getByLabelText("Team or barangay name"), { target: { value: "North" } });
    fireEvent.change(within(form).getByLabelText("Player names"), { target: { value: "Ana\nBen" } });
    fireEvent.click(save);
    await waitFor(() => expect(saveTeamAction).toHaveBeenCalledWith("dummy", 1, { name: "North", players: ["Ana", "Ben"] }, undefined));
  });

  it("a possible duplicate needs the tick, asked for only after Save", async () => {
    render(<TeamsScreen tournamentId="dummy" revision={1} teams={[{ id: "t1", name: "North", players: ["Ana"] }]} />);
    fireEvent.click(screen.getByRole("tab", { name: "Add team" }));
    const form = screen.getByRole("form", { name: "Add one team" });
    fireEvent.change(within(form).getByLabelText("Team or barangay name"), { target: { value: "north" } });
    fireEvent.change(within(form).getByLabelText("Player names"), { target: { value: "Zed" } });
    expect(within(form).queryByText("Tick the box to keep the possible duplicate.")).not.toBeInTheDocument();
    fireEvent.click(within(form).getByRole("button", { name: "Save team" }));
    expect(await within(form).findByText("Tick the box to keep the possible duplicate.")).toBeInTheDocument();
    expect(saveTeamAction).not.toHaveBeenCalled();
  });

  it("Paste a list previews with the same summary and saves through the paste import", async () => {
    render(<TeamsScreen tournamentId="dummy" revision={1} teams={[]} />);
    fireEvent.click(screen.getByRole("tab", { name: "Paste" }));
    fireEvent.change(screen.getByLabelText("Roster text"), { target: { value: "North | Ana | Ben\nSouth | Cara" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview roster" }));
    const preview = screen.getByRole("form", { name: "Check the teams" });
    expect(within(preview).getByRole("status")).toHaveTextContent("2 teams · 3 players · 0 problems");
    fireEvent.click(within(preview).getByRole("button", { name: "Save 2 teams" }));
    await waitFor(() => expect(importRosterAction).toHaveBeenCalledWith("dummy", 1, [{ name: "North", players: ["Ana", "Ben"] }, { name: "South", players: ["Cara"] }]));
  });

  /*
   * fix-categories-upload: the action returns before the refreshed page (new categories, new
   * revision) and the editor remounts on that revision. Adding teams waits for it, in words; "saved"
   * shows only then; a file chosen after it is read with the categories and saved on the new revision.
   */
  it("save categories, then choose a file, then upload: adding teams waits for the new revision, and nothing is dropped", async () => {
    const m = en.tournamentTeams;
    let finish!: (result: { error?: string }) => void;
    vi.mocked(saveCategoriesAction).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const { rerender } = render(<TeamsScreen tournamentId="dummy" revision={1} teams={[]} />);
    const categories = screen.getByRole("form", { name: m.categoriesTitle });
    fireEvent.click(within(categories).getByRole("button", { name: m.quickAdd("Beginner") }));
    fireEvent.click(within(categories).getByRole("button", { name: m.saveCategories }));
    expect(screen.getByLabelText("Roster file")).toBeDisabled();
    expect(screen.getByText(m.categoriesSaving)).toBeInTheDocument();
    expect(within(categories).getByRole("button", { name: en.common.saving })).toBeDisabled();

    // The action is done, the page isn't: still locked, and not "saved" yet.
    await act(async () => finish({}));
    expect(screen.getByLabelText("Roster file")).toBeDisabled();
    expect(screen.queryByText(m.categoriesSaved)).not.toBeInTheDocument();

    // The refreshed page lands: unlocked, and now it says saved.
    rerender(<TeamsScreen tournamentId="dummy" revision={2} teams={[]} categories={{ labels: ["Beginner"], rule: null }} />);
    expect(screen.getByLabelText("Roster file")).toBeEnabled();
    expect(screen.queryByText(m.categoriesSaving)).not.toBeInTheDocument();
    expect(screen.getByText(m.categoriesSaved)).toBeInTheDocument();

    response = { grids: [grid([["Team", "Player", "Category"], ["North", "Ana", "Beginner"], ["South", "Ben", "beginner"]])], loose: [] };
    fireEvent.change(screen.getByLabelText("Roster file"), { target: { files: [new File(["dummy"], "squads.csv")] } });
    const columns = await screen.findByRole("region", { name: m.columnsTitle });
    expect(within(columns).getByLabelText(m.categoryColumn)).toHaveValue("2");
    fireEvent.click(within(columns).getByRole("button", { name: m.previewTeams }));
    const preview = await screen.findByRole("form", { name: m.previewTitle });
    fireEvent.click(within(preview).getByRole("button", { name: m.save(2) }));
    await waitFor(() => expect(importUploadedRosterAction).toHaveBeenCalledWith("dummy", 2,
      [expect.objectContaining({ entry: { name: "North", players: ["Ana"], categories: ["Beginner"] } }),
        expect.objectContaining({ entry: { name: "South", players: ["Ben"], categories: ["Beginner"] } })], expect.anything()));
  });

  it("a refused categories save unlocks adding teams at once and says why", async () => {
    vi.mocked(saveCategoriesAction).mockResolvedValueOnce({ error: "Dummy refusal." });
    render(<TeamsScreen tournamentId="dummy" revision={1} teams={[]} />);
    const categories = screen.getByRole("form", { name: en.tournamentTeams.categoriesTitle });
    fireEvent.click(within(categories).getByRole("button", { name: en.tournamentTeams.saveCategories }));
    expect(await within(categories).findByText("Dummy refusal.")).toBeInTheDocument();
    expect(screen.getByLabelText("Roster file")).toBeEnabled();
    expect(screen.queryByText(en.tournamentTeams.categoriesSaving)).not.toBeInTheDocument();
  });
});
