import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRESET } from "@/lib/tournament/advancement/rules";
import type { AdvancementState, BracketNode, Standing } from "@/lib/tournament/advancement/types";
import { KnockoutFlow } from "./KnockoutFlow";
import { BracketView, PoolTable, ReviewBlock } from "./parts";
import { RoundDrawFlow } from "./RoundDrawFlow";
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
    expect(screen.getByText("Standard rules, nothing changed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next: matchups" }));
    expect(push).toHaveBeenCalledWith("/admin/tournaments/event/standings/knockout?step=2");
  });

  it("step 2 fills the bracket in and swaps two slots by tapping them", () => {
    sessionStorage.clear();
    render(<KnockoutFlow initial={model()} step={2} />);
    const slot1 = screen.getByRole("button", { name: /^Place 1: North/ });
    const slot2 = screen.getByRole("button", { name: /^Place 2: / });
    const second = slot2.getAttribute("aria-label")!.replace("Place 2: ", "");
    fireEvent.click(slot1);
    expect(slot1).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(slot2);
    expect(screen.getByRole("button", { name: `Place 1: ${second}` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Place 2: North/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review the matchups" }));
    expect(push).toHaveBeenCalledWith("/admin/tournaments/event/standings/knockout?step=3");
  });

  it("step 1 explains the rules in plain words", () => {
    render(<KnockoutFlow initial={model()} step={1} />);
    expect(screen.getByText("These decide who goes through when teams are tied, and who plays whom. Most events keep the standard rules.")).toBeInTheDocument();
    expect(screen.getByRole("listitem", { current: "step" })).toHaveTextContent("Rules");
    expect(screen.getByText("Matchups")).toBeInTheDocument();
  });

  it("is done once the bracket exists", () => {
    render(<KnockoutFlow initial={model({ bracket_confirmed: true })} step={2} />);
    expect(screen.getByText("The knockout is confirmed.")).toBeInTheDocument();
  });
});

describe("Confirm knockout: the reason starts filled in (polish batch A)", () => {
  const reasonField = () => screen.getByLabelText("Reason") as HTMLTextAreaElement;

  it("step 1, pool play done, standard rules: a plain default, editable, and what is sent is what the field shows", async () => {
    render(<KnockoutFlow initial={model({ rules_confirmed: false })} step={1} />);
    expect(reasonField()).toHaveValue("Pool play finished. Confirming the standard knockout rules.");
    expect(screen.getByText("Filled in for you. Change it if you like; it’s kept in the decisions log.")).toBeInTheDocument();

    rpc.mockResolvedValueOnce({ data: { before: model(), after: model(), token: "fingerprint" }, error: null });
    fireEvent.change(reasonField(), { target: { value: "Captains agreed at 9:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview rules" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("admin_preview_tournament_advancement", expect.objectContaining({
      p_kind: "rules", p_args: expect.objectContaining({ reason: "Captains agreed at 9:00" }),
    })));
  });

  it("stays required: an emptied reason is refused before the server is asked", async () => {
    render(<KnockoutFlow initial={model({ rules_confirmed: false })} step={1} />);
    fireEvent.change(reasonField(), { target: { value: "" } });
    expect(reasonField()).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Preview rules" }));
    expect(await screen.findByText("Enter a reason.")).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("step 1 says so when the rules were changed, and follows a change made in the sheet", () => {
    render(<KnockoutFlow initial={model({ rules_confirmed: false, rules: { ...structuredClone(PRESET), third_place: true } })} step={1} />);
    expect(reasonField()).toHaveValue("Pool play finished. Confirming the knockout rules with changes: Play a match for third place.");
    fireEvent.click(screen.getByRole("button", { name: "Change rules" }));
    fireEvent.click(screen.getByLabelText("Play a match for third place"));
    expect(reasonField()).toHaveValue("Pool play finished. Confirming the standard knockout rules.");
  });

  it("step 1 before pool play ends does not claim it finished", () => {
    const pools = model().pools.map((p) => ({ ...p, complete: false }));
    render(<KnockoutFlow initial={model({ rules_confirmed: false, pools })} step={1} />);
    expect(reasonField()).toHaveValue("Confirming the standard knockout rules before pool play ends.");
  });

  it("step 3: the saved rules (and their change), sent as shown with the bracket", async () => {
    sessionStorage.clear();
    render(<KnockoutFlow initial={model({ rules: { ...structuredClone(PRESET), third_place: true } })} step={3} />);
    const text = "Pool play finished. Confirming the knockout with the saved rules (changed: Play a match for third place).";
    expect(reasonField()).toHaveValue(text);
    rpc.mockResolvedValueOnce({ data: { before: model(), after: model(), token: "fingerprint" }, error: null });
    fireEvent.click(screen.getByRole("button", { name: "Preview the bracket" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("admin_preview_tournament_advancement", expect.objectContaining({
      p_kind: "bracket", p_args: expect.objectContaining({ reason: text }),
    })));
  });

  it("other reviews (Exceptions, draws) keep an empty one-line reason", () => {
    render(<Harness />);
    expect(screen.getByLabelText("Reason")).toHaveValue("");
    expect(screen.getByLabelText("Reason").tagName).toBe("INPUT");
    expect(screen.getByText("Kept in the decisions log.")).toBeInTheDocument();
  });
});

describe("Scoring by stage (T8, draft D47)", () => {
  it("Copy event scoring fills the stage form with the event's rules and its games; Set stage scoring keeps them", () => {
    const onChange = vi.fn();
    const event = { points: 11, margin: 2, games: 3, format: "side_out" as const, confirm_end: false, per_game: [{ game: 5, name: "Deciding game", points: 21, confirm_end: true }] };
    render(<RulesForm rules={structuredClone(PRESET)} locked={false} onChange={onChange} event={event} />);
    fireEvent.click(screen.getByText("Different scoring for knockout rounds"));
    fireEvent.click(screen.getByRole("button", { name: "Copy event scoring" }));
    expect(screen.getByLabelText("Games needed to win")).toHaveValue(3);
    expect(screen.getAllByRole("button", { name: /^Game \d/ })).toHaveLength(5);
    expect(screen.getByRole("button", { name: /^Game 5 · Deciding game/ })).toHaveTextContent("to 21 · win by 2 · Side-out · Game over? asked");
    fireEvent.click(screen.getByRole("button", { name: "Save for this round" }));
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
    expect(screen.getByText("Wins vs the tied teams")).toBeInTheDocument();
  });
  it.each([
    [1, "Top team in each pool advances.", "North"],
    [2, "Top 2 teams in each pool advance.", "South"],
  ])("writes the advance line and rule for %i qualifiers", (perPool, rule, lastAbove) => {
    const state = model();
    render(<PoolTable pool={state.pools[0]} state={state} perPool={perPool} />);
    const line = screen.getByRole("row", { name: "Advance line" });
    expect(line.previousElementSibling).toHaveTextContent(lastAbove);
    expect(screen.getByText((text) => text.startsWith(rule + " Tiebreak order"))).toBeInTheDocument();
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
    expect(pairs).toEqual(expect.arrayContaining(["Games: 6–2", "Separated by: Games won minus lost", "Winner between 2 tied teams: 0", "Games won minus lost: 4"]));
    fireEvent.click(screen.getByRole("button", { name: "Tiebreak detail for South" }));
    expect(screen.getByText("Separated by").nextElementSibling).toHaveTextContent("Winner between 2 tied teams");
  });
});

describe("Tiebreaker order (T8 batch 2)", () => {
  it("offers 9 slots with the new labels, each tiebreaker once", () => {
    const onChange = vi.fn();
    render(<RulesForm rules={structuredClone(PRESET)} locked={false} onChange={onChange} />);
    const slots = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => screen.getByLabelText(`Check ${n}`));
    expect(screen.queryByLabelText("Check 10")).not.toBeInTheDocument();
    const options = (el: HTMLElement) => within(el).getAllByRole("option").map((o) => o.textContent);
    // The preset fills 1–5: slot 6 offers only the four optional criteria (and "Do not use").
    expect(options(slots[5])).toEqual(["Do not use", "Games won minus lost", "Winner between 2 tied teams", "Point quotient, all games", "Game quotient, all games"]);
    // A slot keeps its own choice and leaves out the others' choices.
    expect(options(slots[0])).toEqual(["Do not use", "Wins vs the tied teams", "Games won minus lost", "Winner between 2 tied teams", "Point quotient, all games", "Game quotient, all games"]);
    fireEvent.change(slots[5], { target: { value: "game_difference" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
      tiebreakers: ["head_to_head", "point_difference", "tied_point_difference", "next_highest_difference", "points_scored", "game_difference"],
    }));
  });
  it("has localised quotient labels and hints", async () => {
    const { advancement } = await import("@/lib/i18n/dict/advancement");
    expect(advancement.en.criteria).toMatchObject({
      point_quotient: "Point quotient, all games",
      game_quotient: "Game quotient, all games",
    });
    expect(advancement.fil.criteria).toMatchObject({
      point_quotient: "Point quotient, lahat ng games",
      game_quotient: "Game quotient, lahat ng games",
    });
    expect(advancement.en.quotientHint).toContain("points won ÷ points lost");
    expect(advancement.fil.quotientHint).toContain("puntos na nakuha ÷ puntos na ibinigay");
  });

  it("Do not use removes a tiebreaker and moves the later ones up", () => {
    const onChange = vi.fn();
    render(<RulesForm rules={{ ...structuredClone(PRESET), tiebreakers: ["head_to_head_pair", "game_difference", "point_difference"] }} locked={false} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Check 1"), { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ tiebreakers: ["game_difference", "point_difference"] }));
  });
});

/** A bracket node for the knockout-draw tests. */
const bnode = (id: string, round: number, position: number, stage: string, extra: Partial<BracketNode> = {}): BracketNode => ({
  id, round_number: round, position, stage, team_a: null, team_b: null, winner: null, loser: null, bye: false, settled: false, fixture_id: null, director_override: null, match: null, ...extra,
});
/** 4 quarterfinals (won by North, East, South, West when `settled`), 2 semifinals (`sf`), the final. */
function drawEach(settled: boolean, sf?: BracketNode[]): AdvancementState {
  const winners = ["North", "East", "South", "West"];
  const qfs = winners.map((w, i) => bnode(`qf${i + 1}`, 1, i + 1, "quarterfinal", { settled, winner: settled ? w : null }));
  const undrawn = [1, 2].map((p) => bnode(`sf${p}`, 2, p, "semifinal", { source_a: { draw: true }, source_b: { draw: true } }));
  return model({ bracket_confirmed: true, rules: { ...structuredClone(PRESET), knockout_draw: "each_round" }, nodes: [...qfs, ...(sf ?? undrawn), bnode("f", 3, 1, "final", { source_a: { node: "sf1" }, source_b: { node: "sf2" } })] });
}

describe("Knockout pairing options (T8 batch 3, RD-8/RD-9)", () => {
  it("the same-pool rule, winners v runners-up (2 from each pool only) and Later rounds", () => {
    const onChange = vi.fn();
    const { rerender } = render(<RulesForm rules={structuredClone(PRESET)} locked={false} onChange={onChange} />);
    const samePool = screen.getByRole("switch", { name: /never two teams from the same pool/ });
    expect(samePool).toBeChecked(); // cross_pool without the key: T4 already refuses same-pool pairs.
    expect(screen.queryByRole("switch", { name: /Pool winners play pool second places/ })).not.toBeInTheDocument();
    fireEvent.click(samePool);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ avoid_same_pool: false }));
    fireEvent.click(screen.getByRole("radio", { name: "Draw each round" }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ knockout_draw: "each_round" }));

    rerender(<RulesForm rules={{ ...structuredClone(PRESET), pairing: "manual" }} locked={false} perPool={2} onChange={onChange} />);
    expect(screen.getByRole("switch", { name: /never two teams from the same pool/ })).not.toBeChecked(); // legacy manual
    fireEvent.click(screen.getByRole("switch", { name: /Pool winners play pool second places/ }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ different_positions: true }));

    rerender(<RulesForm rules={structuredClone(PRESET)} locked perPool={2} onChange={onChange} />);
    expect(screen.getByRole("switch", { name: /never two teams from the same pool/ })).toBeDisabled();
    expect(screen.getByRole("switch", { name: /Pool winners play pool second places/ })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Draw each round" })).toBeDisabled();
  });
  it("new rules start with the same-pool rule on", () => {
    render(<KnockoutFlow initial={model({ rules_confirmed: false, rules: { ...structuredClone(PRESET), pairing: "manual" } })} step={1} />);
    fireEvent.click(screen.getByRole("button", { name: "Change rules" }));
    expect(screen.getByRole("switch", { name: /never two teams from the same pool/, hidden: true })).toBeChecked();
  });
});

describe("Enter a draw / Draw for me (T8 batch 3, RD-10)", () => {
  it("Match N: [Team] vs [Team] with the conflicts in words; Review waits until they're fixed", () => {
    sessionStorage.clear();
    render(<KnockoutFlow initial={model()} step={2} />);
    fireEvent.click(screen.getByRole("tab", { name: "From a bowl draw" }));
    const pick = (label: string, team: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: team } });
    pick("Match 1, first team", "North");
    pick("Match 1, second team", "South");
    expect(screen.getByText("Both from Pool A")).toBeInTheDocument();
    pick("Match 2, first team", "North");
    expect(screen.getByText("North is in two matches")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review the matchups" }));
    expect(screen.getByText("Choose a team or Free pass for every place.")).toBeInTheDocument();
    pick("Match 2, second team", "West");
    fireEvent.click(screen.getByRole("button", { name: "Review the matchups" }));
    expect(push).not.toHaveBeenCalled();
    pick("Match 1, second team", "West");
    pick("Match 2, first team", "East");
    pick("Match 2, second team", "South");
    expect(screen.queryByText(/Both from Pool|two matches/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review the matchups" }));
    expect(push).toHaveBeenCalledWith("/admin/tournaments/event/standings/knockout?step=3");
    expect(JSON.parse(sessionStorage.getItem("t7-knockout-slots:event")!)).toEqual(["North", "West", "East", "South"]);
  });
  it("Draw for me fills a valid draw on this device and says so", () => {
    sessionStorage.clear();
    render(<KnockoutFlow initial={model()} step={2} />);
    fireEvent.click(screen.getByRole("tab", { name: "From a bowl draw" }));
    const spy = vi.spyOn(crypto, "getRandomValues");
    fireEvent.click(screen.getByRole("button", { name: "Draw for me" }));
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
    const chosen = ["Match 1, first team", "Match 1, second team", "Match 2, first team", "Match 2, second team"].map((l) => (screen.getByLabelText(l) as HTMLSelectElement).value);
    expect([...chosen].sort()).toEqual(["East", "North", "South", "West"]);
    expect(screen.queryByText(/Both from Pool|two matches/)).not.toBeInTheDocument();
    expect(screen.getByText("The app made this draw on this device. Check it, then review.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Match 1, first team"), { target: { value: chosen[1] } });
    expect(screen.queryByText("The app made this draw on this device. Check it, then review.")).not.toBeInTheDocument();
  });
});

describe("Draw each round (T8 batch 3, RD-11/RD-12)", () => {
  it("draws the semifinals from the quarterfinal winners, physical first, and reviews the pairs with the method", async () => {
    rpc.mockResolvedValue({ data: { before: drawEach(true), after: drawEach(true), token: "fingerprint" }, error: null });
    render(<RoundDrawFlow initial={drawEach(true)} />);
    expect(screen.getByRole("heading", { name: "Draw the semifinals" })).toBeInTheDocument();
    const winners = screen.getByRole("region", { name: "Winners of the quarterfinals" });
    expect(within(winners).getAllByRole("listitem").map((li) => li.textContent)).toEqual([1, 2, 3, 4].map((n) => `${["North", "East", "South", "West"][n - 1]} · Winner of Quarterfinal ${n}`));
    const pick = (label: string, node: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: node } });
    pick("Match 1, first team", "qf1");
    pick("Match 1, second team", "qf1");
    expect(screen.getByText("North is in two matches")).toBeInTheDocument();
    pick("Match 1, second team", "qf4");
    pick("Match 2, first team", "qf2");
    pick("Match 2, second team", "qf3");
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Bowl draw at the desk" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview the draw" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("admin_preview_tournament_advancement", {
      p_id: "event", p_kind: "round_draw", p_args: { round: 2, pairs: [["qf1", "qf4"], ["qf2", "qf3"]], method: "physical", reason: "Bowl draw at the desk" },
    }));

    rpc.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Draw for me" }));
    expect(screen.getByText("The app made this draw on this device. Check it, then review.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "App draw" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview the draw" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("admin_preview_tournament_advancement", expect.objectContaining({ p_kind: "round_draw", p_args: expect.objectContaining({ method: "app", round: 2 }) })));
  });
  it("a missing team stops Review in words", () => {
    render(<RoundDrawFlow initial={drawEach(true)} />);
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Bowl" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview the draw" }));
    expect(screen.getByText("Choose a team for every place.")).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("waits for the quarterfinals; a drawn round with no match called can be redrawn", () => {
    const { unmount } = render(<RoundDrawFlow initial={drawEach(false)} />);
    expect(screen.getByText("Finish the quarterfinals first.")).toBeInTheDocument();
    unmount();
    const scheduled = { status: "scheduled", started_at: null } as BracketNode["match"];
    render(<RoundDrawFlow initial={drawEach(true, [
      bnode("sf1", 2, 1, "semifinal", { source_a: { node: "qf1" }, source_b: { node: "qf3" }, match: scheduled }),
      bnode("sf2", 2, 2, "semifinal", { source_a: { node: "qf2" }, source_b: { node: "qf4" }, match: scheduled }),
    ])} />);
    expect(screen.getByRole("heading", { name: "Redraw the semifinals" })).toBeInTheDocument();
    expect((screen.getByLabelText("Match 1, second team") as HTMLSelectElement).value).toBe("qf3");
  });
  it("the desk bracket says Drawn after the quarterfinals until the draw", () => {
    render(<BracketView state={drawEach(false)} label="Bracket" />);
    expect(screen.getAllByText("Drawn after the quarterfinals")).toHaveLength(4);
  });
});
