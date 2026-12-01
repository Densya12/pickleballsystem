import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DrawView } from "./DrawView";

it("T2 manual controls have distinct associated labels when cached draw views coexist", () => {
  const props = {
    teams: [{ id: "a", name: "Dummy A", players: ["Ana"] }, { id: "b", name: "Dummy B", players: ["Bea"] }],
    pools: [{ number: 1, team_ids: ["a","b"] }],
    fixtures: [{ pool_number: 1, round_number: 1, team_a: "a", team_b: "b" }],
    onSwap: vi.fn(),
  };
  render(<><DrawView {...props} /><DrawView {...props} /></>);
  const selects = screen.getAllByRole("combobox") as HTMLSelectElement[];
  expect(new Set(selects.map((s) => s.id)).size).toBe(4);
  for (const select of selects) {
    expect(select.labels).toHaveLength(1);
    expect(select.labels![0].control).toBe(select);
    expect(select).toHaveAccessibleName(/Pool A, slot [12]/);
  }
});
