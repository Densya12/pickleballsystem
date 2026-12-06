import { describe, expect, it, vi } from "vitest";
import { cryptoRng, pairConflicts, randomFirstRound, randomPairs, roundDraw, shuffle, slotConflicts, type Rng } from "./knockout-draw";
import { PRESET, differences, validSlots, type AdvancementRules, type Qualifier } from "./rules";
import type { AdvancementState, BracketNode } from "./types";

/** `pools` pools, `per` qualifiers from each, seeded like t4_qualifiers (position, then pool). */
function field(pools: number, per: number): Qualifier[] {
  return Array.from({ length: per }, (_, p) => Array.from({ length: pools }, (_, k) => ({ team: `P${k + 1}#${p + 1}`, name: `Pool ${k + 1} #${p + 1}`, pool: k + 1, position: p + 1, seed: p * pools + k + 1 }))).flat();
}
/** A repeatable stand-in for crypto in tests. */
function seeded(seed: number): Rng {
  let x = seed;
  return (n) => { x = (x * 1103515245 + 12345) % 2 ** 31; return x % n; };
}
const rules = (extra: Partial<AdvancementRules> = {}) => ({ ...PRESET, ...extra });

describe("pairConflicts (T8 batch 3)", () => {
  const [a1, b1, a2, b2] = [{ team: "a1", name: "", pool: 1, position: 1, seed: 1 }, { team: "b1", name: "", pool: 2, position: 1, seed: 2 }, { team: "a2", name: "", pool: 1, position: 2, seed: 3 }, { team: "b2", name: "", pool: 2, position: 2, seed: 4 }];
  it("follows T4 when the keys are absent: cross_pool refuses a same-pool pair, manual allows it; winner v winner is fine", () => {
    expect(pairConflicts(a1, a2, rules(), 2)).toEqual([{ kind: "same_pool", pool: 1 }]);
    expect(pairConflicts(a1, a2, rules({ pairing: "manual" }), 2)).toEqual([]);
    expect(pairConflicts(a1, b1, rules(), 2)).toEqual([]);
  });
  it("avoid_same_pool and different_positions when set; a bye or a one-pool field never conflicts on pools", () => {
    expect(pairConflicts(a1, a2, rules({ pairing: "manual", avoid_same_pool: true }), 2)).toEqual([{ kind: "same_pool", pool: 1 }]);
    expect(pairConflicts(a1, a2, rules({ avoid_same_pool: false }), 2)).toEqual([]);
    expect(pairConflicts(a1, b1, rules({ different_positions: true }), 2)).toEqual([{ kind: "same_position", position: 1 }]);
    expect(pairConflicts(a1, b2, rules({ different_positions: true }), 2)).toEqual([]);
    expect(pairConflicts(a1, null, rules({ different_positions: true }), 2)).toEqual([]);
    expect(pairConflicts(a1, a2, rules(), 1)).toEqual([]);
  });
  it("slotConflicts lists each match's problems", () => {
    const q = field(2, 2);
    expect(slotConflicts(["P1#1", "P1#2", "P2#1", "P2#2"], q, rules({ different_positions: true }))).toEqual([[{ kind: "same_pool", pool: 1 }], [{ kind: "same_pool", pool: 2 }]]);
    expect(slotConflicts(["P1#1", "P2#2", "P2#1", "P1#2"], q, rules({ different_positions: true }))).toEqual([[], []]);
  });
});

describe("Draw for me: first round (T8 batch 3)", () => {
  it("8 pools × 2 with both options: always every team once, pool winner v runner-up from another pool", () => {
    const q = field(8, 2), r = rules({ avoid_same_pool: true, different_positions: true });
    for (let s = 1; s <= 200; s++) {
      const slots = randomFirstRound(q, r, seeded(s))!;
      expect(validSlots(slots, q)).toBe(true);
      expect(slotConflicts(slots, q, r).flat()).toEqual([]);
    }
  });
  it("is random: different seeds give different draws", () => {
    const q = field(8, 2), r = rules({ avoid_same_pool: true, different_positions: true });
    const draws = new Set(Array.from({ length: 20 }, (_, s) => JSON.stringify(randomFirstRound(q, r, seeded(s + 1)))));
    expect(draws.size).toBeGreaterThan(15);
  });
  it("byes go to the best seeds; 6 qualifiers → 2 byes for seeds 1 and 2", () => {
    const q = field(3, 2);
    for (let s = 1; s <= 50; s++) {
      const slots = randomFirstRound(q, rules(), seeded(s))!;
      expect(validSlots(slots, q)).toBe(true);
      const byes = Array.from({ length: 4 }, (_, i) => [slots[2 * i], slots[2 * i + 1]]).filter(([, b]) => b === null).map(([a]) => a).sort();
      expect(byes).toEqual(["P1#1", "P2#1"]);
    }
  });
  it("returns null when no valid draw exists (winners v runners-up with one per pool)", () => {
    expect(randomFirstRound(field(4, 1), rules({ different_positions: true }), seeded(1))).toBeNull();
    expect(randomFirstRound([], rules())).toBeNull();
  });
  it("uses crypto.getRandomValues by default, without modulo bias (rejects the top of the range)", () => {
    const spy = vi.spyOn(crypto, "getRandomValues").mockImplementationOnce((b) => { (b as Uint32Array)[0] = 0xffff_ffff; return b; }).mockImplementationOnce((b) => { (b as Uint32Array)[0] = 7; return b; });
    expect(cryptoRng(3)).toBe(1);
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
    for (let i = 0; i < 100; i++) expect(cryptoRng(5)).toBeLessThan(5);
    expect(() => cryptoRng(0)).toThrow();
    expect(shuffle([1, 2, 3, 4]).sort()).toEqual([1, 2, 3, 4]);
  });
  it("randomPairs pairs every item once", () => {
    const pairs = randomPairs(["q1", "q2", "q3", "q4"], seeded(3));
    expect(pairs).toHaveLength(2);
    expect(pairs.flat().sort()).toEqual(["q1", "q2", "q3", "q4"]);
  });
});

