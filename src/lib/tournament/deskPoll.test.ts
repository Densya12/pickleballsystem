import { describe, expect, it } from "vitest";
import type { DeskMatch, DeskState } from "./desk";
import { DeskCopy, type DeskPollResponse } from "./deskPoll";

const match = (id: string, extra: Partial<DeskMatch> = {}): DeskMatch => ({
  id, team_a: `${id}a`, team_b: `${id}b`, name_a: "North", name_b: "South", pool_number: 1, round_number: 1, status: "scheduled",
  court_number: null, score_revision: 0, games: [], scoring_rules: null, winner: null, finished_at: null, ineligible: null, ...extra,
});
const state = (fixtures: DeskMatch[]): DeskState => ({
  id: "t", name: "Dummy Cup", revision: 1, admin: true, court_count: 2, rest: 0, points: 11, margin: 2, needed: 1, format: "rally",
  confirmed: true, teams: [{ id: "x", name: "North", arrived: null }], assignments: [], fixtures, audit: [],
});
const hashes = (fixtures: Record<string, string>, order = "o1") => ({ meta: "m1", teams: "t1", audit: null, order, fixtures });
const meta = (({ id, name, revision, admin, court_count, rest, points, margin, needed, format, confirmed, assignments }: DeskState) =>
  ({ id, name, revision, admin, court_count, rest, points, margin, needed, format, confirmed, assignments }))(state([]));

describe("DeskCopy (tournament_desk_poll, Batch C)", () => {
  it("first poll: sends no fingerprints, takes everything, then remembers them", () => {
    const copy = new DeskCopy(state([match("m1")]));
    expect(copy.knownFor()).toEqual({ fixtures: {} });
    const next = copy.apply({ kind: "changes", all: "A", hashes: hashes({ m1: "h1", m2: "h2" }), fixtures: [match("m1"), match("m2")], meta, teams: [], ids: ["m1", "m2"] });
    expect(next?.fixtures.map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(next?.teams).toEqual([]);
    expect(copy.knownFor()).toEqual({ all: "A", meta: "m1", teams: "t1", audit: undefined, order: "o1", fixtures: { m1: "h1", m2: "h2" } });
  });

  it("line-ups: their own part, kept while unchanged; null when switched off", () => {
    const copy = new DeskCopy(state([]));
    const lineups = { locked_at: null, auto: false, teams: { x: { players: ["Ana"], games: { "1": { p: [1], c: false } } } } };
    expect(copy.apply({ kind: "changes", all: "A", hashes: { ...hashes({}), lineups: "l1" }, fixtures: [], meta, teams: [], ids: [], lineups })?.lineups).toEqual(lineups);
    expect(copy.knownFor().lineups).toBe("l1");
    expect(copy.apply({ kind: "changes", all: "B", hashes: { ...hashes({}), lineups: "l1", meta: "m2" }, fixtures: [], meta: { ...meta, revision: 2 } })?.lineups).toEqual(lineups);
    expect(copy.apply({ kind: "changes", all: "C", hashes: { ...hashes({}), lineups: "l0" }, fixtures: [], lineups: null })?.lineups).toBeNull();
  });

  it("unchanged: no new state", () => {
    const copy = new DeskCopy(state([]));
    copy.apply({ kind: "changes", all: "A", hashes: hashes({ m1: "h1" }), fixtures: [match("m1")], meta, teams: [], ids: ["m1"] });
    expect(copy.apply({ kind: "unchanged", all: "A" })).toBeNull();
    expect(copy.knownFor().all).toBe("A");
  });

  it("one point: only that fixture comes back; the others and the order are kept", () => {
    const copy = new DeskCopy(state([]));
    copy.apply({ kind: "changes", all: "A", hashes: hashes({ m1: "h1", m2: "h2" }), fixtures: [match("m1"), match("m2")], meta, teams: [], ids: ["m1", "m2"] });
    const scored = match("m2", { status: "playing", games: [{ a: 1, b: 0 }], score_revision: 1 });
    const next = copy.apply({ kind: "changes", all: "B", hashes: hashes({ m2: "h2b" }), fixtures: [scored] });
    expect(next?.fixtures).toEqual([match("m1"), scored]);
    expect(next?.teams).toEqual([]);
    expect(copy.knownFor().fixtures).toEqual({ m1: "h1", m2: "h2b" });
  });

  it("a new order (knockout drawn): follows the ids and forgets fixtures that left", () => {
    const copy = new DeskCopy(state([]));
    copy.apply({ kind: "changes", all: "A", hashes: hashes({ m1: "h1", m2: "h2" }), fixtures: [match("m1"), match("m2")], meta, teams: [], ids: ["m1", "m2"] });
    const next = copy.apply({ kind: "changes", all: "B", hashes: hashes({ k1: "k" }, "o2"), fixtures: [match("k1")], ids: ["m2", "k1"] });
    expect(next?.fixtures.map((m) => m.id)).toEqual(["m2", "k1"]);
    expect(copy.knownFor().fixtures).toEqual({ m2: "h2", k1: "k" });
  });

  it("the score log: kept while not asked for; its fingerprint is remembered for the next ask", () => {
    const copy = new DeskCopy(state([]));
    const log = [{ request_id: "r", actor: null, fixture_id: "m1", created_at: "2026-12-14T00:00:00Z", payload: { kind: "point", args: {} }, before_value: match("m1"), after_value: match("m1") }];
    copy.apply({ kind: "changes", all: "A", hashes: { ...hashes({ m1: "h1" }), audit: "a1" }, fixtures: [match("m1")], meta, teams: [], audit: log, ids: ["m1"] });
    const next = copy.apply({ kind: "changes", all: "B", hashes: hashes({}), fixtures: [] });
    expect(next?.audit).toEqual(log);
    expect(copy.knownFor().audit).toBe("a1");
  });

  it("an incomplete answer starts over: the next poll sends no fingerprints and gets everything", () => {
    const copy = new DeskCopy(state([]));
    copy.apply({ kind: "changes", all: "A", hashes: hashes({ m1: "h1" }), fixtures: [match("m1")], meta, teams: [], ids: ["m1"] });
    expect(copy.apply({ kind: "changes", all: "B", hashes: hashes({}, "o2"), fixtures: [], ids: ["m1", "lost"] } as DeskPollResponse)).toBeNull();
    expect(copy.knownFor()).toEqual({ fixtures: {} });
  });
});
