import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRESET } from "@/lib/tournament/advancement/rules";
import type { AdvancementState, BracketNode } from "@/lib/tournament/advancement/types";
import type { DeskMatch, DeskState } from "@/lib/tournament/desk";
import { standingsKey, withLiveScores } from "./advancementSync";

const rpc = vi.hoisted(() => vi.fn());
const desk = vi.hoisted(() => ({ current: null as { state: unknown } | null }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc }) }));
vi.mock("../_desk/DeskContext", () => ({ useOptionalDesk: () => desk.current }));
const { useAdvancement, ADVANCEMENT_GAP_MS } = await import("./useAdvancement");

const match = (id: string, extra: Partial<DeskMatch> = {}): DeskMatch => ({
  id, team_a: "a", team_b: "b", name_a: "A", name_b: "B", pool_number: 1, round_number: 1, status: "playing", court_number: 1,
  score_revision: 1, games: [{ a: 3, b: 2 }], scoring_rules: null, winner: null, finished_at: null, ineligible: null, ...extra,
});
const deskState = (fixtures: DeskMatch[], revision = 5): DeskState => ({
  id: "event", name: "Event", revision, admin: true, court_count: 1, rest: 0, points: 11, margin: 2, needed: 1, format: "rally",
  confirmed: true, teams: [], assignments: [], fixtures, audit: [],
});
const model = (matches: DeskMatch[] = [], nodes: BracketNode[] = []): AdvancementState => ({
  id: "event", name: "Event", revision: 5, token: "t", rules: structuredClone(PRESET), rules_confirmed: true, pools: [], qualifiers: [],
  qualification_issue: null, qualification_pending: false, bracket_confirmed: false, nodes, champion: null, matches, exceptions: [], audit: [],
});
const node = (m: DeskMatch): BracketNode => ({ id: "n1", round_number: 1, position: 1, stage: "final", team_a: "a", team_b: "b", winner: null, loser: null, bye: false, settled: false, fixture_id: m.id, director_override: null, match: m });

describe("standingsKey: what the Standings tab re-fetches for", () => {
  it("ignores a point in a live game and the rest clock, but not a result, a review or the revision", () => {
    const base = standingsKey(deskState([match("m1")]));
    expect(standingsKey(deskState([match("m1", { games: [{ a: 4, b: 2 }], score_revision: 2 })]))).toBe(base);
    expect(standingsKey(deskState([match("m1", { ineligible: "rest" })]))).toBe(base);
    expect(standingsKey(deskState([match("m1", { status: "finished", winner: "a" })]))).not.toBe(base);
    expect(standingsKey(deskState([match("m1", { needs_review: true })]))).not.toBe(base);
    expect(standingsKey(deskState([match("m1")], 6))).not.toBe(base);
    // A correction to a finished match changes the key: its games count once it's finished.
    const done = standingsKey(deskState([match("m1", { status: "finished", winner: "a" })]));
    expect(standingsKey(deskState([match("m1", { status: "finished", winner: "a", games: [{ a: 11, b: 9 }] })]))).not.toBe(done);
  });
});

describe("withLiveScores: the bracket's live scores come from the desk", () => {
  it("takes the desk's copy only when it is newer, in matches and bracket nodes, and keeps pool_id", () => {
    const old = { ...match("m1"), pool_id: "p1" };
    const adv = model([old], [node(old)]);
    const live = withLiveScores(adv, deskState([match("m1", { games: [{ a: 7, b: 2 }], score_revision: 4 })]));
    expect(live.matches[0]).toMatchObject({ games: [{ a: 7, b: 2 }], score_revision: 4, pool_id: "p1" });
    expect(live.nodes[0].match?.games).toEqual([{ a: 7, b: 2 }]);
    // Not newer (or no desk): the very same object, so nothing re-renders.
    expect(withLiveScores(adv, deskState([match("m1", { games: [{ a: 0, b: 0 }], score_revision: 1 })]))).toBe(adv);
    expect(withLiveScores(adv, null)).toBe(adv);
  });
});

describe("useAdvancement: fetch on change, not every 3 s", () => {
  let hidden = false;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    hidden = false;
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => (hidden ? "hidden" : "visible"));
    rpc.mockImplementation(async () => ({ data: model(), error: null }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    desk.current = null;
  });
  const calls = () => rpc.mock.calls.filter(([name]) => name === "admin_tournament_advancement").length;
  const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it("inside the desk: once on open, then only when the desk brings a standings change, at most once per 3 s", async () => {
    desk.current = { state: deskState([match("m1")]) };
    const { rerender } = renderHook(() => useAdvancement(model()));
    await tick(0);
    expect(calls()).toBe(1);
    await tick(30_000);
    expect(calls()).toBe(1); // nothing changed: no polling

    desk.current = { state: deskState([match("m1", { games: [{ a: 4, b: 2 }], score_revision: 2 })]) };
    rerender();
    await tick(5_000);
    expect(calls()).toBe(1); // a point: the live score comes from the desk

    desk.current = { state: deskState([match("m1", { status: "finished", winner: "a", score_revision: 3 })]) };
    rerender();
    await tick(0);
    expect(calls()).toBe(2); // a result: fetched at once (the last fetch was long ago)

    desk.current = { state: deskState([match("m1", { status: "finished", winner: "a", score_revision: 3 })], 6) };
    rerender();
    await tick(ADVANCEMENT_GAP_MS - 1);
    expect(calls()).toBe(2); // a second change right after waits out the 3 s gap…
    await tick(1);
    expect(calls()).toBe(3); // …then goes
  });

  it("never while the tab is hidden; a change seen then is fetched when it shows, and focus fetches too", async () => {
    desk.current = { state: deskState([match("m1")]) };
    const { rerender } = renderHook(() => useAdvancement(model()));
    await tick(0);
    expect(calls()).toBe(1);
    hidden = true;
    desk.current = { state: deskState([match("m1")], 9) };
    rerender();
    await tick(10_000);
    expect(calls()).toBe(1);
    hidden = false;
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); await vi.advanceTimersByTimeAsync(0); });
    expect(calls()).toBe(2);
    await tick(ADVANCEMENT_GAP_MS);
    await act(async () => { window.dispatchEvent(new Event("focus")); await vi.advanceTimersByTimeAsync(0); });
    expect(calls()).toBe(3);
  });

  it("without a desk: every 3 s as before, but not while hidden", async () => {
    renderHook(() => useAdvancement(model()));
    await tick(0);
    expect(calls()).toBe(0);
    await tick(ADVANCEMENT_GAP_MS * 2 + 1); // the interval's fetch is a 0 ms timer queued at 6 s
    expect(calls()).toBe(2);
    hidden = true;
    await tick(ADVANCEMENT_GAP_MS * 3);
    expect(calls()).toBe(2);
  });
});