describe("rules: knockout options (T8 batch 3)", () => {
  it("differences compares what the options do: explicit T4 defaults aren't changes", () => {
    expect(differences(rules({ avoid_same_pool: true, knockout_draw: "fixed", different_positions: false }))).toEqual([]);
    expect(differences(rules({ pairing: "manual", avoid_same_pool: true }))).toEqual(["pairing"]);
    expect(differences(rules({ knockout_draw: "each_round", different_positions: true }))).toEqual(["different_positions", "knockout_draw"]);
  });
});

describe("roundDraw (T8 batch 3)", () => {
  const node = (id: string, round: number, position: number, stage: string, extra: Partial<BracketNode> = {}): BracketNode => ({
    id, round_number: round, position, stage, team_a: null, team_b: null, winner: null, loser: null, bye: false, settled: false, fixture_id: null, director_override: null, match: null, ...extra,
  });
  const draw = { draw: true };
  const qfs = (settled: boolean) => [1, 2, 3, 4].map((p) => node(`qf${p}`, 1, p, "quarterfinal", { settled, winner: settled ? `w${p}` : null }));
  const finals = [node("f", 3, 1, "final", { source_a: { node: "sf1" }, source_b: { node: "sf2" } }), node("t", 3, 2, "third_place", { source_a: { node: "sf1", outcome: "loser" }, source_b: { node: "sf2", outcome: "loser" } })];
  const state = (nodes: BracketNode[], knockout_draw: "fixed" | "each_round" = "each_round") => ({ rules: rules({ knockout_draw }), bracket_confirmed: true, nodes }) as Pick<AdvancementState, "rules" | "nodes" | "bracket_confirmed">;
  const undrawn = [node("sf1", 2, 1, "semifinal", { source_a: draw, source_b: draw }), node("sf2", 2, 2, "semifinal", { source_a: draw, source_b: draw })];
  it("waits until the quarterfinals are decided, then the semifinals are ready to draw", () => {
    expect(roundDraw(state([...qfs(false), ...undrawn, ...finals]))).toMatchObject({ round: 2, stage: "semifinal", previous: "quarterfinal", mode: "waiting" });
    expect(roundDraw(state([...qfs(true), ...undrawn, ...finals]))).toMatchObject({ mode: "ready", entries: [{ node: "qf1", team: "w1" }, { node: "qf2", team: "w2" }, { node: "qf3", team: "w3" }, { node: "qf4", team: "w4" }], current: null });
  });
  it("redraw while no semifinal is called; none once one is", () => {
    const match = (status: "scheduled" | "called") => ({ status, started_at: null } as BracketNode["match"]);
    const drawn = (status: "scheduled" | "called") => [node("sf1", 2, 1, "semifinal", { source_a: { node: "qf1" }, source_b: { node: "qf4" }, match: match(status) }), node("sf2", 2, 2, "semifinal", { source_a: { node: "qf2" }, source_b: { node: "qf3" }, match: match("scheduled") })];
    expect(roundDraw(state([...qfs(true), ...drawn("scheduled"), ...finals]))).toMatchObject({ mode: "redraw", current: [["qf1", "qf4"], ["qf2", "qf3"]] });
    expect(roundDraw(state([...qfs(true), ...drawn("called"), ...finals]))).toBeNull();
  });
  it("nothing to draw in a fixed bracket", () => {
    expect(roundDraw(state([...qfs(true), ...undrawn, ...finals], "fixed"))).toBeNull();
  });
});
