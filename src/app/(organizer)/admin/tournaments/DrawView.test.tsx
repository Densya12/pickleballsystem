import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DrawPlaces } from "./DrawPlaces";
import { DrawView } from "./DrawView";

it("exposes the active place by name and allows selecting an empty place or returning a team", () => {
  const select = vi.fn();
  render(<DrawPlaces sizes={[2, 2]} slots={["Dummy A", null, null, null]} active={1} label={(id) => id} onPlace={select} />);
  const pool = screen.getByRole("region", { name: "Pool A" });
  expect(within(pool).getByRole("button", { name: "A2: next empty place" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(within(pool).getByRole("button", { name: "A1: Return Dummy A" }));
  fireEvent.click(screen.getByRole("button", { name: "B2: empty place" }));
  expect(select.mock.calls).toEqual([[0], [3]]);
});

it("keeps saved pools and round-robin matches read-only", () => {
  render(<DrawView teams={[{ id: "a", name: "Dummy A", players: ["Ana"] }, { id: "b", name: "Dummy B", players: ["Bea"] }]}
    pools={[{ number: 1, team_ids: ["a", "b"] }]}
    fixtures={[{ pool_number: 1, round_number: 1, team_a: "a", team_b: "b" }]} />);
  const pool = screen.getByRole("region", { name: "Pool A" });
  expect(within(pool).getByText("Dummy A vs Dummy B")).toBeInTheDocument();
  expect(within(pool).queryByRole("combobox")).toBeNull();
});
