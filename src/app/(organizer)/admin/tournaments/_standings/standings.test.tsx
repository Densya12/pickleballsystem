import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRESET } from "@/lib/tournament/advancement/rules";
import type { AdvancementState, Standing } from "@/lib/tournament/advancement/types";
import { KnockoutFlow } from "./KnockoutFlow";
import { PoolTable, ReviewBlock } from "./parts";
import { RulesForm } from "./RulesForm";
import { useReview } from "./useReview";

const rpc = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }) }));

const row = (team: string, rank: number, extra: Partial<Standing> = {}): Standing => ({
  team, name: team, played: 3, wins: 3 - rank + 1, losses: rank - 1, scored: 30, conceded: 20, difference: 10 - rank,
  games_won: 7 - rank, games_lost: rank + 1, game_difference: 6 - 2 * rank, eligible: true, rank,
  metrics: [1, 2, 3, 4, 5], unresolved: false, decided_by: "wins", director_position: null, ...extra,
});
function model(extra: Partial<AdvancementState> = {}): AdvancementState {
  return {
    id: "event", name: "Event", revision: 1, token: "t1", rules: structuredClone(PRESET), rules_confirmed: true,
    pools: [
      { id: "p1", number: 1, complete: true, basis: "b1", rows: [row("North", 1), row("South", 2), row("Rizal", 3, { eligible: false })] },
      { id: "p2", number: 2, complete: true, basis: "b2", rows: [row("East", 1), row("West", 2)] },
    ],
    qualifiers: [
      { team: "North", pool: 1, position: 1, seed: 1, name: "North" },
      { team: "East", pool: 2, position: 1, seed: 2, name: "East" },
      { team: "South", pool: 1, position: 2, seed: 3, name: "South" },
      { team: "West", pool: 2, position: 2, seed: 4, name: "West" },
    ],
    qualification_issue: null, qualification_pending: false, bracket_confirmed: false, nodes: [], champion: null, matches: [], exceptions: [], audit: [],
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockResolvedValue({ data: null, error: null });
});

function Harness({ token = "t1" }: { token?: string }) {
  const review = useReview("event");
  return <ReviewBlock review={review} kind="rules" args={{ rules: PRESET }} previewLabel="Preview rules" confirmLabel="Confirm rules" currentToken={token} />;
}

describe("Preview → confirm (T4 rules, PD-11 placement)", () => {
  it("asks for a reason, previews, then needs the box ticked before it confirms the same arguments", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Preview rules" }));
    expect(await screen.findByText("Enter a reason.")).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();

    const after = model({ pools: [{ ...model().pools[0], rows: [row("South", 1), row("North", 2), row("Rizal", 3, { eligible: false })] }, model().pools[1]] });
    rpc.mockResolvedValueOnce({ data: { before: model(), after, token: "fingerprint" }, error: null });
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Organizers agreed" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview rules" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("admin_preview_tournament_advancement", { p_id: "event", p_kind: "rules", p_args: { rules: PRESET, reason: "Organizers agreed" } }));
    // What changes sits right above the reason and Confirm.
    expect(await screen.findByRole("region", { name: "What changes" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm rules" }));
    expect(await screen.findByText("Tick the box to confirm.")).toBeInTheDocument();

    rpc.mockResolvedValueOnce({ data: after, error: null });
    fireEvent.click(screen.getByLabelText("I checked what changes and confirm it"));
    fireEvent.click(screen.getByRole("button", { name: "Confirm rules" }));
    await waitFor(() => expect(rpc).toHaveBeenLastCalledWith("admin_confirm_tournament_advancement", expect.objectContaining({
      p_id: "event", p_expected: "fingerprint", p_kind: "rules", p_args: { rules: PRESET, reason: "Organizers agreed" }, p_confirm: true,
    })));
  });

  it("a preview made before a newer save is stale: it says so and previews again", async () => {
    rpc.mockResolvedValueOnce({ data: { before: model(), after: model(), token: "fingerprint" }, error: null });
    const { rerender } = render(<Harness token="t1" />);
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Check" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview rules" }));
    expect(await screen.findByRole("button", { name: "Confirm rules" })).toBeInTheDocument();
    rerender(<Harness token="t2" />);
    expect(screen.getByText("Saved results changed since this preview. Preview again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview rules" })).toBeInTheDocument();
  });

  it("changing the reason drops the preview and the tick", async () => {
    rpc.mockResolvedValueOnce({ data: { before: model(), after: model(), token: "fingerprint" }, error: null });
    render(<Harness />);
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "One" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview rules" }));
    fireEvent.click(await screen.findByLabelText("I checked what changes and confirm it"));
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Two" } });
    expect(screen.queryByLabelText("I checked what changes and confirm it")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview rules" })).toBeInTheDocument();
  });
});

