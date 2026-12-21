// @vitest-environment node
import { describe, expect, it } from "vitest";
import { advanceLine, callingCourts, courtDensity, courtGrid, courtPages, courtRanges, courtsText, currentStage, mergeCalls, newCalls, nextHere, qualifiersPerPool, stageProgress, scoreTones, stillCalled, laterQueue, laterSets, upNextStrip } from "./tv-model";
import type { PublicBoard, PublicMatch } from "./types";

const match = (ref: string, extra: Partial<PublicMatch> = {}): PublicMatch => ({
  ref, a: "n", b: "s", stage: "pool", pool: 1, round: 1, court: null, status: "scheduled", games: [], rules: { points: 11, margin: 2, games: 1 },
  winner: null, finished_at: null, needs_review: false, outcome: null, ...extra,
});
const board = (extra: Partial<PublicBoard> = {}): PublicBoard => ({
  code: "c", version: 1, generated_at: "2026-12-05T08:00:00Z", event: { name: "Dummy Cup", date: null, courts: 6, players_visible: false },
  teams: [], matches: [], standings: [], qualifiers: [], bracket: [], outcomes: [], champion: null, rules_confirmed: true,
  qualification_pending: false, qualification_state: "unsettled", director_reviewed: false, up_next: [], ...extra,
});
const node = (ref: string, round: number, position: number, stage: string, extra: Partial<PublicBoard["bracket"][number]> = {}): PublicBoard["bracket"][number] => ({
  ref, round, position, stage, a: null, b: null, winner: null, match: null, bye: false, settled: false, source_a: {}, source_b: {}, director_reviewed: false, ...extra,
});

describe("courtPages / courtGrid / courtDensity (v22 §6, UD-12: every court on one screen up to 16)", () => {
  const list = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  it("one page up to 16 courts; above that, pages spread evenly", () => {
    for (const n of [1, 2, 6, 8]) expect(courtPages(list(n)).map((p) => p.length)).toEqual([n]);
    expect(courtPages(list(9)).map((p) => p.length)).toEqual([5, 4]);
    expect(courtPages(list(12)).map((p) => p.length)).toEqual([6, 6]);
    expect(courtPages(list(16)).map((p) => p.length)).toEqual([8, 8]);
    expect(courtPages(list(17)).map((p) => p.length)).toEqual([6, 6, 5]);
    expect(courtPages(list(32)).map((p) => p.length)).toEqual([8, 8, 8, 8]);
    expect(courtPages(list(33)).map((p) => p.length)).toEqual([7, 7, 7, 7, 5]);
    expect(courtPages([])).toEqual([]);
  });
  it("1 and 2 courts side by side, 3–4 2 × 2, 5–6 3 × 2, 7–8 4 × 2, 9–12 4 × 3, 13–16 4 × 4", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 13, 16].map(courtGrid)).toEqual([
      "grid-cols-1 grid-rows-1", "grid-cols-2 grid-rows-1", "grid-cols-2 grid-rows-2", "grid-cols-2 grid-rows-2",
      "grid-cols-3 grid-rows-2", "grid-cols-3 grid-rows-2", "grid-cols-4 grid-rows-2", "grid-cols-4 grid-rows-2",
      "grid-cols-4 grid-rows-3", "grid-cols-4 grid-rows-3", "grid-cols-4 grid-rows-4", "grid-cols-4 grid-rows-4",
    ]);
  });
  it("full cards up to 8 courts, dense 9–12, compact (names and score only) 13–16", () => {
    expect([1, 8, 9, 12, 13, 16].map(courtDensity)).toEqual(["full", "full", "dense", "dense", "compact", "compact"]);
  });
});

