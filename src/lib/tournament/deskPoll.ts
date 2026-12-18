import type { DeskMatch, DeskState } from "./desk";

/**
 * Batch C (P1): the client's copy of the desk state for `tournament_desk_poll`.
 *
 * The server splits the state into parts and fingerprints each one (meta, teams, the score log,
 * the fixture order, every fixture, the line-ups). This copy remembers the fingerprints it holds and sends them
 * back with each poll; the answer is "unchanged", or only the parts and fixtures that differ.
 * `apply` merges an answer and returns the new full state (or null when nothing changed).
 */
type Meta = Omit<DeskState, "teams" | "fixtures" | "audit" | "lineups">;
type Hashes = { meta: string; teams: string; audit: string | null; order: string; fixtures: Record<string, string>; lineups?: string };
export type DeskPollResponse =
  | { kind: "unchanged"; all: string }
  | { kind: "changes"; all: string; hashes: Hashes; fixtures: DeskMatch[]; meta?: Meta; teams?: DeskState["teams"]; audit?: DeskState["audit"]; lineups?: DeskState["lineups"]; ids?: string[] };
export type DeskPollKnown = { all?: string; meta?: string; teams?: string; audit?: string; order?: string; lineups?: string; fixtures: Record<string, string> };

export class DeskCopy {
  private known: DeskPollKnown = { fixtures: {} };
  private state: DeskState;
  private rows: Map<string, DeskMatch>;
  private order: string[];

  /** Starts from the server-rendered state; its fingerprints are unknown, so the first poll brings everything once. */
  constructor(initial: DeskState) {
    this.state = initial;
    this.rows = new Map(initial.fixtures.map((m) => [m.id, m]));
    this.order = initial.fixtures.map((m) => m.id);
  }

  /** What to send as p_known. Kept small: one 16-character fingerprint per fixture. */
  knownFor(): DeskPollKnown {
    return { ...this.known, fixtures: { ...this.known.fixtures } };
  }

  /** Merges one answer. Returns the new state, or null when nothing changed (or the answer was incomplete: the next poll then starts over). */
  apply(response: DeskPollResponse): DeskState | null {
    if (response.kind === "unchanged") return response.all === this.known.all ? null : this.reset();
    const { hashes } = response;
    for (const m of response.fixtures) this.rows.set(m.id, m);
    if (response.ids) {
      this.order = response.ids;
      const keep = new Set(response.ids);
      for (const id of [...this.rows.keys()]) if (!keep.has(id)) this.rows.delete(id);
    }
    const fixtures = this.order.map((id) => this.rows.get(id));
    if (fixtures.some((m) => !m)) return this.reset();
    const fixtureHashes = response.ids
      ? Object.fromEntries(response.ids.map((id) => [id, hashes.fixtures[id] ?? this.known.fixtures[id]]).filter(([, h]) => h))
      : { ...this.known.fixtures, ...hashes.fixtures };
    this.state = {
      ...this.state,
      ...(response.meta ?? {}),
      teams: response.teams ?? this.state.teams,
      audit: response.audit ?? this.state.audit,
      // Line-ups: their own part; null (switched off) is an answer too.
      lineups: "lineups" in response ? response.lineups ?? null : this.state.lineups,
      fixtures: fixtures as DeskMatch[],
    };
    // The score log's fingerprint is kept while no page asks for it, so asking again only downloads it if it changed.
    this.known = { all: response.all, meta: hashes.meta, teams: hashes.teams, audit: hashes.audit ?? this.known.audit, order: hashes.order, lineups: hashes.lineups, fixtures: fixtureHashes };
    return this.state;
  }

  private reset(): null {
    this.known = { fixtures: {} };
    return null;
  }
}
