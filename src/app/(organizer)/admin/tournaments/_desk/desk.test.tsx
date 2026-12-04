import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DeskState } from "@/lib/tournament/desk";
import type { OutboxItem } from "@/lib/outbox/rules";
import { CourtsPanel } from "./CourtsPanel";
import { DeskProvider } from "./DeskContext";
import { ScoringForm } from "./SetupForms";
import { ScorersPanel } from "./SetupLists";
import { SyncChip, syncState } from "./SyncChip";

const mock = vi.hoisted(() => ({
  state: null as DeskState | null,
  desk: vi.fn<(...args: unknown[]) => Promise<string | null>>(async () => null),
  score: vi.fn(),
  discard: vi.fn(),
}));
vi.mock("@/lib/tournament/useTournamentDesk", () => ({
  useTournamentDesk: () => ({ ...mock, items: [], online: true, busy: false, refresh: async () => mock.state }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/", useParams: () => ({}) }));

function state(admin = false): DeskState {
  return {
    id: "event", name: "Dummy event", revision: 4, admin, court_count: 2, rest: 0, points: 11, margin: 2, needed: 2, format: "side_out", confirmed: true,
    teams: [], assignments: [{ court: 1, user: "d4470000-0000-0000-0000-000000000002", ...(admin ? { email: "ana@example.com" } : {}) }], audit: [],
    fixtures: [{ id: "match", team_a: "a", team_b: "b", name_a: "North", name_b: "South", pool_number: 3, round_number: 1, status: "playing", court_number: 1, score_revision: 2, games: [{ a: 0, b: 0 }], scoring_rules: { points: 11, margin: 2, games: 2, format: "side_out" }, winner: null, finished_at: null, ineligible: null }],
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  mock.state = state();
});
const courts = () => <CourtsPanel state={mock.state!} items={[]} busy={false} online score={mock.score} discard={mock.discard} act={mock.state!.admin ? mock.desk : undefined} />;
const inDesk = (ui: ReactNode) => <DeskProvider initial={mock.state!} userId="admin">{ui}</DeskProvider>;

describe("T3 court and desk boundaries (Courts view)", () => {
  it("offers assigned scorers labeled points and current game without desk controls", () => {
    mock.state!.fixtures[0].games = [{ a: 0, b: 1 }];
    render(courts());
    expect(screen.queryByRole("region", { name: "Waiting to play" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Scheduled" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Scorers:/)).not.toBeInTheDocument();
    expect(screen.getByTestId("score-match-0")).toHaveTextContent("Game 1: 0 – 1");
    fireEvent.click(screen.getByRole("button", { name: "Add 1 point: North" }));
    expect(mock.score).toHaveBeenCalledWith(mock.state!.fixtures[0], "point", { side: "a", delta: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Correct −1 point: South" }));
    expect(mock.score).toHaveBeenLastCalledWith(mock.state!.fixtures[0], "point", { side: "b", delta: -1 });
  });

  it("distinguishes a completed game from a completed match and asks before finalizing", () => {
    mock.state!.fixtures[0].games = [{ a: 11, b: 0 }];
    const { rerender } = render(courts());
    expect(screen.getByRole("button", { name: "Start next game" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Finalize match and release court" })).not.toBeInTheDocument();
    mock.state = { ...mock.state!, fixtures: [{ ...mock.state!.fixtures[0], games: [{ a: 11, b: 0 }, { a: 11, b: 9 }] }] };
    rerender(courts());
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Finalize match and release court" }));
    expect(mock.score).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Finalize match and release court" }));
    expect(mock.score).toHaveBeenCalledWith(mock.state.fixtures[0], "finalize");
    confirm.mockRestore();
  });

  it("desk: each court names its scorer by email, and Call uses the court picked on Courts (T7-04, PD-9)", () => {
    mock.state = state(true);
    mock.state.fixtures.push({ ...mock.state.fixtures[0], id: "next", name_a: "East", name_b: "West", status: "scheduled", court_number: null, pool_number: 2 });
    render(courts());
    expect(screen.getByText("Scorers: ana@example.com")).toBeInTheDocument();
    expect(screen.getByText("Scorers: No scorer")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("d4470000");
    // Pools are letters (PD-10): pool 2 is Pool B.
    expect(screen.getByText("Pool B · Round 1")).toBeInTheDocument();
    // Court 1 is busy, so the picker starts on the first free court.
    expect(screen.getByLabelText("Call to court")).toHaveValue("2");
    fireEvent.click(screen.getByRole("button", { name: "Call match · Court 2" }));
    expect(mock.desk).toHaveBeenCalledWith("call", { match: "next", court: 2 });
  });
});

describe("Sync chip (T7-15)", () => {
  const item = (blocked?: string) => ({ id: crypto.randomUUID(), sessionId: "k", kind: "tournament_score", createdAt: 0, label: "point", args: { match: "m", ...(blocked ? { blocked } : {}) } }) as OutboxItem;
  it.each([
    [true, [], "saved", "Saved"],
    [true, [item()], "sending", "Sending…"],
    [false, [], "offline", "Offline"],
    [false, [item(), item()], "offline", "Offline · 2 waiting"],
    [true, [item("score_stale"), item()], "blocked", "1 not sent"],
  ] as const)("online %s with %j waiting: %s", (online, items, kind, words) => {
    expect(syncState(online, [...items])).toBe(kind);
    render(<SyncChip online={online} items={[...items]} />);
    expect(screen.getByRole("status")).toHaveTextContent(words);
  });
});

describe("Setup forms (pattern C, PD-4)", () => {
  it("a preset sends every setting, with the latest revision when only arrivals changed", async () => {
    mock.state = state(true);
    const { rerender } = render(inDesk(<ScoringForm />));
    mock.state = { ...mock.state, revision: 9 };
    rerender(inDesk(<ScoringForm />));
    fireEvent.click(screen.getByRole("radio", { name: /1 game to 15/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mock.desk).toHaveBeenCalledWith("settings", { courts: 2, rest: 0, points: 15, margin: 2, needed: 1, format: "side_out", confirmed: true }, 9));
  });

  it("refuses to overwrite settings another screen changed, and says so above Save", async () => {
    mock.state = state(true);
    const { rerender } = render(inDesk(<ScoringForm />));
    mock.state = { ...mock.state, revision: 9, points: 15 };
    rerender(inDesk(<ScoringForm />));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("These settings changed on another screen. Reload to see them, then save again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
    expect(mock.desk).not.toHaveBeenCalled();
  });

  it("Custom checks its numbers on Save and puts the message by the field", () => {
    mock.state = state(true);
    render(inDesk(<ScoringForm />));
    fireEvent.click(screen.getByRole("radio", { name: /Custom/ }));
    fireEvent.change(screen.getByLabelText("Points to win a game"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Enter a whole number from 1 to 99.")).toBeInTheDocument();
    expect(mock.desk).not.toHaveBeenCalled();
  });

  it("Scorers: each court has its own row, and Assign sends that court (T7-04)", async () => {
    mock.state = state(true);
    render(inDesk(<ScorersPanel />));
    const court2 = screen.getByRole("listitem", { name: "Court 2" });
    fireEvent.click(court2.querySelector("button")!);
    fireEvent.change(screen.getByLabelText("Scorer’s email"), { target: { value: "ben@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Save scorer" }));
    await waitFor(() => expect(mock.desk).toHaveBeenCalledWith("assign", { court: 2, email: "ben@example.com" }));
    expect(screen.getByRole("listitem", { name: "Court 1" })).toHaveTextContent("ana@example.com");
  });
});
