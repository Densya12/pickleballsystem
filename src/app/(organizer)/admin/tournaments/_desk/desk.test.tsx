import { act as run, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeskMatch, DeskState } from "@/lib/tournament/desk";
import type { OutboxItem } from "@/lib/outbox/rules";
import { ArrivalsPanel } from "./ArrivalsPanel";
import { CourtsPanel } from "./CourtsPanel";
import { DeskProvider } from "./DeskContext";
import { ScorerScreen } from "./ScorerScreen";
import { ScoringForm } from "./SetupForms";
import { ScorersPanel } from "./SetupLists";
import { SyncChip, syncState } from "./SyncChip";

const mock = vi.hoisted(() => ({
  state: null as DeskState | null,
  items: [] as OutboxItem[],
  desk: vi.fn<(...args: unknown[]) => Promise<string | null>>(async () => null),
  score: vi.fn(),
  discard: vi.fn(),
}));
vi.mock("@/lib/tournament/useTournamentDesk", () => ({
  useTournamentDesk: () => ({ state: mock.state, items: mock.items, desk: mock.desk, score: mock.score, discard: mock.discard, online: true, busy: false, refresh: async () => mock.state }),
}));
vi.mock("../actions", () => ({ manageTournamentAction: vi.fn() }));
// Line-ups: Setup › Scoring reads the event's player categories for a game's category rule.
const categoriesChain = { eq: () => categoriesChain, select: () => categoriesChain, maybeSingle: async () => ({ data: { player_categories: ["Intermediate", "Beginner"] } }) };
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc: () => categoriesChain }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useParams: () => ({}) }));

const rules = { points: 11, margin: 2, games: 2, format: "side_out" };
function fixture(id: string, a: string, b: string, extra: Partial<DeskMatch> = {}): DeskMatch {
  return { id, team_a: a, team_b: b, name_a: a, name_b: b, pool_number: 1, round_number: 1, status: "scheduled", court_number: null, score_revision: 2, games: [], scoring_rules: null, winner: null, finished_at: null, ineligible: null, ...extra };
}
function state(admin = true, fixtures: DeskMatch[] = []): DeskState {
  return {
    id: "event", name: "Dummy event", revision: 4, admin, court_count: 2, rest: 0, points: 11, margin: 2, needed: 2, format: "side_out", confirmed: true,
    teams: ["North", "South", "East", "West"].map((name) => ({ id: name, name, arrived: name === "West" ? null : "2026-12-05T08:00:00Z" })),
    assignments: [{ court: 1, user: "d4470000-0000-0000-0000-000000000002", ...(admin ? { email: "ana@example.com" } : {}) }], audit: [], fixtures,
  };
}
const item = (match: string, payload: object, blocked?: string) =>
  ({ id: crypto.randomUUID(), sessionId: "k", kind: "tournament_score", createdAt: 0, label: "point", args: { match, revision: "3", kind: "point", payload: JSON.stringify(payload), ...(blocked ? { blocked } : {}) } }) as OutboxItem;
// jsdom has no showModal: a sheet stays a closed <dialog>, so its content counts as hidden.
const sheetTitled = (title: string) => screen.getAllByRole("dialog", { hidden: true }).find((sheet) => within(sheet).queryByRole("heading", { name: title, hidden: true }))!;
const inDesk = (ui: ReactNode) => <DeskProvider initial={mock.state!} userId="admin">{ui}</DeskProvider>;

beforeEach(() => {
  vi.clearAllMocks();
  mock.items = [];
  mock.state = state();
});

