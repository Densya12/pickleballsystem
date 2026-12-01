import { describe, expect, it } from "vitest";
import { fixtureCount, makePools, poolLabel, poolSizes, roundRobin, swapTeam, validDrawConfig } from "./draw";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `team-${i + 1}`);

describe("D44/T2 pool draw", () => {
  it.each([[32, 8, [4,4,4,4,4,4,4,4], 48], [30, 8, [4,4,4,4,4,4,3,3], 42], [4, 1, [4], 6]] as const)(
    "%i teams across %i pools", (n, k, sizes, total) => {
      expect(poolSizes(n, k)).toEqual(sizes);
      const pools = makePools(ids(n), k);
      expect(pools.flatMap((p) => p.team_ids).sort()).toEqual(ids(n).sort());
      expect(pools.flatMap((p) => roundRobin(p.team_ids, p.number))).toHaveLength(total);
    },
  );
  it("validates incomplete rosters, integer settings, minimum size, and qualifiers", () => {
    for (const [n,k,q] of [[3,1,1],[65,8,2],[4,3,1],[4,0,1],[4,1,5],[30,8,4],[4,1,0],[4,1,1.5],[4,1.5,1]]) {
      expect(validDrawConfig(n,k,q), `${n}/${k}/${q}`).toBe(false);
    }
    expect(validDrawConfig(30,8,3)).toBe(true);
    expect(validDrawConfig(64,32,2)).toBe(true);
  });
  it("circle method covers every unordered pair once, without self-play or round collisions, for sizes 2–64", () => {
    for (let n = 2; n <= 64; n++) {
      const fixtures = roundRobin(ids(n));
      const pairs = new Set(fixtures.map((f) => [f.team_a, f.team_b].sort().join("/")));
      expect(fixtures).toHaveLength(fixtureCount(n));
      expect(pairs.size).toBe(fixtures.length);
      expect(fixtures.every((f) => f.team_a !== f.team_b)).toBe(true);
      const rounds = n % 2 ? n : n - 1;
      for (let r = 1; r <= rounds; r++) {
        const players = fixtures.filter((f) => f.round_number === r).flatMap((f) => [f.team_a, f.team_b]);
        expect(new Set(players).size).toBe(players.length);
        expect(players).toHaveLength(n - n % 2);
      }
    }
  });
  it("odd pools give each team exactly one idle round", () => {
    const teams = ids(3);
    const fixtures = roundRobin(teams);
    for (const team of teams) expect(fixtures.filter((f) => f.team_a === team || f.team_b === team)).toHaveLength(2);
    expect(new Set(fixtures.map((f) => f.round_number)).size).toBe(3);
  });
  it("randomization and manual swaps preserve roster input, balanced sizes, and exact coverage", () => {
    const teams = ids(30);
    const copy = [...teams];
    const manual = makePools(teams, 8);
    const random = makePools(teams, 8, () => 0.25);
    expect(random).not.toEqual(manual);
    expect(teams).toEqual(copy);
    const changed = swapTeam(random, 0, 0, random[7].team_ids[0]);
    expect(changed[0].team_ids[0]).toBe(random[7].team_ids[0]);
    expect(changed[7].team_ids[0]).toBe(random[0].team_ids[0]);
    expect(changed.map((p) => p.team_ids.length)).toEqual(poolSizes(30,8));
    expect(changed.flatMap((p) => p.team_ids).sort()).toEqual(copy.sort());
    expect(swapTeam(random,0,0,random[0].team_ids[0])).toEqual(random);
  });
  it("labels all 32 possible pools distinctly", () => {
    expect([poolLabel(0),poolLabel(25),poolLabel(26),poolLabel(31)]).toEqual(["A","Z","AA","AF"]);
  });
});
