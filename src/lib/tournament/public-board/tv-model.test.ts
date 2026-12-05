// @vitest-environment node
import { describe, expect, it } from "vitest";
import { advanceLine, courtGrid, courtPages, currentStage, newCalls, nextHere, qualifiersPerPool, stageProgress, upNextStrip } from "./tv-model";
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

describe("courtPages / courtGrid (design v15: 6 courts a page)", () => {
  it("spreads courts evenly over as few pages as fit 6", () => {
    expect(courtPages([1, 2, 3, 4]).map((p) => p.length)).toEqual([4]);
    expect(courtPages([1, 2, 3, 4, 5, 6]).map((p) => p.length)).toEqual([6]);
    expect(courtPages([1, 2, 3, 4, 5, 6, 7]).map((p) => p.length)).toEqual([4, 3]);
    expect(courtPages([1, 2, 3, 4, 5, 6, 7, 8]).map((p) => p.length)).toEqual([4, 4]);
    expect(courtPages([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]).map((p) => p.length)).toEqual([5, 5, 3]);
    expect(courtPages([])).toEqual([]);
  });
  it("3 × 2 for 5–6 courts, 2 × 2 up to 4", () => {
    expect([1, 2, 4, 5, 6].map(courtGrid)).toEqual(["grid-cols-1 grid-rows-1", "grid-cols-2 grid-rows-1", "grid-cols-2 grid-rows-2", "grid-cols-3 grid-rows-2", "grid-cols-3 grid-rows-2"]);
  });
});

describe("nextHere and the Up next strip", () => {
  it("gives the desk's suggestions, in order, to the free courts, lowest first; called matches aren't suggestions", () => {
    const b = board({
      matches: [match("p", { status: "playing", court: 1 }), match("c", { status: "called", court: 3 }), match("s1"), match("s2"), match("s3")],
      up_next: [{ match: "c", kind: "called" }, { match: "s1", kind: "suggested" }, { match: "s2", kind: "suggested" }],
    });
    const next = nextHere(b, [1, 2, 3, 4, 5]);
    expect([...next].map(([court, m]) => [court, m.ref])).toEqual([[2, "s1"], [4, "s2"]]);
    expect(upNextStrip(b).map((m) => m.ref)).toEqual(["s1", "s2"]);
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
