import type { AdvancementState } from "./types";

type ForfeitSelection = { team: string; match: string };

export const forfeitQuery = (selection: ForfeitSelection) => new URLSearchParams(selection).toString();

export function forfeitSelection(
  matches: AdvancementState["matches"],
  team: string | string[] | null | undefined,
  match: string | string[] | null | undefined,
): ForfeitSelection | undefined {
  if (typeof team !== "string" || typeof match !== "string") return;
  if (matches.some((m) => m.id === match && m.status !== "finished"
    && m.ineligible !== "withdrawn" && (m.team_a === team || m.team_b === team))) return { team, match };
}

/*
 * T1 (TUX-05): what needs the director before the knockout, across every pool at once.
 *
 * The server refuses the knockout (`pool_unsettled`, `replacement_required`) for the same reasons,
 * but only says "a pool"; this names the pool and where to fix it, so Standings and Confirm
 * knockout step 2 can list them. Pure: no words here, the screens choose them.
 */

export type Decision =
  /**
   * The knockout rules aren't confirmed yet (PD-A). Event-wide, listed first: every outcome needs them,
   * and changing the tiebreakers there can settle a tie. Confirm knockout's step 1 is this decision.
   */
  | { kind: "rules" }
  /** A complete pool with a tie the tiebreakers can't settle: the director orders it (Exceptions › Tie order). */
  | { kind: "tie"; pool: number; teams: string[] }
  /** Matches whose teams changed after an outcome: mark them reviewed (Exceptions › Matches to review). */
  | { kind: "review"; pool: number | null; count: number }
  /** A withdrawn team in a complete pool, and the rules say the director picks who replaces it. */
  | { kind: "replacement"; pool: number }
  /** Pool matches not finished yet (Courts). Only when asked for: see `left` below. */
  | { kind: "left"; pool: number; count: number; matches: { a: string; b: string }[] };

type PoolMatch = AdvancementState["matches"][number];

export type DecisionOptions = {
  /**
   * List unfinished pool matches too. Standings asks only near the end of pool play (a few matches
   * left), so the list doesn't fill up with every scheduled match; step 2 always asks.
   */
  left?: boolean;
};

/** A scheduled pool match of a withdrawn team is never played (T4), so it doesn't hold a pool open. */
const neverPlayed = (m: AdvancementState["matches"][number]) => m.status === "scheduled" && m.ineligible === "withdrawn";
const isPool = (m: AdvancementState["matches"][number]) => (m.stage ?? "pool") === "pool";

/** Unfinished pool matches, the way pool play counts them (stage.ts). */
export function poolMatchesLeft(state: Pick<AdvancementState, "matches">): number {
  return state.matches.filter((m) => isPool(m) && m.status !== "finished" && !neverPlayed(m)).length;
}

/**
 * Everything that stops the knockout: the knockout rules first, then by pool (pool A first). Empty once
 * the bracket is confirmed. Before the rules are confirmed, a tie is measured with the standard rules.
 */
export function needsDecision(state: AdvancementState, { left = false }: DecisionOptions = {}): Decision[] {
  if (state.bracket_confirmed) return [];
  const byId = new Map(state.pools.map((p) => [p.id, p.number]));
  const poolOf = (m: AdvancementState["matches"][number]) => (m.pool_id ? byId.get(m.pool_id) : undefined) ?? m.pool_number ?? null;
  // Advancement matches carry team IDs; the names come from the standings rows.
  const names = new Map(state.pools.flatMap((p) => p.rows.map((r) => [r.team, r.name] as const)));
  const name = (team: string, fallback: string | undefined) => names.get(team) ?? fallback ?? "—";
  const out: Decision[] = state.rules_confirmed ? [] : [{ kind: "rules" }];

  for (const pool of [...state.pools].sort((a, b) => a.number - b.number)) {
    const matches = state.matches.filter((m) => isPool(m) && poolOf(m) === pool.number);
    const open = matches.filter((m) => m.status !== "finished" && !neverPlayed(m));
    if (left && open.length) {
      out.push({ kind: "left", pool: pool.number, count: open.length, matches: open.map((m) => ({ a: name(m.team_a, m.name_a), b: name(m.team_b, m.name_b) })) });
    }
    // The tie order can only be confirmed once the pool is complete (T4 'order').
    const tied = pool.rows.filter((r) => r.unresolved);
    if (pool.complete && tied.length) out.push({ kind: "tie", pool: pool.number, teams: tied.map((r) => r.name) });
    const review = matches.filter((m) => m.needs_review).length;
    if (review) out.push({ kind: "review", pool: pool.number, count: review });
    if (state.qualification_issue === "replacement_required" && state.rules.replacement === "director" && pool.complete && pool.rows.some((r) => !r.eligible)) {
      out.push({ kind: "replacement", pool: pool.number });
    }
  }
  const knockoutReview = state.matches.filter((m) => !isPool(m) && m.needs_review).length;
  if (knockoutReview) out.push({ kind: "review", pool: null, count: knockoutReview });
  return out;
}

/** T1 (TUX-06): the match being played first, then called, then not played yet; played ones last. */
const STATUS_ORDER: Record<PoolMatch["status"], number> = { playing: 0, called: 1, scheduled: 2, finished: 3 };
export function affectedMatches(matches: PoolMatch[], team: string): PoolMatch[] {
  return matches
    .filter((m) => m.team_a === team || m.team_b === team)
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
      || Number((a.stage ?? "pool") !== "pool") - Number((b.stage ?? "pool") !== "pool")
      || a.round_number - b.round_number);
}
/** The default: the team's next unplayed match, never a played one ("" when none is left). */
export const defaultMatch = (list: PoolMatch[]) => list.find((m) => m.status !== "finished")?.id ?? "";

/** Confirm knockout can be offered: nothing but the rules, which its step 1 confirms. */
export const knockoutClear = (items: Decision[]) => items.every((d) => d.kind === "rules");