describe("Confirm knockout (PD-11)", () => {
  it("step 1 with confirmed rules goes on to seeds", () => {
    render(<KnockoutFlow initial={model()} step={1} />);
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
    expect(screen.getByText("No changes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue to seeds" }));
    expect(push).toHaveBeenCalledWith("/admin/tournaments/event/standings/knockout?step=2");
  });

  it("step 2 fills the bracket in and swaps two slots by tapping them", () => {
    sessionStorage.clear();
    render(<KnockoutFlow initial={model()} step={2} />);
    const slot1 = screen.getByRole("button", { name: /^Slot 1: North/ });
    const slot2 = screen.getByRole("button", { name: /^Slot 2: / });
    const second = slot2.getAttribute("aria-label")!.replace("Slot 2: ", "");
    fireEvent.click(slot1);
    expect(slot1).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(slot2);
    expect(screen.getByRole("button", { name: `Slot 1: ${second}` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Slot 2: North/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review bracket" }));
    expect(push).toHaveBeenCalledWith("/admin/tournaments/event/standings/knockout?step=3");
  });

  it("is done once the bracket exists", () => {
    render(<KnockoutFlow initial={model({ bracket_confirmed: true })} step={2} />);
    expect(screen.getByText("The knockout is confirmed.")).toBeInTheDocument();
  });
});

describe("Scoring by stage (T8, draft D47)", () => {
  it("Copy event scoring fills the stage form with the event's rules and its games; Set stage scoring keeps them", () => {
    const onChange = vi.fn();
    const event = { points: 11, margin: 2, games: 3, format: "side_out" as const, confirm_end: false, per_game: [{ game: 5, name: "Deciding game", points: 21, confirm_end: true }] };
    render(<RulesForm rules={structuredClone(PRESET)} locked={false} onChange={onChange} event={event} />);
    fireEvent.click(screen.getByText("Scoring by stage"));
    fireEvent.click(screen.getByRole("button", { name: "Copy event scoring" }));
    expect(screen.getByLabelText("Games needed to win")).toHaveValue(3);
    expect(screen.getAllByRole("button", { name: /^Game \d/ })).toHaveLength(5);
    expect(screen.getByRole("button", { name: /^Game 5 · Deciding game/ })).toHaveTextContent("to 21 · win by 2 · Side-out · Game over? asked");
    fireEvent.click(screen.getByRole("button", { name: "Set stage scoring" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({
      stages: { final: { points: 11, margin: 2, games: 3, format: "side_out", per_game: [{ game: 5, name: "Deciding game", points: 21, confirm_end: true }] } },
    }));
  });
  it("without event scoring there is nothing to copy", () => {
    render(<RulesForm rules={structuredClone(PRESET)} locked={false} onChange={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Copy event scoring" })).not.toBeInTheDocument();
  });
});

describe("Pool table", () => {
  it("marks qualifiers and ineligible teams in words, and opens the tiebreak detail on tap", () => {
    const state = model();
    render(<PoolTable pool={state.pools[0]} state={state} />);
    expect(within(screen.getByTestId("standing-North")).getByText("Qualifies")).toBeInTheDocument();
    expect(within(screen.getByTestId("standing-Rizal")).getByText("Not eligible")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tiebreak detail for North" }));
    expect(screen.getByRole("button", { name: "Tiebreak detail for North" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Head-to-head wins in original tied group")).toBeInTheDocument();
  });
  it("shows no G± and no games line when the event doesn't rank by games (T4 preset)", () => {
    const state = model();
    render(<PoolTable pool={state.pools[0]} state={state} />);
    expect(screen.queryByRole("columnheader", { name: "Game difference" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tiebreak detail for North" }));
    expect(screen.queryByText("Games")).not.toBeInTheDocument();
  });
  it("with game difference in the order: a G± column, Games 6–2 in the detail and the new Separated by labels (T8 batch 2)", () => {
    const state = model({ rules: { ...structuredClone(PRESET), tiebreakers: ["head_to_head_pair", "game_difference", "point_difference"] } });
    state.pools[0].rows[0] = row("North", 1, { decided_by: "game_difference", metrics: [0, 4, 9] });
    state.pools[0].rows[1] = row("South", 2, { decided_by: "head_to_head_pair", metrics: [1, 2, 8] });
    const { container } = render(<PoolTable pool={state.pools[0]} state={state} />);
    expect(screen.getByRole("columnheader", { name: "Game difference" })).toHaveTextContent("G±");
    expect(within(screen.getByTestId("standing-North")).getAllByRole("cell").at(-1)).toHaveTextContent("+4");
    expect(within(screen.getByTestId("standing-South")).getAllByRole("cell").at(-1)).toHaveTextContent("+2");
    fireEvent.click(screen.getByRole("button", { name: "Tiebreak detail for North" }));
    const detail = container.querySelector("dl")!;
    const pairs = [...detail.querySelectorAll("dt")].map((dt) => `${dt.textContent}: ${dt.nextElementSibling?.textContent}`);
    expect(pairs).toEqual(expect.arrayContaining(["Games: 6–2", "Separated by: Game difference", "Head-to-head (2 teams): 0", "Game difference: 4"]));
    fireEvent.click(screen.getByRole("button", { name: "Tiebreak detail for South" }));
    expect(screen.getByText("Separated by").nextElementSibling).toHaveTextContent("Head-to-head (2 teams)");
  });
});

describe("Tiebreaker order (T8 batch 2)", () => {
  it("offers 7 slots with the new labels, each tiebreaker once", () => {
    const onChange = vi.fn();
    render(<RulesForm rules={structuredClone(PRESET)} locked={false} onChange={onChange} />);
    const slots = [1, 2, 3, 4, 5, 6, 7].map((n) => screen.getByLabelText(`Tiebreaker order ${n}`));
    expect(screen.queryByLabelText("Tiebreaker order 8")).not.toBeInTheDocument();
    const options = (el: HTMLElement) => within(el).getAllByRole("option").map((o) => o.textContent);
    // The preset fills 1–5: slot 6 offers only the two new ones (and "Do not use").
    expect(options(slots[5])).toEqual(["Do not use", "Game difference", "Head-to-head (2 teams)"]);
    // A slot keeps its own choice and leaves out the others' choices.
    expect(options(slots[0])).toEqual(["Do not use", "Head-to-head wins in original tied group", "Game difference", "Head-to-head (2 teams)"]);
    fireEvent.change(slots[5], { target: { value: "game_difference" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
      tiebreakers: ["head_to_head", "point_difference", "tied_point_difference", "next_highest_difference", "points_scored", "game_difference"],
    }));
  });
  it("Do not use removes a tiebreaker and moves the later ones up", () => {
    const onChange = vi.fn();
    render(<RulesForm rules={{ ...structuredClone(PRESET), tiebreakers: ["head_to_head_pair", "game_difference", "point_difference"] }} locked={false} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Tiebreaker order 1"), { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ tiebreakers: ["game_difference", "point_difference"] }));
  });
});
