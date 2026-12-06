import { avoidsSamePool, bracketSize, differentPositions, drawsEachRound, type AdvancementRules, type Qualifier } from "./rules";
import type { AdvancementState } from "./types";

/*
 * T8 batch 3 (draft D47, RD-8 to RD-12): first-round pairing checks and the
 * draws the desk can make on its own device. The server checks the same
 * rules again (t4_apply 'bracket' and 'round_draw'); a random draw is only a
 * suggestion the desk sees, reviews and confirms: the database stores the
 * pairs and the method, never a random number.
 */

export type DrawRules = Pick<AdvancementRules, "avoid_same_pool" | "different_positions" | "pairing">;
export type PairConflict = { kind: "same_pool"; pool: number } | { kind: "same_position"; position: number };

/** The number of pools the qualifiers come from (the same-pool rule only applies with more than one). */
export const poolCount = (qualifiers: Qualifier[]) => new Set(qualifiers.map((q) => q.pool)).size;

/** What's wrong with one first-round pair under the rules, as the server checks it. A bye never conflicts. */
export function pairConflicts(a: Qualifier | null | undefined, b: Qualifier | null | undefined, rules: DrawRules, pools: number): PairConflict[] {
  if (!a || !b) return [];
  const out: PairConflict[] = [];
  if (avoidsSamePool(rules) && pools > 1 && a.pool === b.pool) out.push({ kind: "same_pool", pool: a.pool });
  if (differentPositions(rules) && a.position === b.position) out.push({ kind: "same_position", position: a.position });
  return out;
}

/** The conflicts of every first-round match in `slots` (pairs of team IDs, null for a bye). */
export function slotConflicts(slots: (string | null)[], qualifiers: Qualifier[], rules: DrawRules): PairConflict[][] {
  const byTeam = new Map(qualifiers.map((q) => [q.team, q]));
  const pools = poolCount(qualifiers);
  return Array.from({ length: Math.floor(slots.length / 2) }, (_, i) => pairConflicts(byTeam.get(slots[2 * i] ?? ""), byTeam.get(slots[2 * i + 1] ?? ""), rules, pools));
}

/** A whole number in [0, n), uniform: crypto.getRandomValues with rejection (no modulo bias). */
export type Rng = (n: number) => number;
export const cryptoRng: Rng = (n) => {
  if (!Number.isInteger(n) || n < 1) throw new RangeError("n must be a positive whole number");
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % n;
};

/** A shuffled copy (Fisher–Yates). */
export function shuffle<T>(items: readonly T[], rng: Rng = cryptoRng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * "Draw for me", first round: a random valid set of matches. Byes go to the
 * best seeds (as in T4); the other teams are paired at random, respecting the
 * same-pool and winners-v-runners-up rules; the match order is random too.
 * Returns the slots (pairs, null for a bye), or null when no valid draw exists.
 */
export function randomFirstRound(qualifiers: Qualifier[], rules: DrawRules, rng: Rng = cryptoRng): (string | null)[] | null {
  const size = bracketSize(qualifiers.length);
  if (!size) return null;
  const bySeed = [...qualifiers].sort((a, b) => a.seed - b.seed);
  const byes = bySeed.slice(0, size - qualifiers.length);
  const pools = poolCount(qualifiers);
  let budget = 20_000; // A random search with backtracking; stop (no draw) rather than freeze on an impossible field.
  function pair(left: Qualifier[]): [Qualifier, Qualifier][] | null {
    if (!left.length) return [];
    const [first, ...others] = left;
    for (const i of shuffle(others.map((_, k) => k), rng)) {
      if (--budget < 0) return null;
      if (pairConflicts(first, others[i], rules, pools).length) continue;
      const rest = pair(others.filter((_, k) => k !== i));
      if (rest) return [[first, others[i]], ...rest];
    }
    return null;
  }
  const pairs = pair(shuffle(bySeed.slice(byes.length), rng));
  if (!pairs) return null;
  const matches: [string, string | null][] = [...byes.map((q) => [q.team, null] as [string, null]), ...pairs.map(([a, b]) => [a.team, b.team] as [string, string])];
  return shuffle(matches, rng).flat();
}

/** "Draw for me", a later round: the previous round's matches paired at random (pair k plays as match k). */
export function randomPairs<T>(items: readonly T[], rng: Rng = cryptoRng): [T, T][] {
  const order = shuffle(items, rng);
  return Array.from({ length: Math.floor(order.length / 2) }, (_, i) => [order[2 * i], order[2 * i + 1]]);
}

/**
 * The round the desk draws next (draw each round): `ready` once the round
 * before it is decided, `waiting` until then, `redraw` while none of its
 * matches has been called (the server's round_draw_locked). Null for a fixed
 * bracket, before the bracket, and once every drawn round has started. The
 * final and third place are never drawn.
 */
export type RoundDraw = {
  round: number;
  stage: string;
  previous: string;
  mode: "waiting" | "ready" | "redraw";
  /** The previous round's matches in order, with their winners (null until decided). */
  entries: { node: string; team: string | null }[];
  /** The saved pairs of previous-round matches, when the round is already drawn. */
  current: [string, string][] | null;
};
export function roundDraw(state: Pick<AdvancementState, "rules" | "nodes" | "bracket_confirmed">): RoundDraw | null {
  if (!state.bracket_confirmed || !drawsEachRound(state.rules)) return null;
  const main = state.nodes.filter((n) => n.stage !== "third_place");
  const round = (r: number) => main.filter((n) => n.round_number === r).sort((a, b) => a.position - b.position);
  const rounds = [...new Set(main.map((n) => n.round_number))].sort((a, b) => a - b).filter((r) => r > 1);
  for (const r of rounds) {
    const nodes = round(r);
    if (nodes.length < 2) break;
    const prev = round(r - 1);
    const base = { round: r, stage: nodes[0].stage, previous: prev[0]?.stage ?? "", entries: prev.map((n) => ({ node: n.id, team: n.settled ? n.winner : null })) };
    if (nodes.some((n) => n.source_a?.draw || n.source_b?.draw)) return { ...base, mode: prev.every((n) => n.settled) ? "ready" : "waiting", current: null };
    if (nodes.every((n) => !n.match || (n.match.status === "scheduled" && !n.match.started_at)))
      return { ...base, mode: "redraw", current: nodes.map((n) => [n.source_a?.node ?? "", n.source_b?.node ?? ""]) };
  }
  return null;
}