describe("Courts tab (step 9, PD-2, PD-9)", () => {
  it("each free court suggests a different match and calls it to that court", async () => {
    mock.state = state(true, [fixture("m1", "North", "South"), fixture("m2", "North", "East"), fixture("m3", "East", "West", { ineligible: "arrival" })]);
    render(inDesk(<CourtsPanel />));
    const court1 = screen.getByRole("region", { name: "Court 1" });
    expect(within(court1).getByText("North")).toBeInTheDocument();
    expect(within(court1).getByText("South")).toBeInTheDocument();
    expect(within(court1).getByRole("img", { name: "Scorer: AN" })).toBeInTheDocument();
    expect(within(court1).getByRole("tooltip")).toHaveTextContent("ana@example.com");
    // Court 2 can't take m2 (North is suggested on Court 1) and m3 waits for West: it says so by name.
    const court2 = screen.getByRole("region", { name: "Court 2" });
    expect(within(court2).getByText("Waiting for West to arrive")).toBeInTheDocument();
    expect(within(court2).getByText(/^Scorer: none/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("d4470000");
    fireEvent.click(within(court1).getByRole("button", { name: "Call to Court 1" }));
    await waitFor(() => expect(mock.desk).toHaveBeenCalledWith("call", { match: "m1", court: 1 }));
  });

  it("Choose match lists callable matches first and the others with their reason", async () => {
    mock.state = state(true, [fixture("m3", "East", "West", { ineligible: "arrival" }), fixture("m1", "North", "South"), fixture("m2", "South", "East")]);
    render(inDesk(<CourtsPanel />));
    fireEvent.click(within(screen.getByRole("region", { name: "Court 2" })).getByRole("button", { name: "Choose match" }));
    const sheet = sheetTitled("Court 2");
    const rows = within(sheet).getAllByRole("listitem", { hidden: true });
    expect(rows.map((r) => r.getAttribute("data-callable"))).toEqual(["true", "true", "false"]);
    expect(rows[2]).toHaveTextContent("Waiting for West to arrive");
    expect(within(rows[2]).getByText("Wait")).toBeInTheDocument();
    fireEvent.click(within(rows[1]).getByRole("button", { name: "Call to Court 2", hidden: true }));
    await waitFor(() => expect(mock.desk).toHaveBeenCalledWith("call", { match: "m2", court: 2 }));
  });

  it("a free court with no fixtures still offers Choose match and explains the empty list", () => {
    render(inDesk(<CourtsPanel />));
    const court = screen.getByRole("region", { name: "Court 1" });
    expect(within(court).getByText("No matches left to call.")).toBeInTheDocument();
    fireEvent.click(within(court).getByRole("button", { name: "Choose match" }));
    expect(within(sheetTitled("Court 1")).getByText("Nothing waiting to play.")).toBeInTheDocument();
  });

  it("a called court offers Read aloud and Start; a playing court shows the score and opens the scorer screen", () => {
    mock.state = state(true, [
      fixture("c", "North", "South", { status: "called", court_number: 1, called_at: new Date(Date.now() - 3 * 60_000).toISOString() }),
      fixture("p", "East", "West", { status: "playing", court_number: 2, games: [{ a: 11, b: 5 }, { a: 4, b: 2 }], scoring_rules: rules }),
    ]);
    render(inDesk(<CourtsPanel />));
    const called = screen.getByRole("region", { name: "Court 1" });
    expect(within(called).getByText("Called", { exact: true })).toBeInTheDocument();
    expect(within(called).getByText(/Called 3 min ago/)).toBeInTheDocument();
    fireEvent.click(within(called).getByRole("button", { name: "Start match" }));
    expect(mock.score).toHaveBeenCalledWith(expect.objectContaining({ id: "c" }), "start");
    const playing = screen.getByRole("region", { name: "Court 2" });
    const scoreRows = within(playing).getByTestId("court-score-p");
    expect([...scoreRows.querySelectorAll("[data-current-points]")].map((node) => node.textContent)).toEqual(["4", "2"]);
    expect([...scoreRows.querySelectorAll("[data-games-won]")].map((node) => node.textContent)).toEqual(["1", "0"]);
    expect(within(playing).getByText(/Game 2 of 3 · games 1–0/)).toBeInTheDocument();
    expect(within(playing).getByRole("link", { name: "Score Court 2" })).toHaveAttribute("href", "/tournaments/event?court=2");
    fireEvent.click(within(called).getByRole("button", { name: "More for Court 1" }));
    expect(within(sheetTitled("Court 1")).getByText("Read aloud")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Playing" }));
    expect(screen.getByRole("tab", { name: "Playing", selected: true })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Court 1" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Court 2" })).toBeInTheDocument();
  });
});

describe("Arrivals (step 10)", () => {
  const roster = [
    { id: "North", players: ["Ana Peña"], pool: 1 },
    { id: "South", players: ["Ben"], pool: 1 },
    { id: "East", players: ["Carlo"], pool: 2 },
    { id: "West", players: ["Dina"], pool: 2 },
  ];
  it("groups by arrival and searches players without accents", () => {
    render(inDesk(<ArrivalsPanel roster={roster} />));
    expect(screen.getByRole("combobox")).toHaveValue("incomplete");
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("WestPool B");
    expect(screen.getByRole("button", { name: "3 complete" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("3/4 teams complete · 3/4 players")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search team or player"), { target: { value: "pena" } });
    expect(screen.getAllByRole("listitem").map((li) => li.getAttribute("aria-label"))).toEqual(["North"]);
  });

  it("All here marks the full roster, then Undo restores the previous positions", async () => {
    mock.desk.mockImplementationOnce(async () => {
      const west = mock.state!.teams.find((team) => team.id === "West")!;
      west.arrived = "2026-12-05T08:00:00Z";
      west.present_players = [1];
      return null;
    });
    render(inDesk(<ArrivalsPanel roster={roster} />));
    fireEvent.click(screen.getByRole("button", { name: "All here: West" }));
    await waitFor(() => expect(mock.desk).toHaveBeenCalledWith("attendance", { team: "West", expected: [], present: [1] }));
    expect(await screen.findByText("Attendance saved for West")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    await waitFor(() => expect(mock.desk).toHaveBeenLastCalledWith("attendance", { team: "West", expected: [1], present: [] }));
  });

  it("protects the last checked-in player while the team is on court", () => {
    mock.state = state(true, [fixture("p", "North", "South", { status: "playing", court_number: 1, games: [{ a: 0, b: 0 }], scoring_rules: rules })]);
    render(inDesk(<ArrivalsPanel roster={roster} />));
    fireEvent.click(screen.getByRole("button", { name: "3 complete" }));
    fireEvent.click(screen.getByRole("button", { name: "Players: North" }));
    const player = screen.getByRole("button", { name: "Ana Peña" });
    expect(player).toBeDisabled();
    expect(player).toHaveAttribute("aria-pressed", "true");
    expect(player.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
    expect(screen.getByText(/Keep at least one player checked in/)).toBeInTheDocument();
  });
});

describe("Scorer screen (step 11, PD-5 to PD-8)", () => {
  const scorer = (games: { a: number; b: number; end?: boolean }[], extra: Partial<DeskMatch> = {}) => {
    mock.state = state(false, [fixture("m", "North", "South", { status: "playing", court_number: 1, games, scoring_rules: rules, ...extra })]);
    return render(<ScorerScreen initial={mock.state} userId="scorer" />);
  };

  it("opens on the scorer's court; one tap adds a point; Undo takes back this device's last tap", () => {
    scorer([{ a: 6, b: 4 }]);
    expect(screen.getByRole("heading", { level: 1, name: "Court 1" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /My courts/ })).toHaveAttribute("href", "/tournaments");
    expect(screen.getByText(/Game 1 of 3 · Games 0–0/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Undo last point" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Add a point for North, now 6" }));
    expect(mock.score).toHaveBeenCalledWith(expect.objectContaining({ id: "m" }), "point", { side: "a", delta: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Undo last point" }));
    expect(mock.score).toHaveBeenLastCalledWith(expect.objectContaining({ id: "m" }), "point", { side: "a", delta: -1 });
    fireEvent.click(screen.getByRole("button", { name: "Fix score" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove a point from South" }));
    expect(mock.score).toHaveBeenLastCalledWith(expect.objectContaining({ id: "m" }), "point", { side: "b", delta: -1 });
  });

  it("PD-6: unsent points show on the score, drawn differently, and are counted", () => {
    mock.items = [item("m", { side: "a", delta: 1 }), item("m", { side: "a", delta: 1 })];
    scorer([{ a: 6, b: 4 }]);
    const north = screen.getByRole("button", { name: "Add a point for North, now 8" });
    expect(north).toHaveAttribute("data-unsent", "true");
    expect(screen.getByRole("button", { name: "Add a point for South, now 4" })).not.toHaveAttribute("data-unsent");
    expect(screen.getByText("2 points not sent yet")).toBeInTheDocument();
  });

  it("PD-6: a conflict says in plain words that points weren't saved, and shows the saved score on request", () => {
    mock.items = [item("m", { side: "a", delta: 1 }, "score_stale"), item("m", { side: "a", delta: 1 })];
    scorer([{ a: 6, b: 4 }]);
    expect(screen.getByText(/2 points from this phone weren’t saved because the desk changed the score/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a point for North, now 6" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Show the saved score" }));
    expect(mock.discard).toHaveBeenCalledWith("m");
  });

  it("PD-7: a won game asks for a big Start game N; nothing moves on its own", () => {
    scorer([{ a: 11, b: 7 }]);
    expect(screen.getByText("Game 1 to North, 11–7")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a point for North, now 11" })).toBeDisabled();
    expect(mock.score).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Start game 2" }));
    expect(mock.score).not.toHaveBeenCalled();
    fireEvent.click(within(sheetTitled("Start game 2")).getByRole("button", { name: "Start game 2", hidden: true }));
    expect(mock.score).toHaveBeenCalledWith(expect.objectContaining({ id: "m" }), "next");
  });

  it("PD-8: a won match opens Send final result as a summary sheet, not the browser's confirm", () => {
    const confirm = vi.spyOn(window, "confirm");
    scorer([{ a: 11, b: 7 }, { a: 11, b: 9 }]);
    expect(screen.getByText("Match to North, games 2–0")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send final result" }));
    const sheet = sheetTitled("Send the final result?");
    expect(within(sheet).getByText("Game 2: 11 – 9")).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("button", { name: "Send final result", hidden: true }));
    expect(mock.score).toHaveBeenCalledWith(expect.objectContaining({ id: "m" }), "finalize");
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  describe("T8 (draft D47): game names and Game over?", () => {
    const t8 = { ...rules, per_game: [{ game: 1, name: "Open Doubles" }, { game: 3, name: "Deciding game", points: 21, confirm_end: true }] };
    it("the header names the game and its own target; a reached score asks Game over? instead of ending the game", () => {
      scorer([{ a: 11, b: 3 }, { a: 3, b: 11 }, { a: 21, b: 19 }], { scoring_rules: t8 });
      expect(screen.getByText(/Game 3 of 3 · Deciding game · to 21 · Games 1–1/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Add a point for North, now 21" })).toBeEnabled();
      const sheet = sheetTitled("Game over?");
      expect(within(sheet).getByText("21–19 · North wins game 3?")).toBeInTheDocument();
      fireEvent.click(within(sheet).getByRole("button", { name: "Keep playing", hidden: true }));
      expect(mock.score).not.toHaveBeenCalled();
      // The sheet is gone until the score changes; a visible button asks again.
      fireEvent.click(screen.getByRole("button", { name: "Game over?" }));
      fireEvent.click(within(sheetTitled("Game over?")).getByRole("button", { name: "Game over", hidden: true }));
      expect(mock.score).toHaveBeenCalledWith(expect.objectContaining({ id: "m" }), "end_game");
    });
    it("below the target it only says the scorer will confirm the end", () => {
      scorer([{ a: 11, b: 3 }, { a: 3, b: 11 }, { a: 20, b: 19 }], { scoring_rules: t8 });
      expect(screen.getByText("This game ends when you confirm it.")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Game over?", hidden: true })).not.toBeInTheDocument();
    });
    it("a confirmed game offers Send final result and a quiet Not over? Reopen game; points and Undo stop", () => {
      scorer([{ a: 11, b: 3 }, { a: 3, b: 11 }, { a: 23, b: 21, end: true }], { scoring_rules: t8 });
      expect(screen.getByText("Match to North, games 2–1")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Add a point for North, now 23" })).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: "Not over? Reopen game" }));
      expect(mock.score).toHaveBeenCalledWith(expect.objectContaining({ id: "m" }), "reopen_game");
    });
    it("an unsent Game over tap already shows the game as ended (offline)", () => {
      mock.items = [{ ...item("m", {}), label: "end_game", args: { match: "m", revision: "3", kind: "end_game", payload: "{}" } } as OutboxItem];
      scorer([{ a: 11, b: 3 }, { a: 3, b: 11 }, { a: 21, b: 19 }], { scoring_rules: t8 });
      expect(screen.getByText("Match to North, games 2–1")).toBeInTheDocument();
      expect(screen.getByText("1 change not sent yet")).toBeInTheDocument();
    });
  });

  describe("court picker on a phone (8 courts)", () => {
    const eight = () => {
      mock.state = { ...state(true, [fixture("m", "North", "South", { status: "playing", court_number: 2, games: [{ a: 3, b: 1 }], scoring_rules: rules })]), court_count: 8 };
      return render(<ScorerScreen initial={mock.state} userId="admin" />);
    };
    // jsdom has neither scrollIntoView nor matchMedia: stub both, then put things back.
    const scrolls = vi.fn();
    const original = Element.prototype.scrollIntoView;
    beforeEach(() => {
      scrolls.mockClear();
      Element.prototype.scrollIntoView = scrolls;
    });
    afterEach(() => {
      Element.prototype.scrollIntoView = original;
      vi.unstubAllGlobals();
    });

    it("every court is one unbreakable capsule; the row scrolls instead of squeezing them", () => {
      eight();
      const picker = screen.getByRole("group", { name: "Court" });
      expect(picker).toHaveClass("flex", "overflow-x-auto");
      const buttons = within(picker).getAllByRole("button");
      expect(buttons).toHaveLength(8);
      for (const button of buttons) {
        expect(button).toHaveClass("shrink-0", "whitespace-nowrap");
        expect(button.firstElementChild).toHaveClass("[overflow-wrap:normal]");
      }
      expect(buttons[1]).toHaveTextContent("Court 2 · Playing");
      expect(buttons[1]).toHaveAttribute("aria-pressed", "true");
    });

    it("scrolls the selected court into view on load; no smooth scroll with reduced motion", () => {
      eight();
      expect(scrolls).toHaveBeenCalledWith({ inline: "nearest", block: "nearest", behavior: "smooth" });
      expect(scrolls.mock.contexts[0]).toHaveTextContent("Court 2 · Playing");
      cleanup();
      scrolls.mockClear();
      vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query }) as MediaQueryList);
      eight();
      expect(scrolls).toHaveBeenCalledWith({ inline: "nearest", block: "nearest", behavior: "auto" });
    });
  });

  it("nothing on court: waits for the desk to call", () => {
    mock.state = state(false, []);
    render(<ScorerScreen initial={mock.state} userId="scorer" />);
    expect(screen.getByText("Waiting for the desk to call the next match on Court 1.")).toBeInTheDocument();
  });
});

describe("Sync chip (T7-15)", () => {
  const queued = (blocked?: string, match = "m") => ({ id: crypto.randomUUID(), sessionId: "k", kind: "tournament_score", createdAt: 0, label: "point", args: { match, ...(blocked ? { blocked } : {}) } }) as OutboxItem;
  it.each([
    [true, [], "saved", "Saved"],
    [true, [queued()], "sending", "Sending…"],
    [false, [], "offline", "Offline"],
    [false, [queued(), queued()], "offline", "Offline · 2 waiting"],
    // T7-QA-03: the point queued behind the blocked one is stopped too, as the scorer screen says; another match's point is not.
    [true, [queued("score_stale"), queued()], "blocked", "2 not sent"],
    [true, [queued("score_stale"), queued(), queued(undefined, "other")], "blocked", "2 not sent"],
    [false, [queued("score_stale", "x"), queued("score_stale", "y"), queued(undefined, "y")], "blocked", "3 not sent"],
  ] as const)("online %s with %j waiting: %s", (online, items, kind, words) => {
    expect(syncState(online, [...items])).toBe(kind);
    render(<SyncChip online={online} items={[...items]} />);
    expect(screen.getByRole("status")).toHaveTextContent(words);
  });
});

describe("Setup forms (pattern C, PD-4)", () => {
  it("a preset sends every setting, with the latest revision when only arrivals changed", async () => {
    const { rerender } = render(inDesk(<ScoringForm />));
    mock.state = { ...mock.state!, revision: 9 };
    rerender(inDesk(<ScoringForm />));
    fireEvent.click(screen.getByRole("radio", { name: /1 game to 15/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mock.desk).toHaveBeenCalledWith("settings", { courts: 2, rest: 0, points: 15, margin: 2, needed: 1, format: "side_out", confirmed: true, confirm_end: false, per_game: [] }, 9));
  });

  it("refuses to overwrite settings another screen changed, and says so above Save", async () => {
    const { rerender } = render(inDesk(<ScoringForm />));
    mock.state = { ...mock.state!, revision: 9, points: 15 };
    rerender(inDesk(<ScoringForm />));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("These settings changed on another screen. Reload to see them, then save again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
    expect(mock.desk).not.toHaveBeenCalled();
  });

  it("Custom checks its numbers on Save and puts the message by the field", () => {
    render(inDesk(<ScoringForm />));
    fireEvent.click(screen.getByRole("radio", { name: /Custom/ }));
    fireEvent.change(screen.getByLabelText("Points to win a game"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Enter a whole number from 1 to 99.")).toBeInTheDocument();
    expect(mock.desk).not.toHaveBeenCalled();
  });

  it("T8: Best of 5, the Deciding game shortcut and a game's own scoring are saved with the rules", async () => {
    render(inDesk(<ScoringForm />));
    fireEvent.click(screen.getByRole("radio", { name: /Best of 5 to 11/ }));
    expect(screen.getAllByRole("button", { name: /^Game \d/ })).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Name game 5 “Deciding game”" }));
    fireEvent.click(screen.getByRole("button", { name: /^Game 5 · Deciding game/ }));
    const sheet = sheetTitled("Game 5");
    expect(within(sheet).getByLabelText("Name (optional)")).toHaveValue("Deciding game");
    fireEvent.click(within(sheet).getByRole("switch", { name: /Use different scoring/, hidden: true }));
    fireEvent.change(within(sheet).getByLabelText("Points to win a game"), { target: { value: "21" } });
    fireEvent.click(within(sheet).getByRole("radio", { name: "Rally", hidden: true }));
    fireEvent.click(within(sheet).getByRole("switch", { name: /confirm the end of this game/, hidden: true }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Done", hidden: true }));
    expect(screen.getByRole("button", { name: /^Game 5 · Deciding game/ })).toHaveTextContent("to 21 · win by 2 · Rally · Game over? asked");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mock.desk).toHaveBeenCalledWith("settings", expect.objectContaining({
      points: 11, needed: 3, confirm_end: false,
      per_game: [{ game: 5, name: "Deciding game", points: 21, margin: 2, format: "rally", confirm_end: true }],
    }), 4));
  });

  it("T4: DreamBreaker fills Game 5 in one tap and can be edited before saving", async () => {
    render(inDesk(<ScoringForm />));
    fireEvent.click(screen.getByRole("radio", { name: /Best of 5 to 11/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Game 5/ }));
    const sheet = within(sheetTitled("Game 5"));
    fireEvent.click(sheet.getByRole("button", { name: "Use DreamBreaker preset", hidden: true }));
    expect(sheet.getByLabelText("Name (optional)")).toHaveValue("DreamBreaker");
    expect(sheet.getByLabelText("Points to win a game")).toHaveValue("21");
    expect(sheet.getByLabelText("Win by")).toHaveValue("2");
    expect(sheet.getByRole("radio", { name: "Rally", hidden: true })).toBeChecked();
    expect(sheet.getByRole("switch", { name: /confirm the end of this game/, hidden: true })).toBeChecked();
    // Line-ups (Kapatid Cup): the DreamBreaker is played by the whole team in a fixed order.
    expect(sheet.getByRole("radio", { name: "Whole team in order", hidden: true })).toBeChecked();
    fireEvent.change(sheet.getByLabelText("Win by"), { target: { value: "3" } });
    fireEvent.click(sheet.getByRole("button", { name: "Done", hidden: true }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mock.desk).toHaveBeenCalledWith("settings", expect.objectContaining({
      points: 11, margin: 2, needed: 3, confirm_end: false,
      per_game: [{ game: 5, name: "DreamBreaker", points: 21, margin: 3, format: "rally", confirm_end: true, lineup: "team" }],
    }), 4));
  });

  it("Line-ups: a game says who plays it; a pair may have an advisory category rule from the event's categories", async () => {
    render(inDesk(<ScoringForm />));
    fireEvent.click(screen.getByRole("radio", { name: /Best of 5 to 11/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Game 3/ }));
    const sheet = within(sheetTitled("Game 3"));
    expect(sheet.getByRole("radio", { name: "None", hidden: true })).toBeChecked();
    fireEvent.click(sheet.getByRole("radio", { name: "A pair", hidden: true }));
    fireEvent.click(await sheet.findByRole("radio", { name: "One from each of two categories", hidden: true }));
    fireEvent.click(sheet.getByRole("button", { name: "Done", hidden: true }));
    expect(sheet.getByText("Choose a category.")).toBeInTheDocument();
    const first = sheet.getByRole("group", { name: "First player", hidden: true });
    const second = sheet.getByRole("group", { name: /^Second player/, hidden: true });
    fireEvent.click(within(first).getByRole("radio", { name: "Intermediate", hidden: true }));
    fireEvent.click(within(second).getByRole("radio", { name: "Intermediate", hidden: true }));
    fireEvent.click(sheet.getByRole("button", { name: "Done", hidden: true }));
    expect(sheet.getByText("Choose two different categories.")).toBeInTheDocument();
    fireEvent.click(within(second).getByRole("radio", { name: "Beginner", hidden: true }));
    fireEvent.click(sheet.getByRole("button", { name: "Done", hidden: true }));
    expect(screen.getByRole("button", { name: /^Game 3/ })).toHaveTextContent("Pair · 1 Intermediate + 1 Beginner");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mock.desk).toHaveBeenCalledWith("settings", expect.objectContaining({
      per_game: [{ game: 3, lineup: "pair", rule: { kind: "mixed", categories: ["Intermediate", "Beginner"] } }],
    }), 4));
  });

  it("T8: rules for a game the match no longer has block Save with words, and can be removed", async () => {
    mock.state = { ...state(), needed: 3, per_game: [{ game: 5, name: "Deciding game" }] };
    render(inDesk(<ScoringForm />));
    fireEvent.click(screen.getByRole("radio", { name: /Best of 3 to 11/ }));
    expect(screen.getByText("Not in this match")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Some games have their own rules, but the match is now shorter.");
    expect(mock.desk).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove game 5 rules" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mock.desk).toHaveBeenCalledWith("settings", expect.objectContaining({ needed: 2, per_game: [] }), 4));
  });

  it("Scorers: each court has its own row, and Assign sends that court (T7-04)", async () => {
    render(inDesk(<ScorersPanel />));
    const court2 = screen.getByRole("listitem", { name: "Court 2" });
    fireEvent.click(court2.querySelector("button")!);
    fireEvent.change(screen.getByLabelText("Scorer’s email"), { target: { value: "ben@example.com" } });
    await run(async () => { fireEvent.click(screen.getByRole("button", { name: "Save scorer" })); });
    await waitFor(() => expect(mock.desk).toHaveBeenCalledWith("assign", { court: 2, email: "ben@example.com" }));
    expect(screen.getByRole("listitem", { name: "Court 1" })).toHaveTextContent("ana@example.com");
  });
});
