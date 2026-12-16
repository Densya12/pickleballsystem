import type { OutboxItem } from "@/lib/outbox/rules";
import { gameName, gameRules, gameWinner, matchWinner, scoreWinner, type DeskMatch, type DeskState, type Game, type Rules } from "./desk";

/*
 * T7 (D46) step 9–11: what the Courts tab and the scorer screen show, worked
 * out from the desk snapshot only. Nothing here decides eligibility: the
 * database re-checks arrival, rest and court use on every Call (T3), and its
 * reason code (`ineligible`) is only explained here by team name.
 */

export const isActive = (m: DeskMatch) => m.status === "called" || m.status === "playing";

export const courtNumbers = (state: Pick<DeskState, "court_count">) => Array.from({ length: state.court_count ?? 0 }, (_, i) => i + 1);

export const matchOnCourt = (state: Pick<DeskState, "fixtures">, court: number) =>
  state.fixtures.find((m) => m.court_number === court && isActive(m)) ?? null;

export const courtStatus = (match: DeskMatch | null) =>
  match ? (match.status === "called" ? "called" : "playing") : "free";

/**
 * PD-2: each free court suggests one callable match, in the database's order
 * (round, then pool), and never one that shares a team with another court's
 * suggestion.
 */
export function suggestions(state: Pick<DeskState, "court_count" | "fixtures">): Map<number, DeskMatch> {
  const taken = new Set<string>();
  const callable = state.fixtures.filter((m) => m.status === "scheduled" && !m.ineligible);
  const result = new Map<number, DeskMatch>();
  for (const court of courtNumbers(state)) {
    if (matchOnCourt(state, court)) continue;
    const match = callable.find((m) => !taken.has(m.team_a) && !taken.has(m.team_b));
    if (!match) continue;
    result.set(court, match);
    taken.add(match.team_a).add(match.team_b);
  }
  return result;
}

/** Why a scheduled match can't be called yet, by team name. */
export type Blocker =
  | { kind: "arrival"; names: string[] }
  | { kind: "busy"; names: string[]; court: number | null }
  | { kind: "rest"; names: string[]; minutes: number; releases: { name: string; at: number }[] }
  | { kind: "withdrawn" | "review" | "state" | "other" };

const teamName = (m: DeskMatch, team: string) => (team === m.team_a ? m.name_a : m.name_b);

export function missingMatchTeams(state: Pick<DeskState, "teams">, match: DeskMatch) {
  if (match.status !== "scheduled" || match.ineligible !== "arrival") return [];
  return state.teams.filter((team) => !team.arrived && (team.id === match.team_a || team.id === match.team_b));
}

export const canActOnCourt = (match: DeskMatch) =>
  match.status === "called" || (match.status === "scheduled" && !match.ineligible);

/** When each team's rest ends (ms), from its last finished match (as the database counts it). */
function restEnds(state: Pick<DeskState, "fixtures" | "rest">, team: string): number | null {
  const finished = state.fixtures
    .filter((f) => f.status === "finished" && f.finished_at && (f.team_a === team || f.team_b === team) && (!f.administrative_kind || f.started_at))
    .map((f) => Date.parse(f.finished_at!));
  if (!finished.length) return null;
  return Math.max(...finished) + state.rest * 1000;
}

export function blocker(state: Pick<DeskState, "fixtures" | "teams" | "rest">, m: DeskMatch, now = Date.now()): Blocker | null {
  if (!m.ineligible) return null;
  const sides = [m.team_a, m.team_b];
  switch (m.ineligible) {
    case "arrival": {
      const missing = sides.filter((team) => !state.teams.find((t) => t.id === team)?.arrived);
      return { kind: "arrival", names: (missing.length ? missing : sides).map((team) => teamName(m, team)) };
    }
    case "busy": {
      const elsewhere = state.fixtures.filter((f) => f.id !== m.id && isActive(f) && sides.some((team) => team === f.team_a || team === f.team_b));
      const busy = sides.filter((team) => elsewhere.some((f) => f.team_a === team || f.team_b === team));
      // Name a court only when every reserved team is on that court.
      const courts = new Set(elsewhere.map((f) => f.court_number));
      return { kind: "busy", names: (busy.length ? busy : sides).map((team) => teamName(m, team)), court: courts.size === 1 ? elsewhere[0].court_number : null };
    }
    case "rest": {
      const ends = sides.flatMap((team) => {
        const until = restEnds(state, team);
        return until === null ? [] : [{ team, until }];
      });
      const active = ends.filter((x) => x.until > now);
      const shown = active.length ? active : ends;
      const until = shown.length ? Math.max(...shown.map((x) => x.until)) : null;
      return {
        kind: "rest",
        names: (shown.length ? shown.map((x) => x.team) : sides).map((team) => teamName(m, team)),
        minutes: Math.max(1, Math.ceil(((until ?? now) - now) / 60_000)),
        releases: shown.map(({ team, until }) => ({ name: teamName(m, team), at: until })),
      };
    }
    case "withdrawn":
    case "review":
    case "state":
      return { kind: m.ineligible };
    default:
      return { kind: "other" };
  }
}

