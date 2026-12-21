import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PAGE_LANG_ATTR } from "@/lib/i18n/locale";
import { PAGE_THEME_ATTR, PAGE_THEME_FORCE_ATTR } from "@/lib/theme/theme";
import type { PublicBoard, PublicMatch } from "./types";

const state = vi.hoisted(() => ({ delayed: false, checkedAt: null as number | null }));
vi.mock("./useBoard", () => ({ useBoard: (_code: string, initial: unknown) => ({ board: initial, delayed: state.delayed, checkedAt: state.checkedAt, refresh: vi.fn() }) }));
import { bracketPages, TournamentBoard, tvPages } from "./Board";
import { BracketView } from "./views";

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

beforeEach(() => {
  state.delayed = false; state.checkedAt = null;
  HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close ??= function () { this.removeAttribute("open"); };
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("tvPages (v22 §6, UD-12)", () => {
  const courts = (n: number, extra: Partial<PublicBoard> = {}) => tvPages(board({ event: { name: "Dummy Cup", date: null, courts: n, players_visible: false }, ...extra })).filter((x) => x.view === "courts").map((x) => x.items);
  it("every court on one page up to eight, then 4 pools a page (A–D, E), then the bracket once the knockout exists", () => {
    const pages = tvPages(board());
    expect(pages.map((x) => [x.view, x.items.length])).toEqual([["courts", 6], ["pools", 4], ["pools", 1]]);
    expect(pages[0].items).toEqual([1, 2, 3, 4, 5, 6]);
    const withBracket = tvPages(board({ bracket: [{ ref: "b", round: 1, position: 1, stage: "final", a: "n", b: "e", winner: null, match: null, bye: false, settled: false, source_a: {}, source_b: {}, director_reviewed: false }] }));
    expect(withBracket.at(-1)!.view).toBe("bracket");
    expect(courts(8)).toEqual([[1, 2, 3, 4, 5, 6, 7, 8]]);
    expect(courts(16)).toEqual([Array.from({ length: 8 }, (_, i) => i + 1), Array.from({ length: 8 }, (_, i) => i + 9)]);
  });
  it("fewer pools a page when they don't fit (T8 batch 4): 2 a page, then 1", () => {
    const pools = (perPage: number) => tvPages(board(), perPage).filter((x) => x.view === "pools").map((x) => x.items);
    expect(pools(2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(pools(1)).toEqual([[1], [2], [3], [4], [5]]);
  });
  it("17 courts: three pages (6 + 6 + 5), busy courts first, in number order on each page", () => {
    const pages = courts(17, { matches: [match("m1", "n", "s", { status: "playing", court: 17, games: [{ a: 1, b: 0 }] })] });
    expect(pages.map((x) => x.length)).toEqual([6, 6, 5]);
    expect(pages[0]).toEqual([1, 2, 3, 4, 5, 17]);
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
  it("the TV has a page for every bracket page", () => {
    const pages = tvPages(board({ bracket: bracket(16) }));
    expect(pages.filter((x) => x.view === "bracket").map((x) => x.nodes!.length)).toEqual([8, 7]);
  });
});

describe("phone board (PD-13)", () => {
  it("a quiet Live line with the time; details and Check now behind a tap; tabs Courts · Pools · Bracket", () => {
    state.checkedAt = Date.parse("2026-12-05T11:45:00Z");
    render(<TournamentBoard code="c" initial={board()} />);
    expect(screen.getByRole("status")).toHaveTextContent(/^Updated 7:45/);
    expect(screen.queryByRole("button", { name: "Check now" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Update details/ }));
    expect(screen.getByRole("button", { name: "Check now" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Courts" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("public-score-m1")).toHaveTextContent(/^Games 0–0 · Game 1$/);
    const playing = screen.getByTestId("public-match-m1");
    expect(playing.querySelector('[data-score-tone="lead"]')).toHaveTextContent(/^7$/);
    expect(playing.querySelector('[data-score-tone="trail"]')).toHaveTextContent(/^5$/);
    expect(screen.getByRole("region", { name: "Latest results" })).toHaveTextContent("Match winner: East");
    fireEvent.click(screen.getByRole("tab", { name: "Pools" }));
    expect(within(screen.getAllByTestId("public-standing-n")[0]).getByText("Qualifies")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Bracket" }));
    expect(screen.getByText("Bracket not confirmed.")).toBeInTheDocument();
  });

  it("G± only when the event ranks by games (T8 batch 2, RD-7)", () => {
    const games = (r: PublicBoard["standings"][number]["rows"][number]) => ({ ...r, games_won: r.rank === 1 ? 2 : 0, games_lost: r.rank === 1 ? 0 : 2, game_difference: r.rank === 1 ? 2 : -2 });
    const withGames = (tiebreakers?: string[]) => board({ tiebreakers, standings: board().standings.map((s) => ({ ...s, rows: s.rows.map(games) })) });
    const { unmount } = render(<TournamentBoard code="c" initial={withGames(["head_to_head", "point_difference"])} />);
    fireEvent.click(screen.getByRole("tab", { name: "Pools" }));
    expect(screen.queryAllByRole("columnheader", { name: "Game difference" })).toHaveLength(0);
    unmount();
    render(<TournamentBoard code="c" initial={withGames(["head_to_head_pair", "game_difference", "point_difference"])} />);
    fireEvent.click(screen.getByRole("tab", { name: "Pools" }));
    expect(screen.getAllByRole("columnheader", { name: "Game difference" })[0]).toHaveTextContent("G±");
    expect(within(screen.getAllByTestId("public-standing-n")[0]).getAllByRole("cell").at(-2)).toHaveTextContent("+2");
    expect(within(screen.getAllByTestId("public-standing-s")[0]).getAllByRole("cell").at(-2)).toHaveTextContent("-2");
  });

  it("Drawn after the quarterfinals until the desk draws the semifinals, on the phone and the TV (T8 batch 3)", () => {
    const drawn = bracket(8).map((n) => (n.stage === "semifinal" ? { ...n, source_a: { draw: true }, source_b: { draw: true } } : n));
    const { unmount } = render(<TournamentBoard code="c" initial={board({ bracket: drawn })} />);
    fireEvent.click(screen.getByRole("tab", { name: "Bracket" }));
    expect(screen.getAllByText("Drawn after the quarterfinals")).toHaveLength(4);
    unmount();
    render(<BracketView board={board({ bracket: drawn })} tv />);
    expect(screen.getAllByText("Drawn after the quarterfinals")).toHaveLength(4);
  });

  it("'Updates delayed' stays loud", () => {
    state.delayed = true;
    render(<TournamentBoard code="c" initial={board()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Updates delayed — showing last saved view");
  });
});

describe("TV (v22 §6, UD-12; supersedes PD-12)", () => {
  const view = () => document.querySelector("main")!.getAttribute("data-view");
  const controls = () => screen.getByRole("navigation", { name: "TV controls" });
  const press = (key: string) => act(() => { fireEvent.keyDown(window, { key }); });
  const show = (name: string) => fireEvent.click(within(controls()).getByRole("button", { name }));
  /** The board after the desk calls `ref` to `court`. */
  const called = (version: number, ...calls: [string, string, string, number][]) => board({
    version, matches: [...board().matches, ...calls.map(([ref, a, b, court]) => match(ref, a, b, { status: "called", court }))],
  });

  it("no auto-slide: opens on Courts and stays; the controls row has aria-pressed views", () => {
    vi.useFakeTimers();
    render(<TournamentBoard code="c" initial={board()} tv link="https://example.com/t/c" qr="<svg></svg>" />);
    expect(view()).toBe("courts");
    act(() => { vi.advanceTimersByTime(5 * 60_000); });
    expect(view()).toBe("courts");
    expect(within(controls()).getAllByRole("button", { pressed: true }).map((b) => b.textContent)).toEqual(["Courts"]);
    // Short labels on the TV (the pill must fit the header's line); the accessible names stay whole.
    expect(within(controls()).getAllByRole("button").map((b) => b.textContent).slice(0, 3)).toEqual(["Courts", "Pools", ""]);
    expect(within(controls()).getAllByRole("button").slice(0, 3).map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Courts", "Pools", "Follow on your phone"]);
    // The TV follows the board's display: no theme or language switch, and no Pause or Play any more.
    expect(within(controls()).queryByRole("button", { name: /theme/i })).not.toBeInTheDocument();
    expect(within(controls()).queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pause" })).not.toBeInTheDocument();
    // No QR in the header: it has its own view.
    expect(within(document.querySelector("main > header") as HTMLElement).queryByRole("img")).not.toBeInTheDocument();
    show("Follow on your phone");
    const follow = screen.getByRole("dialog", { name: "Follow on your phone" });
    expect(within(follow).getByRole("img", { name: "Scan to open the public tournament board" })).toBeInTheDocument();
    expect(follow).toHaveTextContent("example.com/t/c");
    expect(follow).toHaveTextContent("Live scores, courts and standings on your phone. No sign-in.");
    expect(view()).toBe("courts");
    expect(within(follow).getByRole("button", { name: "Copy link" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open phone board" })).not.toBeInTheDocument();
  });

  it("← → step through views and pages (wrapping); Home goes back to Courts; ‹ › page buttons when a view has pages", () => {
    render(<TournamentBoard code="c" initial={board()} tv link="https://example.com/t/c" qr="<svg></svg>" />);
    press("ArrowRight");
    expect(view()).toBe("pools");
    expect(screen.getByTestId("tv-page")).toHaveTextContent("Pools · 1 / 2");
    expect(within(controls()).getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(within(controls()).getByRole("button", { name: "Next page" })).toBeEnabled();
    press("ArrowRight");
    expect(screen.getByTestId("tv-page")).toHaveTextContent("Pools · 2 / 2");
    expect(screen.getAllByRole("region", { name: /^Pool [A-E]$/ }).map((r) => r.getAttribute("aria-label"))).toEqual(["Pool E"]);
    press("ArrowRight");
    expect(view()).toBe("courts");
    expect(screen.queryByTestId("tv-page")).not.toBeInTheDocument();
    press("ArrowLeft");
    expect(view()).toBe("pools");
    fireEvent.click(within(controls()).getByRole("button", { name: "Pools" }));
    expect(screen.getByTestId("tv-page")).toHaveTextContent("Pools · 1 / 2");
    fireEvent.click(within(controls()).getByRole("button", { name: "Next page" }));
    expect(screen.getByTestId("tv-page")).toHaveTextContent("Pools · 2 / 2");
    expect(within(controls()).getByRole("button", { name: "Next page" })).toBeDisabled();
    fireEvent.click(within(controls()).getByRole("button", { name: "Previous page" }));
    expect(screen.getByTestId("tv-page")).toHaveTextContent("Pools · 1 / 2");
    press("Home");
    expect(view()).toBe("courts");
  });

  it("keys typed in a form field or with a modifier don't move the TV", () => {
    render(<><input aria-label="Dummy field" /><TournamentBoard code="c" initial={board()} tv /></>);
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Dummy field" }), { key: "ArrowRight" });
    act(() => { fireEvent.keyDown(window, { key: "ArrowRight", ctrlKey: true }); });
    expect(view()).toBe("courts");
  });

  it("TP2: the controls and the admin's Back link hide after 8 s, come back on any key or pointer, hide 5 s later, and stay while keyboard focus is inside", () => {
    vi.useFakeTimers();
    render(<TournamentBoard code="c" initial={board()} tv back={{ desk: "d", href: "/admin/tournaments/d" }} />);
    const main = document.querySelector("main")!;
    const hidden = () => main.getAttribute("data-controls") === "hidden";
    // Both are marked as the chrome that hides (globals.css), and stay in the page (nothing moves).
    expect(controls()).toHaveAttribute("data-tv-chrome");
    expect(screen.getByRole("link", { name: "Back to Dummy Cup" })).toBeInTheDocument();
    expect(hidden()).toBe(false);
    act(() => { vi.advanceTimersByTime(8_000); });
    expect(hidden()).toBe(true);
    expect(controls()).toBeInTheDocument();
    // Any key (a remote's OK) brings them back; the arrows still page while they are hidden.
    act(() => { fireEvent.keyDown(window, { key: "Enter" }); });
    expect(hidden()).toBe(false);
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(hidden()).toBe(true);
    press("ArrowRight");
    expect(view()).toBe("pools");
    expect(hidden()).toBe(false);
    act(() => { vi.advanceTimersByTime(5_000); });
    act(() => { fireEvent.pointerMove(window); });
    expect(hidden()).toBe(false);
    // Keyboard focus inside the row keeps it on screen; when focus leaves, 5 s more.
    const button = within(controls()).getByRole("button", { name: "Courts" });
    const visible = vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) { return selector === ":focus-visible" ? this === button : false; });
    try { act(() => { button.focus(); }); } finally { visible.mockRestore(); }
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(hidden()).toBe(false);
    act(() => { button.blur(); });
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(hidden()).toBe(true);
  });

  it("TP2: a mouse click leaves no focus pin, and the fullscreen error keeps the controls on screen", async () => {
    vi.useFakeTimers();
    render(<TournamentBoard code="c" initial={board()} tv />);
    const main = document.querySelector("main")!;
    // Clicked with a mouse, a button has focus but no focus ring (jsdom treats :focus-visible as :focus, so a browser's answer is mocked).
    const pools = within(controls()).getByRole("button", { name: "Pools" });
    const ring = vi.spyOn(Element.prototype, "matches").mockReturnValue(false);
    try { act(() => { pools.focus(); fireEvent.click(pools); }); } finally { ring.mockRestore(); }
    act(() => { vi.advanceTimersByTime(8_000); });
    expect(main.getAttribute("data-controls")).toBe("hidden");
    // Fullscreen refused: the error shows and the row stays.
    Object.defineProperty(document.documentElement, "requestFullscreen", { configurable: true, value: () => Promise.reject(new Error("no")) });
    await act(async () => { fireEvent.click(within(controls()).getByRole("button", { name: "Enter fullscreen" })); });
    expect(screen.getByText("Fullscreen is unavailable. Use your browser’s fullscreen control.")).toBeInTheDocument();
    expect(screen.getByText(/Fullscreen is unavailable/)).toHaveAttribute("role", "status");
    act(() => { vi.advanceTimersByTime(4000); });
    expect(screen.queryByText(/Fullscreen is unavailable/)).not.toBeInTheDocument();
  });

  /** 2 courts (1 playing), `n` matches suggested: Court 2 is free, so the first is its Next here and the rest wait. */
  const queued = (n: number, extra: Partial<PublicBoard["event"]> = {}) => {
    const teams = ["n", "s", "e", "w"];
    const ms = Array.from({ length: n }, (_, i) => match(`q${i + 1}`, teams[i % 4], teams[(i + 1) % 4]));
    return board({
      event: { name: "Dummy Cup", date: null, courts: 2, players_visible: false, ...extra },
      matches: [board().matches[0], ...ms], up_next: ms.map((m) => ({ match: m.ref, kind: "suggested" as const })),
    });
  };
  const laterItems = () => [...document.querySelectorAll("[data-later-item]")].map((li) => li.querySelector("p")!.textContent);

  it("Matte scrolls 400 layout px in 10 seconds with controls visible, and pauses for Space and the QR modal", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      disconnect() {}
    });
    const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(400);
    try {
      render(<TournamentBoard code="c" initial={queued(8)} tv link="http://localhost:3000/t/c" />);
      const track = screen.getByRole("group", { name: "Coming up" }).querySelector("[data-marquee]");
      expect(track).toHaveStyle({ animationDuration: "10s", animationPlayState: "running" });
      expect(controls()).toBeVisible();
      fireEvent.keyDown(window, { key: " " });
      expect(track).toHaveStyle({ animationPlayState: "paused" });
      fireEvent.keyDown(window, { key: " " });
      expect(track).toHaveStyle({ animationPlayState: "running" });
      fireEvent.click(within(controls()).getByRole("button", { name: "Follow on your phone" }));
      expect(track).toHaveStyle({ animationPlayState: "paused" });
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
      expect(track).toHaveStyle({ animationPlayState: "running" });
    } finally {
      width.mockRestore();
    }
  });

  it("TQ4: Later is the queue minus the Next here matches, 3 a set in 3 columns, each Waiting for a court, with 1/3; never a live region", () => {
    render(<TournamentBoard code="c" initial={queued(8)} tv />);
    // q1 (North vs South) is Court 2's Next here, so the ticker starts at q2: 7 matches, 3 sets.
    expect(screen.getByRole("article", { name: "Court 2" })).toHaveTextContent("Next hereNorth vs South");
    const later = screen.getByRole("group", { name: "Coming up" });
    expect(later.querySelector("ol")).toHaveClass("matte-ticker-sets");
    expect(laterItems()).toEqual(["South vs East", "East vs West", "West vs North"]);
    for (const li of later.querySelectorAll("[data-later-item]")) {
      expect(li.querySelector(".sr-only")).toHaveTextContent("Waiting for a court");
    }
    expect(later.querySelector("[data-later-page]")).toHaveTextContent("1/3Set 1 of 3");
    // Not announced every 8 s: no live region in or around it.
    expect(later.closest("[aria-live]")).toBeNull();
    expect(later.querySelector("[aria-live], [role='status'], [role='log'], [role='marquee']")).toBeNull();
    // Swapped, never scrolled: a fade only with motion allowed (motion-safe classes), no marquee, animation or scrolling.
    const set = later.querySelector("ol")!;
    expect(set.className.split(" ").filter((c) => /transition|duration|starting:/.test(c)).every((c) => c.startsWith("motion-safe:"))).toBe(true);
    expect(later.innerHTML).not.toMatch(/marquee|overflow-(x-)?(auto|scroll)|animate-/);
  });

  it("TQ4: the sets change every 8 s, but only while the controls are hidden; a set gets its full 8 s after they hide", () => {
    vi.useFakeTimers();
    render(<TournamentBoard code="c" initial={queued(8)} tv />);
    const page = () => document.querySelector("[data-later-page] [aria-hidden]")!.textContent;
    // The controls show for the first 8 s: no paging.
    act(() => { vi.advanceTimersByTime(7_999); });
    expect(page()).toBe("1/3");
    act(() => { vi.advanceTimersByTime(1); });
    expect(document.querySelector("main")).toHaveAttribute("data-controls", "hidden");
    act(() => { vi.advanceTimersByTime(8_000); });
    expect(page()).toBe("2/3");
    expect(laterItems()).toEqual(["North vs South", "South vs East", "East vs West"]);
    // A key brings the controls back: the set waits while they show (5 s), then gets its full 8 s.
    act(() => { fireEvent.keyDown(window, { key: "Enter" }); });
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(page()).toBe("2/3");
    act(() => { vi.advanceTimersByTime(7_999); });
    expect(page()).toBe("2/3");
    act(() => { vi.advanceTimersByTime(1); });
    expect(page()).toBe("3/3");
    expect(laterItems()).toEqual(["West vs North"]);
    act(() => { vi.advanceTimersByTime(8_000); });
    expect(page()).toBe("1/3");
  });

  it("TQ4: one set doesn't page and has no 1/3; an empty queue leaves the row empty at its height", () => {
    vi.useFakeTimers();
    const { unmount } = render(<TournamentBoard code="c" initial={queued(3)} tv />);
    expect(laterItems()).toEqual(["South vs East", "East vs West"]);
    expect(document.querySelector("[data-later-page]")).toBeNull();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(laterItems()).toEqual(["South vs East", "East vs West"]);
    unmount();
    render(<TournamentBoard code="c" initial={queued(1)} tv />);
    expect(screen.queryByRole("group", { name: "Coming up" })).not.toBeInTheDocument();
    const footer = document.querySelector("main > footer")!;
    expect(footer).toBeEmptyDOMElement();
    expect(footer).toHaveClass("matte-tv-footer");
  });

  it("Matte reserves its header zones, with admin Back above the title and persistent metadata", () => {
    render(<TournamentBoard code="c" initial={queued(8)} tv back={{ desk: "d", href: "/admin/tournaments/d" }} />);
    const header = screen.getByRole("banner");
    const pill = controls();
    const metadata = header.querySelector("[data-live-line]")!;
    const back = within(header).getByRole("link", { name: "Back to Dummy Cup" });
    expect(pill).toHaveAttribute("data-tv-chrome");
    expect(pill).toHaveAttribute("data-matte-glass");
    expect(metadata.parentElement).not.toBe(pill.parentElement);
    expect(metadata).toHaveTextContent(/Pool play/);
    expect(header.firstElementChild).toContainElement(back);
    expect(back.parentElement?.nextElementSibling).toBe(within(header).getByRole("heading", { level: 1 }));
    expect(pill.querySelector(".matte-divider")).toBeInTheDocument();
    expect(document.querySelector("[data-later]")).toHaveAttribute("data-matte-glass");
  });

  it("TQ4 and TP5 in Taglish", () => {
    render(<TournamentBoard code="c" initial={queued(2, { display: { locale: "fil", theme: "light" } })} tv />);
    expect(screen.getByRole("group", { name: "Susunod" })).toHaveTextContent("SusunodSouth vs EastNaghihintay ng court");
    expect(screen.getByRole("article", { name: "Court 2" })).toHaveTextContent("Susunod ditoNorth vs South");
  });

  it("TQ5: a name with a 1–2 letter last word is never split from it; at the last step its base is cut and the letter kept", () => {
    const named = board({ matches: [match("m1", "n", "s", { status: "playing", court: 1, games: [{ a: 7, b: 5 }] })] });
    named.teams = named.teams.map((x) => (x.ref === "n" ? { ...x, name: "Pinagbuhatan A" } : x.ref === "s" ? { ...x, name: "Bagumbayan" } : x));
    // Every name overflows its half (jsdom has no layout), so the card steps all the way down.
    const wide = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) { return this.hasAttribute("data-name-step") ? 500 : 0; });
    try {
      render(<TournamentBoard code="c" initial={named} tv />);
      const one = screen.getByRole("article", { name: "Court 1" });
      const [a, b] = [...one.querySelectorAll("[data-name-step]")];
      expect(a).toHaveAttribute("data-name-step", "3");
      // "Pinagbuha… A": the base cut on one line, the letter after it, whole.
      const clipped = a.querySelector("[data-clipped-name]")!;
      expect(clipped).toHaveAttribute("aria-hidden");
      expect(clipped).toHaveClass("whitespace-nowrap");
      const [base, suffix] = [...clipped.children];
      expect(base).toHaveTextContent("Pinagbuhatan");
      expect(base).toHaveClass("truncate", "min-w-0");
      expect(suffix.textContent).toBe("\u00a0A");
      expect(suffix).toHaveClass("shrink-0");
      expect(within(a as HTMLElement).getByText("Pinagbuhatan A")).toHaveClass("sr-only");
      // A name without a suffix keeps the last step's two lines, broken anywhere.
      expect(b.querySelector("[data-clipped-name]")).toBeNull();
      expect(b).toHaveClass("line-clamp-2", "[overflow-wrap:anywhere]");
    } finally { wide.mockRestore(); }
  });

  it("TQ5: at the second-smallest step a suffixed name still breaks only between words (no break before its letter)", () => {
    const named = board({ matches: [match("m1", "n", "s", { status: "playing", court: 1, games: [{ a: 7, b: 5 }] })] });
    named.teams = named.teams.map((x) => (x.ref === "n" ? { ...x, name: "Pinagbuhatan A" } : x));
    // Overflowing until the names reach step 2, then fitting.
    const wide = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) { return this.hasAttribute("data-name-step") && this.getAttribute("data-name-step") !== "2" ? 500 : 0; });
    try {
      render(<TournamentBoard code="c" initial={named} tv />);
      const a = screen.getByRole("article", { name: "Court 1" }).querySelector("[data-name-step]")!;
      expect(a).toHaveAttribute("data-name-step", "2");
      expect(a).toHaveClass("[overflow-wrap:normal]");
      expect(a).not.toHaveClass("[overflow-wrap:anywhere]");
      expect(a.textContent).toContain("Pinagbuhatan\u00a0A");
    } finally { wide.mockRestore(); }
  });

  it("Pools footer for spectators: the first knockout round, then Top N of each pool; ranks show – until a team has played", () => {
    const b = board({ event: { name: "Dummy Cup", date: null, courts: 6, players_visible: false, qualifiers_per_pool: 2 }, standings: board().standings.slice(0, 4).map((x, i) => i ? x : { ...x, rows: [...x.rows, { team: "e", rank: 1, played: 0, wins: 0, losses: 0, scored: 0, conceded: 0, difference: 0, eligible: true, unresolved: false }] }) });
    render(<TournamentBoard code="c" initial={b} tv />);
    show("Pools");
    expect(document.querySelector("footer")).toHaveTextContent("Quarterfinal: top 2 of each pool");
    expect(document.querySelector("footer")).not.toHaveTextContent("provisional");
    expect(within(screen.getByTestId("public-standing-e")).getAllByRole("cell")[0]).toHaveTextContent("–");
    expect(within(screen.getAllByTestId("public-standing-n")[0]).getAllByRole("cell")[0]).toHaveTextContent("1");
    expect(screen.getByRole("progressbar", { name: "Pool play · 1 of 2 matches" })).toHaveAttribute("value", "1");
  });

  it("the TV meta line starts with the games count, so only the tail (a game name, to 21) is ever cut; EN and TL", () => {
    const dreamBreaker = match("m1", "n", "s", { status: "playing", court: 1, games: [{ a: 11, b: 5 }, { a: 5, b: 11 }, { a: 11, b: 5 }, { a: 5, b: 11 }, { a: 3, b: 2 }],
      rules: { points: 11, margin: 2, games: 5, per_game: [{ game: 5, name: "DreamBreaker", points: 21 }] } });
    const { unmount } = render(<TournamentBoard code="c" initial={board({ matches: [dreamBreaker] })} tv />);
    expect(screen.getByTestId("public-score-m1")).toHaveTextContent(/^Games 2–2 · Game 5 · DreamBreaker · to 21$/);
    // One line cut mid-word at the edge (truncate), never a word moved to a hidden second line (line-clamp); the full text stays for screen readers.
    expect(screen.getByTestId("public-score-m1")).toHaveClass("truncate");
    expect(screen.getByTestId("public-score-m1").className).not.toMatch(/line-clamp/);
    unmount();
    render(<TournamentBoard code="c" initial={board({ matches: [match("m1", "n", "s", { status: "playing", court: 1, games: [{ a: 11, b: 4 }, { a: 2, b: 1 }], rules: { points: 11, margin: 2, games: 3 } })], event: { name: "Dummy Cup", date: null, courts: 6, players_visible: false, display: { locale: "fil", theme: "light" } } })} tv />);
    expect(document.documentElement.lang).toBe("fil");
    expect(screen.getByTestId("public-score-m1")).toHaveTextContent(/^Games 1–0 · Game 2$/);
  });

  it("a 1–2 letter last word stays with the word before it on screen (no-break space), TV and phone; screen readers keep the plain name", () => {
    const teams = [{ ref: "n", name: "Bagumbayan A" }, { ref: "s", name: "San Nicolas A" }, { ref: "e", name: "Bambang" }, { ref: "w", name: "Dela Paz" }];
    const b = board({ teams, matches: [match("m1", "n", "s", { status: "playing", court: 1, games: [{ a: 3, b: 1 }] }), match("m2", "e", "w", { status: "playing", court: 2, games: [{ a: 0, b: 1 }] })] });
    const { unmount } = render(<TournamentBoard code="c" initial={b} tv />);
    const one = screen.getByRole("article", { name: "Court 1" });
    expect(one.textContent).toContain("Bagumbayan\u00a0A");
    expect(one.textContent).toContain("San Nicolas\u00a0A");
    expect(one.querySelector("[data-name-step] [aria-hidden]")?.textContent).toBe("Bagumbayan\u00a0A");
    expect(within(one).getByText("Bagumbayan A", { normalizer: (x) => x })).toHaveClass("sr-only");
    const two = screen.getByRole("article", { name: "Court 2" });
    expect(two.textContent).toContain("Bambang");
    expect(two.textContent).toContain("Dela Paz");
    unmount();
    // The phone court card too.
    render(<TournamentBoard code="c" initial={b} />);
    expect(screen.getByTestId("public-match-m1").textContent).toContain("Bagumbayan\u00a0A");
  });

  it("with a shared prefix hidden, the visible short name keeps its letter and screen readers get the plain full name", () => {
    const teams = [{ ref: "n", name: "Barangay Bagumbayan A" }, { ref: "s", name: "Barangay Bagumbayan B" }, { ref: "e", name: "Barangay Bambang" }, { ref: "w", name: "Barangay Dela Paz" }];
    render(<TournamentBoard code="c" initial={board({ teams })} tv />);
    const one = screen.getByRole("article", { name: "Court 1" });
    expect(one.querySelector("[data-name-step] [aria-hidden]")?.textContent).toBe("Bagumbayan\u00a0A");
    expect(within(one).getByText("Barangay Bagumbayan A", { normalizer: (x) => x }).className).toContain("sr-only");
  });

  it("the drawn court is the scoreboard: names and the game score on each half, the leader marked (its colour per theme); one pill and one meta line", () => {
    render(<TournamentBoard code="c" initial={board({ matches: [...board().matches, match("m3", "e", "w", { status: "called", court: 2 }), match("m4", "s", "w")], up_next: [{ match: "m3", kind: "called" }, { match: "m4", kind: "suggested" }] })} tv />);
    const one = screen.getByRole("article", { name: "Court 1" });
    expect(within(one).getByText("Playing")).toBeInTheDocument();
    // D1 (TV themes): the leader and the other side get the theme's colours (globals.css), never a lime class on white.
    expect(within(one).getByText("7")).toHaveAttribute("data-score-tone", "lead");
    expect(within(one).getByText("7").style.color).toBe("var(--tv-score-lead)");
    expect(within(one).getByText("5")).toHaveAttribute("data-score-tone", "trail");
    expect(one.innerHTML).not.toContain("text-accent");
    expect(one.querySelector('[data-tone="tv"]')).not.toBeNull();
    expect(within(one).getByText("North")).toBeInTheDocument();
    expect(screen.getByTestId("public-score-m1")).toHaveTextContent("Games 0–0 · Game 1");
    // Called, no score yet: Called, one "vs" between the two names, never a dash for a score.
    const two = screen.getByRole("article", { name: "Court 2" });
    expect(within(two).getByText("Called")).toBeInTheDocument();
    expect(within(two).getAllByText("vs")).toHaveLength(1);
    expect(two).not.toHaveTextContent(/[–—]/);
    // TV themes: the called card has the amber ring (data-status, globals.css) and says where to go.
    expect(two).toHaveAttribute("data-status", "called");
    expect(one).toHaveAttribute("data-status", "playing");
    expect(within(two).getByText("Go to Court 2")).toBeInTheDocument();
    // TP5: a free court is the court drawn faded, with "Next here" and the match suggested next; without one, "Available".
    const three = screen.getByRole("article", { name: "Court 3" });
    expect(within(three).getByText("Free")).toBeInTheDocument();
    expect(three).toHaveTextContent("Next hereSouth vs West");
    expect(three.querySelector('[data-free-court] [data-tone="tv"]')?.closest(".opacity-35")).not.toBeNull();
    expect(three.querySelector(".border-dashed")).toBeNull();
    const four = screen.getByRole("article", { name: "Court 4" });
    expect(four).toHaveTextContent(/^Court 4FreeAvailable$/);
    expect(four.querySelector('[data-free-court]')).toHaveClass('matte-well');
    // TQ4: South vs West is Court 3's Next here, so the footer's Later leaves it out (no match twice): nothing is left.
    expect(screen.queryByRole("group", { name: "Coming up" })).not.toBeInTheDocument();
    expect(document.querySelector("header")).toHaveTextContent("Pool play · 1 of 4 matches");
  });

  it("court cards hide the event's shared prefix (Barangay …); the full names stay for screen readers and everywhere else", () => {
    const named = (extra: Partial<PublicBoard> = {}) => {
      const b = board(extra);
      return { ...b, teams: b.teams.map((x) => ({ ...x, name: `Barangay ${x.name}` })) };
    };
    const { unmount } = render(<TournamentBoard code="c" initial={named({ matches: [...board().matches, match("m3", "e", "w", { status: "called", court: 2 }), match("m4", "s", "w")], up_next: [{ match: "m3", kind: "called" }, { match: "m4", kind: "suggested" }] })} tv />);
    const one = screen.getByRole("article", { name: "Court 1" });
    // On screen "North"; read out "Barangay North".
    expect(within(one).getByText("North")).toHaveAttribute("aria-hidden");
    expect(within(one).getByText("Barangay North")).toHaveClass("sr-only");
    expect(within(one).queryByText(/^Barangay/, { ignore: ".sr-only" })).not.toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Court 3" })).toHaveTextContent("South vs West");
    unmount();
    // The footer's Later shows them as the cards do (TQ4; two courts, both busy, so the match waits); screen readers get the full names.
    const { unmount: later } = render(<TournamentBoard code="c" initial={named({ event: { name: "Dummy Cup", date: null, courts: 2, players_visible: false }, matches: [...board().matches, match("m3", "e", "w", { status: "called", court: 2 }), match("m4", "s", "w")], up_next: [{ match: "m3", kind: "called" }, { match: "m4", kind: "suggested" }] })} tv />);
    const queue = screen.getByRole("group", { name: "Coming up" });
    expect(within(queue).getByText("South vs West")).toHaveAttribute("aria-hidden");
    expect(within(queue).getByText("Barangay South vs Barangay West")).toHaveClass("sr-only");
    later();
    // The phone's court card too; its Pools table keeps the full names.
    render(<TournamentBoard code="c" initial={named()} />);
    const phone = screen.getByRole("article", { name: "Court 1" });
    expect(within(phone).getAllByText("North").length).toBeGreaterThan(0);
    expect(within(phone).getByText("Barangay North")).toHaveClass("sr-only");
    fireEvent.click(screen.getByRole("tab", { name: "Pools" }));
    expect(screen.getAllByText("Barangay North").some((el) => !el.classList.contains("sr-only"))).toBe(true);
  });

  it("16 courts: two readable pages keep the names, score and status words", () => {
    render(<TournamentBoard code="c" initial={board({ event: { name: "Dummy Cup", date: null, courts: 16, players_visible: false } })} tv />);
    expect(screen.getAllByRole("article")).toHaveLength(8);
    expect(screen.getByRole("article", { name: "Court 1" })).toHaveTextContent("Court 1PlayingNorth7South5");
    expect(screen.getByTestId("public-score-m1")).toHaveTextContent("Games 0–0 · Game 1");
    expect(document.querySelector(".grid-cols-4.grid-rows-2")).toBeInTheDocument();
    expect(screen.getByTestId("tv-page")).toHaveTextContent("Courts · 1 / 2");
    show("Next page");
    expect(screen.getAllByRole("article")).toHaveLength(8);
    expect(screen.getByRole("article", { name: "Court 16" })).toBeInTheDocument();
    expect(screen.getByTestId("tv-page")).toHaveTextContent("Courts · 2 / 2");
  });

  it("Now calling: a banner over the current view for 10 s, announced politely; the view never changes by itself", () => {
    vi.useFakeTimers();
    const { rerender } = render(<TournamentBoard code="c" initial={board()} tv />);
    show("Pools");
    rerender(<TournamentBoard code="c" initial={called(2, ["m3", "e", "w", 2])} tv />);
    const banner = screen.getByRole("region", { name: "Now calling" });
    expect(banner).toHaveTextContent("East vs West");
    expect(banner).toHaveTextContent("Go to Court 2");
    expect(banner.parentElement).toHaveAttribute("aria-live", "polite");
    expect(banner.parentElement).toHaveClass("absolute");
    expect(view()).toBe("pools");
    act(() => { vi.advanceTimersByTime(9_000); });
    expect(screen.getByRole("region", { name: "Now calling" })).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(screen.queryByRole("region", { name: "Now calling" })).not.toBeInTheDocument();
    expect(view()).toBe("pools");
  });

  it("calls made together share one banner, lowest court first; calls made before the TV opened aren't announced (Batch C)", () => {
    vi.useFakeTimers();
    const { rerender } = render(<TournamentBoard code="c" initial={called(1, ["m9", "n", "e", 5])} tv />);
    expect(screen.queryByRole("region", { name: "Now calling" })).not.toBeInTheDocument();
    rerender(<TournamentBoard code="c" initial={called(2, ["m9", "n", "e", 5], ["m4", "s", "w", 4], ["m3", "e", "w", 2])} tv />);
    const banner = screen.getByRole("region", { name: "Now calling" });
    expect(banner).toHaveTextContent("Courts 2 and 4");
    expect(banner).toHaveTextContent("Teams, go to your courts");
    // Screen readers hear each court and match.
    expect(within(banner).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Court 2: East vs West", "Court 4: South vs West"]);
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.queryByRole("region", { name: "Now calling" })).not.toBeInTheDocument();
    expect(view()).toBe("courts");
  });

  it("calls within 5 s of the banner join it and get the full 10 s; later ones wait together for the next banner", () => {
    vi.useFakeTimers();
    const { rerender } = render(<TournamentBoard code="c" initial={board()} tv />);
    rerender(<TournamentBoard code="c" initial={called(2, ["m1", "n", "s", 1])} tv />);
    expect(screen.getByRole("region", { name: "Now calling" })).toHaveTextContent("Go to Court 1");
    act(() => { vi.advanceTimersByTime(3_000); });
    rerender(<TournamentBoard code="c" initial={called(3, ["m1", "n", "s", 1], ["m2", "e", "w", 2])} tv />);
    expect(screen.getByRole("region", { name: "Now calling" })).toHaveTextContent("Courts 1 and 2");
    act(() => { vi.advanceTimersByTime(3_000); });
    // 6 s after the banner appeared: too late to join; m3 and m4 wait.
    rerender(<TournamentBoard code="c" initial={called(4, ["m1", "n", "s", 1], ["m2", "e", "w", 2], ["m3", "n", "e", 3])} tv />);
    rerender(<TournamentBoard code="c" initial={called(5, ["m1", "n", "s", 1], ["m2", "e", "w", 2], ["m3", "n", "e", 3], ["m4", "s", "w", 4])} tv />);
    expect(screen.getByRole("region", { name: "Now calling" })).toHaveTextContent("Courts 1 and 2");
    // m2 joined at 3 s, so the banner stays until 13 s.
    act(() => { vi.advanceTimersByTime(6_900); });
    expect(screen.getByRole("region", { name: "Now calling" })).toHaveTextContent("Courts 1 and 2");
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.getByRole("region", { name: "Now calling" })).toHaveTextContent("Courts 3 and 4");
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.queryByRole("region", { name: "Now calling" })).not.toBeInTheDocument();
  });

  it("a call whose match started, finished or was cancelled drops out at once, shown or waiting (no stale calls)", () => {
    vi.useFakeTimers();
    const { rerender } = render(<TournamentBoard code="c" initial={board()} tv />);
    rerender(<TournamentBoard code="c" initial={called(2, ["m1", "n", "s", 1], ["m2", "e", "w", 2])} tv />);
    expect(screen.getByRole("region", { name: "Now calling" })).toHaveTextContent("Courts 1 and 2");
    const playing = (version: number, ...rest: [string, string, string, number][]) => board({
      version, matches: [...board().matches, match("m1", "n", "s", { status: "playing", court: 1 }), ...rest.map(([ref, a, b, court]) => match(ref, a, b, { status: "called", court }))],
    });
    rerender(<TournamentBoard code="c" initial={playing(3, ["m2", "e", "w", 2])} tv />);
    expect(screen.getByRole("region", { name: "Now calling" })).toHaveTextContent("Go to Court 2");
    act(() => { vi.advanceTimersByTime(6_000); });
    // m3 waits; then it starts before its turn: never announced. m2 starts too: the banner goes at once.
    rerender(<TournamentBoard code="c" initial={playing(4, ["m2", "e", "w", 2], ["m3", "n", "e", 3])} tv />);
    rerender(<TournamentBoard code="c" initial={board({ version: 5, matches: [...board().matches, match("m1", "n", "s", { status: "playing", court: 1 }), match("m2", "e", "w", { status: "playing", court: 2 }), match("m3", "n", "e", { status: "playing", court: 3 })] })} tv />);
    expect(screen.queryByRole("region", { name: "Now calling" })).not.toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(screen.queryByRole("region", { name: "Now calling" })).not.toBeInTheDocument();
  });

  it("D2: after the 10 s banner a small marker stays in the header while the match is called, and goes when it starts", () => {
    vi.useFakeTimers();
    const { rerender } = render(<TournamentBoard code="c" initial={board()} tv />);
    const marker = () => document.querySelector("[data-calling-marker]");
    expect(marker()).toBeNull();
    rerender(<TournamentBoard code="c" initial={called(2, ["m3", "e", "w", 4])} tv />);
    // While the banner shows, no marker (the banner already says it).
    expect(screen.getByRole("region", { name: "Now calling" })).toBeInTheDocument();
    expect(marker()).toBeNull();
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.queryByRole("region", { name: "Now calling" })).not.toBeInTheDocument();
    expect(marker()).toHaveTextContent("Now calling: Court 4");
    // In the header, not a live region, no motion.
    expect(marker()!.closest("header")).not.toBeNull();
    expect(marker()!.closest("[aria-live]")).toBeNull();
    expect(marker()!.getAttribute("role")).toBeNull();
    expect(marker()!.className).not.toMatch(/transition|animate|translate/);
    // The court number in the Large Title role (51 px on 1080p).
    expect(marker()!.querySelector("[data-calling-courts]")!.className).toMatch(/\blarge-title\b/);
    // A second called court joins it; "Courts 4 and 7".
    rerender(<TournamentBoard code="c" initial={board({ version: 3, matches: [...board().matches, match("m3", "e", "w", { status: "called", court: 4 }), match("m5", "s", "w", { status: "called", court: 7 })] })} tv />);
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(marker()).toHaveTextContent("Now calling: Courts 4 and 7");
    // Both start: the marker goes.
    rerender(<TournamentBoard code="c" initial={board({ version: 4, matches: [...board().matches, match("m3", "e", "w", { status: "playing", court: 4 }), match("m5", "s", "w", { status: "playing", court: 7 })] })} tv />);
    expect(marker()).toBeNull();
  });

  it("the banner sits over the header, never over the view (Batch C)", () => {
    const { rerender } = render(<TournamentBoard code="c" initial={board()} tv />);
    rerender(<TournamentBoard code="c" initial={called(2, ["m3", "e", "w", 2])} tv />);
    const banner = screen.getByRole("region", { name: "Now calling" });
    expect(banner.closest("header")).not.toBeNull();
    expect(document.querySelector("main > header + div")?.contains(banner)).toBe(false);
  });

  it("with reduced motion the banner appears without sliding in", () => {
    const { rerender } = render(<TournamentBoard code="c" initial={board()} tv />);
    rerender(<TournamentBoard code="c" initial={called(2, ["m3", "e", "w", 2])} tv />);
    const banner = screen.getByRole("region", { name: "Now calling" });
    expect(banner.className).toContain("motion-reduce:transition-none");
    expect(banner.className.split(" ").filter((c) => c.includes("translate") || c.includes("transition")).every((c) => c.startsWith("motion-"))).toBe(true);
  });

  it("TV pool tables hide the shared prefix like the court cards (T8 batch 4); screen readers get the full name", () => {
    const b = board();
    render(<TournamentBoard code="c" initial={{ ...b, teams: b.teams.map((x) => ({ ...x, name: `Dummy Barangay ${x.name}` })) }} tv />);
    show("Pools");
    const poolA = screen.getByRole("region", { name: "Pool A" });
    expect(within(poolA).getByText("North")).toHaveAttribute("aria-hidden");
    expect(within(poolA).getByText("Dummy Barangay North")).toHaveClass("sr-only");
    expect(within(poolA).queryByText(/^Dummy Barangay/, { ignore: ".sr-only" })).not.toBeInTheDocument();
  });

  it("a pool table that would cut rows drops the TV to 2 pools a page, then 1, on the same pool (T8 batch 4)", () => {
    // jsdom has no layout: every pool table reports more content than room, so the TV steps down to 1 a page.
    const tall = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) { return this.matches("section[aria-label^='Pool ']") ? 400 : 0; });
    const room = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) { return this.matches("section[aria-label^='Pool ']") ? 230 : 0; });
    try {
      render(<TournamentBoard code="c" initial={board()} tv />);
      show("Pools");
      expect(document.querySelector("[data-pools-per-page]")).toHaveAttribute("data-pools-per-page", "1");
      expect(screen.getAllByRole("region", { name: /^Pool [A-E]$/ }).map((x) => x.getAttribute("aria-label"))).toEqual(["Pool A"]);
      expect(screen.getByTestId("tv-page")).toHaveTextContent("Pools · 1 / 5");
    } finally {
      tall.mockRestore();
      room.mockRestore();
    }
  });

  it("Pools and progress: the stage bar, Live courts and 4 pools a page with Qualifies", () => {
    render(<TournamentBoard code="c" initial={board()} tv />);
    show("Pools");
    expect(screen.getByRole("progressbar", { name: "Pool play · 1 of 2 matches" })).toHaveAttribute("max", "2");
    const live = screen.getByRole("region", { name: "Live courts" });
    expect(within(live).getAllByRole("listitem")[0]).toHaveTextContent("1North vs South7 – 5");
    expect(within(live).getAllByRole("listitem")[1]).toHaveTextContent("2Free");
    expect(screen.getAllByRole("region", { name: /^Pool [A-D]$/ })).toHaveLength(4);
    expect(within(screen.getByRole("region", { name: "Pool A" })).getByText("Qualifies")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Pool A" })).queryByRole("columnheader", { name: "Game difference" })).not.toBeInTheDocument();
  });

  it("Pools › Live courts: a 1–2 letter last word stays with its name (no-break space), playing and Coming up; display only", () => {
    const b = board({ matches: [board().matches[0], match("s1", "e", "w")], up_next: [{ match: "s1", kind: "suggested" }] });
    b.teams = b.teams.map((x) => ({ ...x, name: `San ${x.name} A` }));
    render(<TournamentBoard code="c" initial={b} tv />);
    show("Pools");
    const rows = within(screen.getByRole("region", { name: "Live courts" })).getAllByRole("listitem");
    expect(rows[0].textContent).toContain("San North\u00a0A vs San South\u00a0A");
    expect(rows[1].textContent).toContain("Coming up: San East\u00a0A vs San West\u00a0A");
  });

  it("Pools on the TV get G± when the event ranks by games; a snapshot made before T8 batch 2 shows 0 (T8 batch 2, RD-7)", () => {
    render(<TournamentBoard code="c" initial={board({ tiebreakers: ["game_difference"] })} tv />);
    show("Pools");
    const pool = screen.getByRole("region", { name: "Pool A" });
    expect(within(pool).getByRole("columnheader", { name: "Game difference" })).toHaveTextContent("G±");
    expect(within(within(pool).getByTestId("public-standing-n")).getAllByRole("cell").at(-2)).toHaveTextContent("0");
  });

  it("a tie shows on the TV only once its pool is complete, as a short word; the phone keeps the full warning", () => {
    const tied = (complete: boolean) => board({ standings: board().standings.map((x, i) => ({ ...x, complete: i === 0 ? complete : x.complete, rows: x.rows.map((r) => ({ ...r, unresolved: true })) })) });
    const { unmount } = render(<TournamentBoard code="c" initial={tied(false)} tv />);
    show("Pools");
    expect(within(screen.getByRole("region", { name: "Pool A" })).queryByText("Tie to decide")).not.toBeInTheDocument();
    unmount();
    render(<TournamentBoard code="c" initial={tied(true)} tv />);
    show("Pools");
    expect(within(screen.getByRole("region", { name: "Pool A" })).getAllByText("Tie to decide")).toHaveLength(2);
  });

  it("a poll that re-renders the board keeps the view and page", () => {
    const { rerender } = render(<TournamentBoard code="c" initial={board()} tv />);
    press("ArrowRight"); press("ArrowRight");
    for (let v = 2; v < 6; v++) rerender(<TournamentBoard code="c" initial={board({ version: v })} tv />);
    expect(screen.getByTestId("tv-page")).toHaveTextContent("Pools · 2 / 2");
  });

  it("keeps 'Director review required' in view next to a champion", () => {
    render(<TournamentBoard code="c" initial={board({ champion: "n", qualification_pending: true })} tv />);
    expect(screen.getByText("Champion: North")).toBeInTheDocument();
    expect(screen.getByText("Director review required")).toBeInTheDocument();
  });
});

describe("board display (UD-9) and Back to event (backlog 3)", () => {
  const root = document.documentElement;
  const fil = (extra: Partial<PublicBoard> = {}) => board({ event: { name: "Dummy Cup", date: null, courts: 2, players_visible: false, display: { locale: "fil", theme: "dark" } }, ...extra });
  afterEach(() => { for (const a of [PAGE_LANG_ATTR, PAGE_THEME_ATTR, PAGE_THEME_FORCE_ATTR]) root.removeAttribute(a); });

  it("the TV always shows the board's language and theme, even when the device chose another", () => {
    render(<TournamentBoard code="c" initial={fil()} tv viewer="en" />);
    expect(within(screen.getByRole("navigation", { name: "Mga control ng TV" })).getByRole("button", { name: "Mga court" })).toHaveAttribute("aria-pressed", "true");
    expect(root.getAttribute(PAGE_LANG_ATTR)).toBe("fil");
    expect(root.lang).toBe("fil");
    expect(root.getAttribute(PAGE_THEME_ATTR)).toBe("dark");
    expect(root.hasAttribute(PAGE_THEME_FORCE_ATTR)).toBe(true);
  });

  it("a phone starts with the board's language and theme; the viewer's own language wins", () => {
    const { unmount } = render(<TournamentBoard code="c" initial={fil()} />);
    expect(screen.getByRole("tab", { name: "Mga court" })).toBeInTheDocument();
    expect(root.getAttribute(PAGE_THEME_ATTR)).toBe("dark");
    // Not forced: a stored theme choice on the phone wins (theme.test.ts).
    expect(root.hasAttribute(PAGE_THEME_FORCE_ATTR)).toBe(true);
    unmount();
    expect(root.hasAttribute(PAGE_THEME_ATTR)).toBe(false);
    expect(root.hasAttribute(PAGE_LANG_ATTR)).toBe(false);
    render(<TournamentBoard code="c" initial={fil()} viewer="en" />);
    expect(screen.getByRole("tab", { name: "Courts" })).toBeInTheDocument();
    expect(root.lang).toBe("en");
  });

  it("an older snapshot without a display leaves the device's language and theme alone", () => {
    render(<TournamentBoard code="c" initial={board()} tv />);
    expect(root.hasAttribute(PAGE_THEME_ATTR)).toBe(false);
    expect(root.hasAttribute(PAGE_LANG_ATTR)).toBe(false);
  });

  it("Back to event only when the server passed it: on the phone a top bar, on the TV the first item of the controls (TQ1); links keep ?desk", () => {
    const back = { desk: "d4500000-0000-0000-0000-000000000099", href: "/admin/tournaments/d4500000-0000-0000-0000-000000000099" };
    const { unmount } = render(<TournamentBoard code="c" initial={board()} back={back} />);
    expect(within(screen.getByRole("navigation", { name: "Tournament desk" })).getByRole("link", { name: "Back to Dummy Cup" })).toHaveAttribute("href", back.href);
    fireEvent.click(screen.getByRole("button", { name: /Update details/ }));
    expect(screen.getByRole("link", { name: "Open TV display" })).toHaveAttribute("href", `/t/c/tv?desk=${back.desk}`);
    unmount();
    const { unmount: off } = render(<TournamentBoard code="c" initial={board()} tv back={back} />);
    expect(within(screen.getByRole("navigation", { name: "Tournament desk" })).getByRole("link", { name: "Back to Dummy Cup" })).toHaveAttribute("href", back.href);
    expect(within(screen.getByRole("banner")).getByRole("navigation", { name: "TV controls" })).toBeInTheDocument();
    const row = screen.getByRole("navigation", { name: "TV controls" });
    expect(within(row).queryByRole("link", { name: "Open phone board" })).not.toBeInTheDocument();
    off();
    render(<TournamentBoard code="c" initial={board()} />);
    expect(screen.queryByRole("navigation", { name: "Tournament desk" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Back to/ })).not.toBeInTheDocument();
  });
});

describe("line-ups on court cards (after the lock, names public)", () => {
  const withLineup = (lineup: PublicMatch["lineup"]) => board({
    event: { name: "Dummy Cup", date: null, courts: 2, players_visible: true },
    teams: board().teams.map((t) => ({ ...t, players: [`${t.name} One`, `${t.name} Two`, `${t.name} Three`] })),
    matches: [match("m1", "n", "s", { status: "playing", court: 1, games: [{ a: 3, b: 2 }], rules: { points: 11, margin: 2, games: 3, per_game: [{ game: 1, name: "Intermediate Doubles" }] }, lineup })],
  });

  it("phone: the game on court with both pairs, in place of the whole roster; nothing about attendance", () => {
    render(<TournamentBoard code="c" initial={withLineup({ game: 1, a: ["Juan Cruz", "Pedro Reyes"], b: ["Ana Santos", "Ben Lim"] })} />);
    const card = screen.getByTestId("public-match-m1");
    expect(within(card).getByTestId("public-score-m1")).toHaveTextContent(/^Games 0–0 · Game 1 · Intermediate Doubles$/);
    expect(within(card).getByText("Pool A · Round 1", { exact: true })).toBeVisible();
    expect(card).not.toHaveTextContent(/G1 · Players|Game 1:|Games won:/);
    // Each pair sits under its team, two lines at most (Batch Line-ups fit at 360 px and 200 % text).
    expect([...card.querySelectorAll("[data-lineup-side]")].map((x) => x.textContent)).toEqual(["Juan\u00a0& Pedro", "Ana\u00a0& Ben"]);
    expect(card).not.toHaveTextContent("North One");
    expect(card).not.toHaveTextContent(/checked in|not here/i);
  });

  it("phone and TV: the DreamBreaker order under each team", () => {
    const order = { game: 5, a: ["Juan Cruz", "Pedro Reyes", "Ana Santos"], b: ["Bo Uy", "Cel Ong", "Dan Yu"] };
    const { unmount } = render(<TournamentBoard code="c" initial={withLineup(order)} />);
    const sides = within(screen.getByTestId("public-match-m1")).getAllByText(/^1 /);
    expect(sides.map((x) => x.textContent)).toEqual(["1\u00a0Juan\u00a0· 2\u00a0Pedro\u00a0· 3\u00a0Ana", "1\u00a0Bo\u00a0· 2\u00a0Cel\u00a0· 3\u00a0Dan"]);
    unmount();
    render(<TournamentBoard code="c" initial={withLineup(order)} tv />);
    expect(within(screen.getByTestId("public-match-m1")).getByText("1 Bo · 2 Cel · 3 Dan")).toBeInTheDocument();
  });

  it("before a public line-up is available the phone card shows team names only", () => {
    render(<TournamentBoard code="c" initial={withLineup(undefined)} />);
    expect(screen.getByTestId("public-match-m1")).not.toHaveTextContent("North One · North Two · North Three");
  });

  it("TP1 TV: before the lock, team names only (no roster line); after the lock, the current game's pair", () => {
    const { unmount } = render(<TournamentBoard code="c" initial={withLineup(undefined)} tv />);
    const before = screen.getByTestId("public-match-m1");
    expect(within(before).getByText("North")).toBeInTheDocument();
    expect(before).not.toHaveTextContent("North One");
    expect(before).not.toHaveTextContent("·  ");
    expect(before.querySelector("[data-lineup-side]")).toBeNull();
    unmount();
    render(<TournamentBoard code="c" initial={withLineup({ game: 1, a: ["Juan Cruz", "Pedro Reyes"], b: ["Ana Santos", "Ben Lim"] })} tv />);
    const after = screen.getByTestId("public-match-m1");
    expect([...after.querySelectorAll("[data-lineup-side]")].map((x) => x.textContent?.replace(/\u00a0/g, " "))).toEqual(["Juan & Pedro", "Ana & Ben"]);
    expect(after).not.toHaveTextContent("North One");
  });
});
