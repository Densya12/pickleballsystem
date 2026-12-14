import type { AdvancementState } from "@/lib/tournament/advancement/types";
import type { DeskMatch, DeskState } from "@/lib/tournament/desk";

/**
 * Batch C: the Standings tab re-fetches the advancement model (58–112 KB) only when the desk's own
 * 2-second poll brings something the standings depend on, not every 3 s.
 *
 * What the standings depend on, as the desk sees it:
 * - the event's revision: every desk and advancement action (settings, arrivals, calls, rules, tie
 *   order, exceptions, bracket) bumps it, from this tab or any other;
 * - each match's status, winner, review flag, administrative result, and its games once finished.
 * A point in a live game is not in the key: it can't change a standings row, and the bracket's live
 * scores come from the desk instead (withLiveScores).
 */
export function standingsKey(desk: DeskState): string {
  return JSON.stringify([
    desk.revision,
    desk.fixtures.map((f) => [f.id, f.status, f.winner, !!f.needs_review, f.administrative_kind ?? null, f.administrative_scores ?? null, f.status === "finished" ? f.games : null]),
  ]);
}

/**
 * The advancement model with the desk's live scores laid over it: a match takes the desk's copy when
 * the desk's is newer (a higher score_revision), so the bracket's live scores stay as fresh as the
 * desk's (2 s) without re-fetching the whole model on every point. Unchanged input comes back as is.
 */
export function withLiveScores(model: AdvancementState, desk: DeskState | null | undefined): AdvancementState {
  if (!desk) return model;
  const live = new Map(desk.fixtures.map((f) => [f.id, f]));
  const newer = <M extends DeskMatch>(m: M): M => {
    const d = live.get(m.id);
    return d && d.score_revision > m.score_revision ? { ...m, ...d } : m;
  };
  let changed = false;
  const matches = model.matches.map((m) => { const n = newer(m); if (n !== m) changed = true; return n; });
  const nodes = model.nodes.map((node) => {
    if (!node.match) return node;
    const n = newer(node.match);
    if (n === node.match) return node;
    changed = true;
    return { ...node, match: n };
  });
  return changed ? { ...model, matches, nodes } : model;
}
