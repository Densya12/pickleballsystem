import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicBoard, PublicMatch } from "./types";

const state = vi.hoisted(() => ({ delayed: false, checkedAt: null as number | null }));
vi.mock("./useBoard", () => ({ useBoard: (_code: string, initial: unknown) => ({ board: initial, delayed: state.delayed, checkedAt: state.checkedAt, refresh: vi.fn() }) }));
import { bracketPages, TournamentBoard, tvSlides } from "./Board";

const match = (ref: string, a: string, b: string, extra: Partial<PublicMatch> = {}): PublicMatch => ({
  ref, a, b, stage: "pool", pool: 1, round: 1, court: null, status: "scheduled", games: [], rules: { points: 11, margin: 2, games: 1 },
  winner: null, finished_at: null, needs_review: false, outcome: null, ...extra,
});
function board(extra: Partial<PublicBoard> = {}): PublicBoard {
  const teams = ["n", "s", "e", "w"].map((ref) => ({ ref, name: { n: "North", s: "South", e: "East", w: "West" }[ref]! }));
  const row = (team: string, rank: number) => ({ team, rank, played: 1, wins: rank === 1 ? 1 : 0, losses: rank === 1 ? 0 : 1, scored: 11, conceded: 5, difference: rank === 1 ? 6 : -6, eligible: true, unresolved: false });
  return {
    code: "c", version: 1, generated_at: "2026-12-05T08:00:00Z", event: { name: "Dummy Cup", date: null, courts: 6, players_visible: false }, teams,
    matches: [
      match("m1", "n", "s", { status: "playing", court: 1, games: [{ a: 7, b: 5 }] }),
      match("m2", "e", "w", { status: "finished", games: [{ a: 11, b: 4 }], winner: "e", finished_at: "2026-12-05T07:50:00Z" }),
    ],
    standings: [1, 2, 3, 4, 5].map((number) => ({ number, complete: false, rows: [row("n", 1), row("s", 2)] })),
    qualifiers: [{ team: "n", pool: 1, position: 1, seed: 1 }], bracket: [], outcomes: [], champion: null, rules_confirmed: true,
    qualification_pending: false, qualification_state: "unsettled", director_reviewed: false, up_next: [],
    ...extra,
  };
}

beforeEach(() => { state.delayed = false; state.checkedAt = null; });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("tvSlides (PD-12)", () => {
  it("4 courts a page, then up to 4 pools a page, then the bracket when there is one", () => {
    const slides = tvSlides(board());
    expect(slides.map((s) => [s.view, s.items.length])).toEqual([["courts", 4], ["courts", 2], ["pools", 4], ["pools", 1]]);
    // The busy court comes first.
    expect(slides[0].items[0]).toBe(1);
    const withBracket = tvSlides(board({ bracket: [{ ref: "b", round: 1, position: 1, stage: "final", a: "n", b: "e", winner: null, match: null, bye: false, settled: false, source_a: {}, source_b: {}, director_reviewed: false }] }));
    expect(withBracket.at(-1)!.view).toBe("bracket");
  });
});

/** A single-elimination bracket for `size` slots (a power of two), with an optional third-place match. */
function bracket(size: number, third = false): PublicBoard["bracket"] {
  const out: PublicBoard["bracket"] = [];
  const names: Record<number, string> = { 2: "final", 4: "semifinal", 8: "quarterfinal" };
  for (let round = 1, matches = size / 2; matches >= 1; round++, matches /= 2) {
    for (let position = 1; position <= matches; position++) {
      out.push({ ref: `r${round}-${position}`, round, position, stage: names[matches * 2] ?? `round_of_${matches * 2}`, a: null, b: null, winner: null, match: null, bye: false, settled: false, source_a: {}, source_b: {}, director_reviewed: false });
    }
    if (matches === 1 && third) out.push({ ref: `r${round}-third`, round, position: 2, stage: "third_place", a: null, b: null, winner: null, match: null, bye: false, settled: false, source_a: {}, source_b: {}, director_reviewed: false });
  }
  return out;
}