/** The scheduled matches in calling order: callable ones first, each group in the database's order. */
export function callOrder(state: Pick<DeskState, "fixtures">): DeskMatch[] {
  const scheduled = state.fixtures.filter((m) => m.status === "scheduled");
  return [...scheduled.filter((m) => !m.ineligible), ...scheduled.filter((m) => m.ineligible)];
}

/** A separate queue for the desk. A chosen court already shows its own suggestion. */
export function waitingToPlay(state: Pick<DeskState, "fixtures">, shownOnCourts: Iterable<DeskMatch>): DeskMatch[] {
  const shown = new Set(Array.from(shownOnCourts, (match) => match.id));
  const scheduled = state.fixtures.filter((m) => m.status === "scheduled" && m.ineligible !== "withdrawn" && !shown.has(m.id));
  return [
    ...scheduled.filter((m) => m.ineligible === "arrival"),
    ...scheduled.filter((m) => m.ineligible && m.ineligible !== "arrival"),
    ...scheduled.filter((m) => !m.ineligible),
  ];
}

export function heldArrivals(state: Pick<DeskState, "fixtures" | "teams">) {
  const held = new Map<string, { pools: Set<number>; matches: number }>();
  for (const match of state.fixtures) {
    if (match.status !== "scheduled" || match.ineligible !== "arrival") continue;
    for (const id of [match.team_a, match.team_b]) {
      const group = held.get(id) ?? { pools: new Set<number>(), matches: 0 };
      if (match.pool_number) group.pools.add(match.pool_number);
      group.matches++;
      held.set(id, group);
    }
  }
  return state.teams.flatMap((team) => {
    const group = held.get(team.id);
    return !team.arrived && group ? [{ id: team.id, name: team.name, ...group }] : [];
  });
}

export const teamArrivalsHref = (id: string, team: string) =>
  `/admin/tournaments/${id}/desk/arrivals?${new URLSearchParams({ team })}`;

/** The latest finished matches, newest first. */
export const latestResults = (state: Pick<DeskState, "fixtures">) =>
  state.fixtures.filter((m) => m.status === "finished").sort((a, b) => Date.parse(b.finished_at ?? "0") - Date.parse(a.finished_at ?? "0"));

/** Games won by each side, counting only finished games under the match's rules. */
export function gamesWon(games: Game[], rules: Rules | null): { a: number; b: number } {
  const won = { a: 0, b: 0 };
  if (!rules) return won;
  games.forEach((g, i) => {
    const w = gameWinner(g, rules, i + 1);
    if (w) won[w] += 1;
  });
  return won;
}

/** "Game 2 of 3": the most games a match can take (best of 2n−1). */
export const maxGames = (rules: Rules | null) => (rules ? rules.games * 2 - 1 : 1);

/** The pending score actions of one match on this device (the outbox). */
export const pendingFor = (items: OutboxItem[], match: string) => items.filter((i) => i.args.match === match);

export type ShownScore = {
  games: Game[];
  /** Points this device has not sent yet, per side, in the current game (PD-6). */
  unsent: { a: number; b: number };
  /** Every unsent action of this match (points, next game, final). */
  waiting: number;
  /** The actions a conflict stopped (they will not be sent). */
  blocked: number;
};

/**
 * PD-6: the score a scorer sees right away, the saved games plus this
 * device's unsent points and next-game taps, in order. Blocked actions are
 * never added: a conflict shows the saved score.
 */
