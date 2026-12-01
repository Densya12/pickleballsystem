/** D44/T2. These are team fixtures, independent of pairs, squads, or game scoring. */
export type Fixture = { pool_number: number; round_number: number; team_a: string; team_b: string };
export type Pool = { number: number; team_ids: string[] };
export type SavedDraw = { pool_count: number; qualifiers_per_pool: number; pools: Pool[]; fixtures: Fixture[] };

export function poolLabel(index: number): string {
  let label = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    label = String.fromCharCode(65 + (n - 1) % 26) + label;
  }
  return label;
}

export function poolSizes(teamCount: number, poolCount: number): number[] {
  if (!Number.isInteger(teamCount) || teamCount < 4 || teamCount > 64 ||
      !Number.isInteger(poolCount) || poolCount < 1 || poolCount > Math.floor(teamCount / 2)) return [];
  return Array.from({ length: poolCount }, (_, i) => Math.floor(teamCount / poolCount) + (i < teamCount % poolCount ? 1 : 0));
}

export function validDrawConfig(teamCount: number, poolCount: number, qualifiers: number): boolean {
  const sizes = poolSizes(teamCount, poolCount);
  return sizes.length > 0 && Number.isInteger(qualifiers) && qualifiers >= 1 && qualifiers <= Math.min(...sizes);
}

export const fixtureCount = (size: number) => size * (size - 1) / 2;

/** Fixed first slot; rotate the others. A null slot is an idle team, never a fixture. */
export function roundRobin(teamIds: string[], poolNumber = 1): Fixture[] {
  if (teamIds.length < 2 || new Set(teamIds).size !== teamIds.length) return [];
  let ring: (string | null)[] = [...teamIds];
  if (ring.length % 2) ring.push(null);
  const fixtures: Fixture[] = [];
  for (let round = 1; round < ring.length; round++) {
    for (let i = 0; i < ring.length / 2; i++) {
      const a = ring[i];
      const b = ring[ring.length - 1 - i];
      if (a !== null && b !== null) fixtures.push({ pool_number: poolNumber, round_number: round, team_a: a, team_b: b });
    }
    ring = [ring[0], ring[ring.length - 1], ...ring.slice(1, -1)];
  }
  return fixtures;
}

export function makePools(teamIds: string[], poolCount: number, random?: () => number): Pool[] {
  const sizes = poolSizes(teamIds.length, poolCount);
  if (!sizes.length || new Set(teamIds).size !== teamIds.length) return [];
  const order = [...teamIds];
  if (random) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  let offset = 0;
  return sizes.map((size, i) => {
    const team_ids = order.slice(offset, offset + size);
    offset += size;
    return { number: i + 1, team_ids };
  });
}

/** Accessible slot selection swaps teams, preserving sizes and one occurrence per team. */
export function swapTeam(pools: Pool[], poolIndex: number, slot: number, teamId: string): Pool[] {
  const otherPool = pools.findIndex((p) => p.team_ids.includes(teamId));
  if (otherPool < 0 || !pools[poolIndex]?.team_ids[slot]) return pools;
  const next = pools.map((p) => ({ ...p, team_ids: [...p.team_ids] }));
  const otherSlot = next[otherPool].team_ids.indexOf(teamId);
  const replaced = next[poolIndex].team_ids[slot];
  next[poolIndex].team_ids[slot] = teamId;
  next[otherPool].team_ids[otherSlot] = replaced;
  return next;
}