describe("bracketPages (T7-QA-01)", () => {
  const sizes = (pages: string[][]) => pages.map((p) => p.length);
  it("16 qualifiers: Round of 16 on its own page, then Quarterfinal to Final", () => {
    const pages = bracketPages(bracket(16, true));
    expect(sizes(pages)).toEqual([8, 4 + 2 + 2]);
    expect(pages[0].every((ref) => ref.startsWith("r1-"))).toBe(true);
    expect(pages[1]).toContain("r4-1");
  });
  it("4 to 64 teams: every match on exactly one page, no page over 8 matches or 4 per round", () => {
    for (const size of [4, 8, 16, 32, 64]) {
      const all = bracket(size, true);
      const pages = bracketPages(all);
      expect(pages.flat().sort()).toEqual(all.map((n) => n.ref).sort());
      for (const page of pages) {
        const rounds = new Set(page.map((ref) => all.find((n) => n.ref === ref)!.round));
        expect(page.length).toBeLessThanOrEqual(rounds.size === 1 ? 8 : 16);
        expect(rounds.size).toBeLessThanOrEqual(4);
        if (rounds.size > 1) for (const r of rounds) expect(all.filter((n) => n.round === r).length).toBeLessThanOrEqual(4);
      }
    }
    expect(sizes(bracketPages(bracket(4)))).toEqual([3]);
    expect(sizes(bracketPages(bracket(64)))).toEqual([8, 8, 8, 8, 8, 8, 8, 4 + 2 + 1]);
  });
  it("the TV rotates through every bracket page, 10 s each", () => {
    const slides = tvSlides(board({ bracket: bracket(16) }));
    expect(slides.filter((s) => s.view === "bracket").map((s) => s.nodes!.length)).toEqual([8, 7]);
  });
});

describe("phone board (PD-13)", () => {
  it("a quiet Live line with the time; details and Check now behind a tap; tabs Courts · Pools · Bracket", () => {
    state.checkedAt = Date.parse("2026-12-05T11:45:00Z");
    render(<TournamentBoard code="c" initial={board()} />);
    expect(screen.getByRole("status")).toHaveTextContent(/^Live · updated 7:45/);
    expect(screen.queryByRole("button", { name: "Check now" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Update details/ }));
    expect(screen.getByRole("button", { name: "Check now" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Courts" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("public-score-m1")).toHaveTextContent("Game 1: 7 – 5");
    expect(screen.getByRole("region", { name: "Latest results" })).toHaveTextContent("Match winner: East");
    fireEvent.click(screen.getByRole("button", { name: "Pools" }));
    expect(within(screen.getAllByTestId("public-standing-n")[0]).getByText("Qualifies")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Bracket" }));
    expect(screen.getByText("Bracket not confirmed.")).toBeInTheDocument();
  });

  it("'Updates delayed' stays loud", () => {
    state.delayed = true;
    render(<TournamentBoard code="c" initial={board()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Updates delayed — showing last saved view");
  });
});

describe("TV (PD-12)", () => {
  const motion = (reduce: boolean) => vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q.includes("reduce"), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const slide = () => document.querySelector("main")!.getAttribute("data-slide");

  it("no controls until the mouse moves; rotates Courts 20 s, then Pools 10 s; Pause stops it", () => {
    motion(false);
    vi.useFakeTimers();
    render(<TournamentBoard code="c" initial={board()} tv link="https://example.com/t/c" qr="<svg></svg>" />);
    const controls = document.querySelector("[data-tv-controls]")!;
    expect(controls).toHaveAttribute("data-tv-controls", "hidden");
    expect(screen.getByRole("complementary", { name: "Scan to follow on your phone" })).toHaveTextContent("example.com/t/c");
    act(() => { vi.advanceTimersByTime(19_000); });
    expect(slide()).toBe("courts");
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(screen.getByText("Courts · 2 / 4")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(slide()).toBe("pools");
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.getByText("Pools · 4 / 4")).toBeInTheDocument();
    fireEvent.mouseMove(window);
    expect(controls).toHaveAttribute("data-tv-controls", "shown");
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByText("Pools · 4 / 4")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play" })).toHaveAttribute("aria-pressed", "false");
  });

  it("a poll that re-renders the board does not restart the slide timer", () => {
    motion(false);
    vi.useFakeTimers();
    const { rerender } = render(<TournamentBoard code="c" initial={board()} tv />);
    for (let s = 0; s < 4; s++) {
      act(() => { vi.advanceTimersByTime(5_000); });
      rerender(<TournamentBoard code="c" initial={board({ version: s + 2 })} tv />);
    }
    expect(screen.getByText("Courts · 2 / 4")).toBeInTheDocument();
  });

  it("pauses while a control has focus", () => {
    motion(false);
    vi.useFakeTimers();
    render(<TournamentBoard code="c" initial={board()} tv />);
    fireEvent.focus(screen.getByRole("button", { name: "Pause" }));
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByText("Courts · 1 / 4")).toBeInTheDocument();
    expect(document.querySelector("[data-tv-controls]")).toHaveAttribute("data-tv-controls", "shown");
  });

  it("keeps 'Director review required' in view next to a champion", () => {
    motion(false);
    render(<TournamentBoard code="c" initial={board({ champion: "n", qualification_pending: true })} tv />);
    expect(screen.getByText("Champion: North")).toBeInTheDocument();
    expect(screen.getByText("Director review required")).toBeInTheDocument();
  });

  it("starts paused with reduced motion; Play starts it", () => {
    motion(true);
    vi.useFakeTimers();
    render(<TournamentBoard code="c" initial={board()} tv />);
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByText("Courts · 1 / 4")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(screen.getByText("Courts · 2 / 4")).toBeInTheDocument();
  });
});