export function shownScore(match: DeskMatch, items: OutboxItem[]): ShownScore {
  const queue = pendingFor(items, match.id);
  const blocked = queue.filter((i) => i.args.blocked).length;
  const games = match.games.map((g) => ({ ...g }));
  const unsent = { a: 0, b: 0 };
  if (blocked) return { games, unsent, waiting: queue.length, blocked };
  for (const item of queue) {
    const kind = String(item.args.kind);
    let args: { side?: "a" | "b"; delta?: number } = {};
    try {
      args = JSON.parse(String(item.args.payload ?? "{}"));
    } catch {
      args = {};
    }
    if (kind === "start" && !games.length) games.push({ a: 0, b: 0 });
    // T8 "Game over?": the scorer confirmed (or reopened) the game being played.
    else if (kind === "end_game" && games.length) games[games.length - 1].end = true;
    else if (kind === "reopen_game" && games.length) delete games[games.length - 1].end;
    else if (kind === "next") {
      games.push({ a: 0, b: 0 });
      unsent.a = 0;
      unsent.b = 0;
    } else if (kind === "point" && games.length && (args.side === "a" || args.side === "b") && (args.delta === 1 || args.delta === -1)) {
      const g = games[games.length - 1];
      g[args.side] = Math.max(0, g[args.side] + args.delta);
      unsent[args.side] = Math.max(0, unsent[args.side] + args.delta);
    }
  }
  return { games, unsent, waiting: queue.length, blocked };
}

/** The state of the game being played, from the shown score. */
export function gameState(games: Game[], rules: Rules | null) {
  const current = games.at(-1) ?? null;
  const index = Math.max(games.length, 1);
  const own = rules ? gameRules(rules, index) : null;
  const gameWon = current && rules ? gameWinner(current, rules, index) : null;
  const matchWon = rules ? matchWinner(games, rules) : null;
  /** T8: a "Game over?" game whose score reached its target, not confirmed yet. */
  const reached = current && own?.confirm_end && !current.end ? scoreWinner(current, own) : null;
  return {
    current,
    gameWon,
    matchWon,
    index,
    reached,
    /** This game ends only when the scorer confirms it (T8). */
    confirmEnd: !!own?.confirm_end,
    /** The scorer confirmed this game's end; it can still be reopened while the match is open. */
    ended: !!(current?.end && own?.confirm_end),
    name: gameName(rules, index),
  };
}

/**
 * A finished result the database accepts (T3, per game since T8): every game
 * won under its own rules, the match decided by the last one. An auto-end game
 * stops at its first winning point; a "Game over?" game may go past it and,
 * in a correction, counts as confirmed.
 */
export function validResult(games: Game[], rules: Rules | null): boolean {
  if (!rules || !games.length || games.length > maxGames(rules)) return false;
  for (let i = 0; i < games.length; i++) {
    const gr = gameRules(rules, i + 1);
    const g = games[i];
    const w = scoreWinner(g, gr);
    if (!w) return false;
    if (!gr.confirm_end && scoreWinner({ a: g.a - (w === "a" ? 1 : 0), b: g.b - (w === "b" ? 1 : 0) }, gr)) return false;
    const decided = matchWinner(confirmed(games.slice(0, i + 1), rules), rules);
    if (decided && i < games.length - 1) return false;
  }
  return !!matchWinner(confirmed(games, rules), rules);
}

/** A correction is a complete record: its "Game over?" games count as confirmed (as the database stores them). */
export const confirmed = (games: Game[], rules: Rules) =>
  games.map((g, i) => (gameRules(rules, i + 1).confirm_end ? { ...g, end: true } : g));

/**
 * A latest-results line: the games, then the winner. A result decided at the desk says how
 * ("Won by forfeit: …", Batch C P3-3); no stray " · " when no game was played.
 */
export function resultLine(m: DeskMatch, words: { won: string; wonBy: Record<"forfeit" | "withdrawal" | "retirement", string> }) {
  const winner = m.winner ? `${m.administrative_kind ? words.wonBy[m.administrative_kind] : words.won}: ${m.winner === m.team_a ? m.name_a : m.name_b}` : "";
  return [m.games.map((g) => `${g.a}–${g.b}`).join(" · "), winner].filter(Boolean).join(" · ");
}