describe("nextHere and the Later ticker", () => {
  it("gives the desk's suggestions, in order, to the free courts, lowest first; called matches aren't suggestions", () => {
    const b = board({
      matches: [match("p", { status: "playing", court: 1 }), match("c", { status: "called", court: 3 }), match("s1"), match("s2"), match("s3")],
      up_next: [{ match: "c", kind: "called" }, { match: "s1", kind: "suggested" }, { match: "s2", kind: "suggested" }],
    });
    const next = nextHere(b, [1, 2, 3, 4, 5]);
    expect([...next].map(([court, m]) => [court, m.ref])).toEqual([[2, "s1"], [4, "s2"]]);
    expect(upNextStrip(b).map((m) => m.ref)).toEqual(["s1", "s2"]);
  });
  it("TQ4 Later: the queue minus every match a free court already shows as Next here (no duplicates), in the desk's order", () => {
    const refs = ["s1", "s2", "s3", "s4", "s5"];
    const b = board({
      matches: [match("p", { status: "playing", court: 1 }), match("c", { status: "called", court: 4 }), ...refs.map((r) => match(r))],
      up_next: [{ match: "c", kind: "called" }, ...refs.map((m) => ({ match: m, kind: "suggested" as const }))],
    });
    // Courts 2 and 3 are free: s1 and s2 are their Next here; the ticker starts at s3.
    const here = [...nextHere(b, [1, 2, 3, 4]).values()].map((m) => m.ref);
    expect(here).toEqual(["s1", "s2"]);
    const later = laterQueue(b, [1, 2, 3, 4]).map((m) => m.ref);
    expect(later).toEqual(["s3", "s4", "s5"]);
    expect(later.filter((r) => here.includes(r))).toEqual([]);
    // No free court: the whole queue waits. More free courts than matches: nothing is left.
    expect(laterQueue(b, [1, 4]).map((m) => m.ref)).toEqual(refs);
    expect(laterQueue(b, [1, 2, 3, 4, 5, 6, 7, 8])).toEqual([]);
    expect(laterQueue(board(), [1, 2])).toEqual([]);
  });
  it("TQ4 Later: sets of 3, the last with what is left; one set when 3 or fewer; none when empty", () => {
    const q = (n: number) => Array.from({ length: n }, (_, i) => match(`s${i + 1}`));
    const sets = (n: number) => laterSets(q(n)).map((s) => s.map((m) => m.ref));
    expect(sets(7)).toEqual([["s1", "s2", "s3"], ["s4", "s5", "s6"], ["s7"]]);
    expect(sets(9)).toHaveLength(3);
    expect(sets(3)).toEqual([["s1", "s2", "s3"]]);
    expect(sets(1)).toEqual([["s1"]]);
    expect(sets(0)).toEqual([]);
  });
});

describe("stageProgress (the stage bar)", () => {
  const pools = (n: number) => Array.from({ length: n }, (_, i) => ({ number: i + 1, complete: false, rows: [] }));
  it("pool play counts finished pool matches; before the bracket, every round comes from the draw setting (16 → Round of 16 … Final)", () => {
    const b = board({ matches: [match("a", { status: "finished" }), match("b"), match("c")], standings: pools(8), event: { name: "Dummy Cup", date: null, courts: 6, players_visible: false, qualifiers_per_pool: 2 } });
    const stages = stageProgress(b);
    expect(stages.map((s) => [s.stages.join(), s.done, s.total])).toEqual([["pool", 1, 3], ["round_16", 0, 8], ["quarterfinal", 0, 4], ["semifinal", 0, 2], ["final", 0, 1]]);
    expect(currentStage(stages)).toBe(0);
    expect(advanceLine(b)).toEqual({ perPool: 2, stage: "round_16" });
  });
  it("without the setting, the qualifiers list (once the rules are confirmed) gives the number per pool", () => {
    const b = board({ standings: pools(8), qualifiers: Array.from({ length: 16 }, (_, i) => ({ team: `t${i}`, pool: (i % 8) + 1, position: 1, seed: i + 1 })) });
    expect(qualifiersPerPool(b)).toBe(2);
    expect(stageProgress(b).map((s) => s.stages[0])).toEqual(["round_16", "quarterfinal", "semifinal", "final"]);
    expect(qualifiersPerPool(board({ standings: pools(8) }))).toBeNull();
    expect(advanceLine(board({ standings: pools(8) }))).toBeNull();
  });
  it("from the bracket: byes don't count, third place shares the final's round, and the current stage is the first unfinished one", () => {
    const b = board({
      matches: [match("a", { status: "finished" })],
      bracket: [
        node("s1", 1, 1, "semifinal", { winner: "n" }), node("s2", 1, 2, "semifinal", { bye: true, winner: "e" }),
        node("f", 2, 1, "final"), node("t", 2, 2, "third_place"),
      ],
    });
    const stages = stageProgress(b);
    expect(stages.map((s) => [s.stages.join(" · "), s.done, s.total])).toEqual([["pool", 1, 1], ["semifinal", 1, 1], ["final · third_place", 0, 2]]);
    expect(currentStage(stages)).toBe(2);
  });
  it("no qualifiers yet: one Knockout part, current once pool play is done", () => {
    const stages = stageProgress(board({ matches: [match("a", { status: "finished" })] }));
    expect(stages.map((s) => s.key)).toEqual(["pool", "knockout"]);
    expect(currentStage(stages)).toBe(1);
  });
});

