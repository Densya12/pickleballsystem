import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "@/lib/i18n/dictionary";
import { TournamentList, tournamentMeta, type TournamentListEvent } from "./TournamentList";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));
vi.mock("./actions", () => ({ manageTournamentAction: vi.fn() }));

const event = (id: string, extra: Partial<TournamentListEvent>): TournamentListEvent => ({
  id, name: `Dummy ${id}`, revision: 1, phase: "ready", archived_at: null, team_count: 32, event_date: null,
  court_count: 8, matches_done: 0, matches_total: 48, ...extra,
});
const LIVE = event("live", { phase: "live", matches_done: 21, event_date: "2026-12-20" });
const READY = event("ready", { phase: "ready", event_date: "2027-01-24" });
const DRAFT = event("draft", { phase: "draft", team_count: 0, court_count: null, matches_total: 0 });
const ARCHIVED = event("old", { phase: "finished", archived_at: "2026-11-01T00:00:00Z", event_date: "2026-10-04", matches_done: 48 });
const row = (id: string) => document.querySelector<HTMLElement>(`[data-tournament-row="${id}"]`)!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-21T10:00:00+08:00"));
});
afterEach(() => vi.useRealTimers());

describe("Tournaments list rows (section G)", () => {
  it("the meta line has only the parts that exist", () => {
    expect(tournamentMeta(LIVE, en)).toBe("In play · 21 of 48 matches · 32 teams · 8 courts");
    expect(tournamentMeta(READY, en)).toBe("Draw done · 0 of 48 matches · 32 teams · 8 courts");
    expect(tournamentMeta(DRAFT, en)).toBe("Setup");
    expect(tournamentMeta({ ...DRAFT, team_count: 1, court_count: 2 }, en)).toBe("Setup · 1 team · 2 courts");
  });

  it("tabs show counts; a live row has Live, the meta line, a progress bar and Open desk", () => {
    render(<TournamentList events={[LIVE, READY, DRAFT, ARCHIVED]} />);
    expect(screen.getByRole("tab", { name: "Active 2" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Drafts 1" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Archived 1" })).toBeInTheDocument();
    const live = row("live");
    expect(within(live).getByRole("link", { name: "Dummy live" })).toHaveAttribute("href", "/admin/tournaments/live");
    expect(within(live).getByText("Live")).toHaveAttribute("data-status", "live");
    expect(live.querySelector("[data-tournament-meta]")).toHaveTextContent("In play · 21 of 48 matches · 32 teams · 8 courts");
    expect(live.querySelector<HTMLElement>("[data-progress] > div")!.style.width).toBe("43.75%");
    expect(within(live).getByRole("link", { name: "Open desk for Dummy live" })).toHaveAttribute("href", "/admin/tournaments/live/desk");
    expect(within(live).getByRole("button", { name: "Actions for Dummy live" })).toBeInTheDocument();
    expect(live.querySelector("[data-date-missing]")).toBeNull();
  });

  it("a drawn event with a coming date says Starts <date>; no progress before play", () => {
    render(<TournamentList events={[READY]} />);
    const ready = row("ready");
    expect(within(ready).getByText("Starts Jan 24, 2027")).toHaveAttribute("data-status", "starts");
    expect(ready.querySelector("[data-progress]")).toBeNull();
    expect(within(ready).getByRole("link", { name: "Open desk for Dummy ready" })).toBeInTheDocument();
  });

  it("a draft: Draft, Continue setup, and the amber Date not set · Set date to the details screen", () => {
    render(<TournamentList events={[DRAFT]} />);
    fireEvent.click(screen.getByRole("tab", { name: "Drafts 1" }));
    const draft = row("draft");
    expect(within(draft).getByText("Draft")).toHaveAttribute("data-status", "draft");
    expect(within(draft).getByRole("link", { name: "Continue setup for Dummy draft" })).toHaveAttribute("href", "/admin/tournaments/draft");
    const missing = draft.querySelector<HTMLElement>("[data-date-missing]")!;
    expect(missing).toHaveTextContent("Date not set · Set date");
    expect(missing.className).toContain("bg-warn");
    expect(within(missing).getByRole("link", { name: "Set date for Dummy draft" })).toHaveAttribute("href", "/admin/tournaments/draft/details");
  });

  it("archived rows have no date chip; the hint is the swipe text only for coarse pointers", () => {
    render(<TournamentList events={[LIVE, ARCHIVED]} />);
    const swipe = document.querySelector("[data-hint=swipe]")!;
    const menu = document.querySelector("[data-hint=menu]")!;
    expect(swipe).toHaveTextContent(en.tournament.management.footer);
    expect(swipe.className).toContain("hidden");
    expect(swipe.className).toContain("pointer-coarse:block");
    expect(menu).toHaveTextContent("Archive or delete from the ••• menu.");
    expect(menu.className).toContain("pointer-coarse:hidden");
    fireEvent.click(screen.getByRole("tab", { name: "Archived 1" }));
    expect(row("old").querySelector("[data-date-missing]")).toBeNull();
    expect(within(row("old")).getByText("Finished")).toBeInTheDocument();
    expect(document.querySelector("[data-hint]")).toBeNull();
  });

  it("search narrows the rows and the counts", () => {
    render(<TournamentList events={[LIVE, READY, DRAFT]} />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search tournaments" }), { target: { value: "ready" } });
    expect(screen.getByRole("tab", { name: "Active 1" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Drafts 0" })).toBeInTheDocument();
    expect(row("live")).toBeNull();
  });
});
