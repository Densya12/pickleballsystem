import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NO_CATEGORIES } from "@/lib/tournament/roster";
import { CategoriesForm } from "./CategoryFields";
import { saveCategoriesAction } from "./actions";

vi.mock("./actions", () => ({ saveCategoriesAction: vi.fn(async () => ({})) }));

beforeEach(() => vi.clearAllMocks());

const form = () => screen.getByRole("form", { name: "Player categories" });
const labels = () => within(form()).queryAllByRole("textbox").map((box) => (box as HTMLInputElement).value);

describe("Player categories › Quick add (polish batch A)", () => {
  it("Beginner, Intermediate and Advanced each add their label in one tap, then show as added", () => {
    render(<CategoriesForm tournamentId="event" revision={1} categories={NO_CATEGORIES} onSaved={vi.fn()} />);
    const quick = within(form()).getByRole("group", { name: "Quick add" });
    expect(within(quick).getAllByRole("button").map((b) => b.textContent)).toEqual(["Beginner", "Intermediate", "Advanced"]);

    fireEvent.click(within(quick).getByRole("button", { name: "Add Intermediate" }));
    fireEvent.click(within(quick).getByRole("button", { name: "Add Beginner" }));
    expect(labels()).toEqual(["Intermediate", "Beginner"]);
    // No duplicates: an added label can't be added again.
    expect(within(quick).getByRole("button", { name: "Intermediate added" })).toBeDisabled();
    expect(within(quick).getByRole("button", { name: "Add Advanced" })).toBeEnabled();
  });

  it("a label typed by hand counts too (any case), and free text still works", () => {
    render(<CategoriesForm tournamentId="event" revision={1} categories={{ labels: ["advanced"], rule: null }} onSaved={vi.fn()} />);
    expect(within(form()).getByRole("button", { name: "Advanced added" })).toBeDisabled();
    fireEvent.click(within(form()).getByRole("button", { name: "Add category" }));
    fireEvent.change(within(form()).getByRole("textbox", { name: "Category 2" }), { target: { value: "Open 50+" } });
    expect(labels()).toEqual(["advanced", "Open 50+"]);
  });

  it("stays at 8: the chips and Add category stop at the limit", () => {
    const seven = ["A", "B", "C", "D", "E", "F", "G"];
    render(<CategoriesForm tournamentId="event" revision={1} categories={{ labels: seven, rule: null }} onSaved={vi.fn()} />);
    fireEvent.click(within(form()).getByRole("button", { name: "Add Beginner" }));
    expect(labels()).toHaveLength(8);
    expect(within(form()).getByRole("button", { name: "Add Intermediate" })).toBeDisabled();
    expect(within(form()).getByRole("button", { name: "Add category" })).toBeDisabled();
  });

  it("a quick-added label saves like a typed one; the rule stays advisory", async () => {
    render(<CategoriesForm tournamentId="event" revision={3} categories={NO_CATEGORIES} onSaved={vi.fn()} />);
    fireEvent.click(within(form()).getByRole("button", { name: "Add Intermediate" }));
    fireEvent.click(within(form()).getByRole("button", { name: "Add Beginner" }));
    fireEvent.click(within(form()).getByRole("button", { name: "Save categories" }));
    await waitFor(() => expect(saveCategoriesAction).toHaveBeenCalledWith("event", 3, {
      labels: [{ from: null, label: "Intermediate" }, { from: null, label: "Beginner" }], rule: null,
    }));
    expect(screen.getByRole("switch", { name: /Each team has/ })).not.toBeChecked();
  });
});