describe("newCalls (Now calling)", () => {
  it("only matches called since the last snapshot, lowest court first; a match called again after being sent back counts", () => {
    const before = board({ matches: [match("old", { status: "called", court: 1 }), match("x"), match("y")] });
    const after = board({ matches: [match("old", { status: "called", court: 1 }), match("x", { status: "called", court: 4 }), match("y", { status: "called", court: 2 })] });
    expect(newCalls(before, after)).toEqual([{ ref: "y", court: 2 }, { ref: "x", court: 4 }]);
    expect(newCalls(null, after)).toEqual([]);
    const sentBack = board({ matches: [match("old"), match("x", { status: "called", court: 4 }), match("y", { status: "called", court: 2 })] });
    expect(newCalls(sentBack, after)).toEqual([{ ref: "old", court: 1 }]);
  });
});

describe("Now calling groups (Batch C, P2-1)", () => {
  it("court lists read as ranges", () => {
    expect(courtRanges([3, 1, 2, 5, 8, 7, 7])).toEqual([[1, 3], [5, 5], [7, 8]]);
    expect(courtsText([1, 2, 3, 4, 5, 6, 7, 8], "and")).toBe("1–8");
    expect(courtsText([1, 3, 5], "and")).toBe("1, 3 and 5");
    expect(courtsText([1, 2, 3, 5, 7, 8, 9], "at")).toBe("1–3, 5 at 7–9");
    expect(courtsText([1, 2], "and")).toBe("1 and 2");
    expect(courtsText([1, 2, 5], "and")).toBe("1, 2 and 5");
    expect(courtsText([4], "and")).toBe("4");
  });
  it("a call stays only while its match waits on that court", () => {
    const b = board({ matches: [match("a", { status: "called", court: 1 }), match("b", { status: "playing", court: 2 }), match("c", { status: "finished", court: 3 })] });
    expect(stillCalled(b, { ref: "a", court: 1 })).toBe(true);
    expect(stillCalled(b, { ref: "a", court: 2 })).toBe(false);
    expect(stillCalled(b, { ref: "b", court: 2 })).toBe(false);
    expect(stillCalled(b, { ref: "c", court: 3 })).toBe(false);
    expect(stillCalled(null, { ref: "a", court: 1 })).toBe(false);
  });
  it("merging keeps each call once, lowest court first", () => {
    expect(mergeCalls([{ ref: "x", court: 4 }], [{ ref: "y", court: 2 }, { ref: "x", court: 4 }])).toEqual([{ ref: "y", court: 2 }, { ref: "x", court: 4 }]);
  });
});

describe("TV themes: the Now calling marker (D2) and the score tones (D1)", () => {
  const calledOn = (court: number | null, status: PublicMatch["status"] = "called") => match(`m${court}-${status}`, { status, court });
  it("the marker shows every court with a match still called, lowest first, once the banner is gone", () => {
    expect(callingCourts(board({ matches: [calledOn(4)] }), false)).toEqual([4]);
    expect(callingCourts(board({ matches: [calledOn(7), calledOn(4), calledOn(5, "playing")] }), false)).toEqual([4, 7]);
    // Read as "Courts 4 and 7", or as ranges.
    expect(courtsText(callingCourts(board({ matches: [7, 1, 2, 3].map((n) => calledOn(n)) }), false), "and")).toBe("1–3 and 7");
  });
  it("no marker while the banner shows, with nothing called, or for a call without a court", () => {
    expect(callingCourts(board({ matches: [calledOn(4)] }), true)).toEqual([]);
    expect(callingCourts(board({ matches: [calledOn(4, "playing"), calledOn(6, "finished"), calledOn(null)] }), false)).toEqual([]);
    expect(callingCourts(null, false)).toEqual([]);
  });
  it("the leader is 'lead', the other 'trail'; level scores (0–0 too) are both 'tie'", () => {
    expect(scoreTones(7, 5)).toEqual(["lead", "trail"]);
    expect(scoreTones(3, 9)).toEqual(["trail", "lead"]);
    expect(scoreTones(4, 4)).toEqual(["tie", "tie"]);
    expect(scoreTones(0, 0)).toEqual(["tie", "tie"]);
  });
});
