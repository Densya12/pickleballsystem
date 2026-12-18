import type { DeskMatch, GameRule } from "./desk";
import { gameCount } from "./settings";

/*
 * Line-ups: who plays each game of a team match. Off unless Setup › Scoring says who plays a game
 * (per_game[].lineup). One line-up per team per game for the whole event, saved as one-based roster
 * positions (like present_players), through admin_tournament_lineups. Rules only warn.
 */

export type LineupKind = "pair" | "single" | "team";
export type LineupRule = { kind: "both"; category: string } | { kind: "mixed"; categories: [string, string] };
export type LineupTeam = {
  players: string[];
  /** The desk only: each player's category, as on the roster. */
  categories?: (string | null)[] | null;
  /** The scorer only: who of the roster is here (positions). */
  present?: number[];
  /** Game number → positions in order, and "changed after lock". */
  games?: Record<string, { p: number[]; c: boolean }>;
};
export type DeskLineups = { locked_at: string | null; auto: boolean; teams: Record<string, LineupTeam> };
export type LineupGame = { game: number; kind: LineupKind; name?: string; rule?: LineupRule };

export const LINEUP_KINDS = ["pair", "single", "team"] as const satisfies readonly LineupKind[];

/** The games that have a line-up, in order (only games a match can reach). */
export function lineupGames(perGame: GameRule[] | undefined, needed: number | null | undefined): LineupGame[] {
  const last = gameCount(needed ?? 2);
  return (perGame ?? [])
    .filter((g) => g.lineup && g.game <= last)
    .map((g) => ({ game: g.game, kind: g.lineup!, ...(g.name && { name: g.name }), ...(g.lineup === "pair" && g.rule && { rule: g.rule }) }))
    .sort((a, b) => a.game - b.game);
}

/** How many places a game has: a pair 2, one player 1, the whole team every player on the roster. */
export const placesFor = (kind: LineupKind, rosterSize: number) => (kind === "pair" ? 2 : kind === "single" ? 1 : rosterSize);

/** Positions saved for a team and game, or null. */
export const savedLineup = (lineups: DeskLineups | null | undefined, team: string, game: number) => lineups?.teams[team]?.games?.[String(game)] ?? null;

/** Names compared as the paste reads them: case and spacing don't matter. */
export const nameKey = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/* ---------- Paste (Team, Game, Players) ---------- */

export type PasteTeam = { id: string; name: string; players: string[] };
export type PasteRow = { line: number; team: string; game: number; players: number[] };
export type PasteErrorCode = "columns" | "team" | "game" | "noLineup" | "player" | "ambiguous" | "count" | "repeat";
export type PasteError = { line: number; text: string; code: PasteErrorCode; detail?: string };
export type PasteResult = { rows: PasteRow[]; errors: PasteError[] };

/** One line as cells: tab-separated, else CSV (quotes allowed), else "|". */
export function pasteCells(line: string): string[] {
  if (line.includes("\t")) return line.split("\t").map((c) => c.trim());
  if (!line.includes(",")) return line.split("|").map((c) => c.trim());
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && !cell.trim()) { quoted = true; cell = ""; }
    else if (ch === ",") { cells.push(cell.trim()); cell = ""; }
    else cell += ch;
  }
  cells.push(cell.trim());
  return cells;
}

/** The players' cell: "Juan & Pedro", "Juan + Pedro", "Juan / Pedro", "Juan; Pedro", "Juan | Pedro", "Juan, Pedro". */
const splitPlayers = (cell: string) => cell.split(/\s*[&+/;|,]\s*/).map((p) => p.trim()).filter(Boolean);

/** "1", "G1", "Game 1", "Laro 1" or the game's name ("DreamBreaker"). */
export function readGame(cell: string, rules: GameRule[]): number | null {
  const key = nameKey(cell);
  const number = /^(?:g|game|laro)?\s*(\d{1,2})$/.exec(key);
  if (number) return Number(number[1]);
  const named = rules.find((g) => g.name && nameKey(g.name) === key);
  return named ? named.game : null;
}

const HEADER = /^(team|teams|koponan)$/;

/**
 * The bulk paste: one row per team and game, players as on the roster (case and spacing don't matter;
 * a trailing "(Category)" is ignored). Every row is checked; rows with errors are listed, never saved.
 * Rule warnings (category, a player twice in a game) are not errors: see lineupWarnings.
 */
export function parseLineupPaste(text: string, teams: PasteTeam[], rules: GameRule[], needed: number | null | undefined): PasteResult {
  const games = new Map(lineupGames(rules, needed).map((g) => [g.game, g]));
  const byName = new Map<string, PasteTeam[]>();
  for (const team of teams) byName.set(nameKey(team.name), [...(byName.get(nameKey(team.name)) ?? []), team]);
  const rows: PasteRow[] = [];
  const errors: PasteError[] = [];
  const seen = new Map<string, number>();
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    if (!raw.trim()) return;
    const cells = pasteCells(raw);
    if (rows.length === 0 && errors.length === 0 && HEADER.test(nameKey(cells[0] ?? ""))) return;
    const fail = (code: PasteErrorCode, detail?: string) => errors.push({ line, text: raw.trim(), code, ...(detail !== undefined && { detail }) });
    if (cells.length < 3 || !cells[0] || !cells[1]) return fail("columns");
    const found = byName.get(nameKey(cells[0])) ?? [];
    if (found.length !== 1) return fail("team", cells[0]);
    const team = found[0];
    const game = readGame(cells[1], rules);
    if (game === null || game < 1 || game > gameCount(needed ?? 2)) return fail("game", cells[1]);
    const config = games.get(game);
    if (!config) return fail("noLineup", String(game));
    const names = (cells.length === 3 ? splitPlayers(cells[2]) : cells.slice(2).flatMap(splitPlayers));
    const positions: number[] = [];
    for (const name of names) {
      const match = findPlayer(team.players, name);
      if (match === "none") return fail("player", name);
      if (match === "many") return fail("ambiguous", name);
      positions.push(match);
    }
    const places = placesFor(config.kind, team.players.length);
    if (config.kind === "team" ? positions.length < 2 || positions.length > places : positions.length !== places) {
      return fail("count", String(places));
    }
    const key = `${team.id}:${game}`;
    if (seen.has(key)) return fail("repeat", String(seen.get(key)));
    seen.set(key, line);
    rows.push({ line, team: team.id, game, players: positions });
  });
  return { rows, errors };
}

/** A roster position (one-based) for a typed name, or why not. */
function findPlayer(roster: string[], typed: string): number | "none" | "many" {
  const exact = (key: string) => roster.flatMap((p, i) => (nameKey(p) === key ? [i + 1] : []));
  let hits = exact(nameKey(typed));
  if (hits.length === 0) {
    const bare = /^(.*\S)\s*\([^()]*\)$/.exec(typed.trim());
    if (bare) hits = exact(nameKey(bare[1]));
  }
  return hits.length === 1 ? hits[0] : hits.length ? "many" : "none";
}

/* ---------- Warnings (never block) ---------- */

export type LineupWarningKind = "missing" | "rule" | "twice" | "short";
export type LineupWarning = { team: string; game: number; kind: LineupWarningKind };

/** Does this pair meet the game's category rule? Players without a category never meet it. */
export function meetsRule(rule: LineupRule, categories: (string | null | undefined)[]): boolean {
  if (categories.length !== 2) return false;
  const [x, y] = categories.map((c) => (c ? nameKey(c) : null));
  if (rule.kind === "both") return x === nameKey(rule.category) && y === nameKey(rule.category);
  const [a, b] = rule.categories.map(nameKey);
  return (x === a && y === b) || (x === b && y === a);
}

/** Every warning for every team: a game with no line-up, a category rule not met, a player twice in one game, a short team order. */
export function lineupWarnings(lineups: DeskLineups | null | undefined, games: LineupGame[], teamIds: string[]): LineupWarning[] {
  const out: LineupWarning[] = [];
  for (const team of teamIds) out.push(...teamWarnings(lineups?.teams[team], team, games));
  return out;
}

export function teamWarnings(team: LineupTeam | undefined, id: string, games: LineupGame[]): LineupWarning[] {
  const out: LineupWarning[] = [];
  for (const g of games) {
    const saved = team?.games?.[String(g.game)];
    if (!saved || saved.p.length === 0) { out.push({ team: id, game: g.game, kind: "missing" }); continue; }
    if (new Set(saved.p).size !== saved.p.length) out.push({ team: id, game: g.game, kind: "twice" });
    if (g.kind === "team" && team && new Set(saved.p).size < team.players.length) out.push({ team: id, game: g.game, kind: "short" });
    if (g.rule && team?.categories !== undefined && !meetsRule(g.rule, saved.p.map((p) => team.categories?.[p - 1]))) {
      out.push({ team: id, game: g.game, kind: "rule" });
    }
  }
  return out;
}

/** Players in more than one pair or singles game (allowed: a small note, not a warning). The whole-team game doesn't count. */
export function playersInSeveralGames(team: LineupTeam | undefined, games: LineupGame[]): number[] {
  const count = new Map<number, number>();
  for (const g of games) {
    if (g.kind === "team") continue;
    for (const p of new Set(team?.games?.[String(g.game)]?.p ?? [])) count.set(p, (count.get(p) ?? 0) + 1);
  }
  return [...count].filter(([, n]) => n > 1).map(([p]) => p).sort((a, b) => a - b);
}

/* ---------- Showing a line-up ---------- */

/** The game a match is on now: 1 when called, else the game being played (as the public board counts). */
export const currentGame = (match: Pick<DeskMatch, "status" | "games">) => (match.status === "called" ? 1 : Math.max(1, match.games.length));

export type ShownSide = { names: string[]; positions: number[]; away: boolean[]; changed: boolean } | null;

/** One team's players for one game, with who isn't checked in (from the scorer's `present`, or the desk's present_players). */
export function sideFor(lineups: DeskLineups | null | undefined, team: string, game: number, present?: number[] | null): ShownSide {
  const entry = lineups?.teams[team];
  const saved = entry?.games?.[String(game)];
  if (!entry || !saved || saved.p.length === 0) return null;
  const here = present ?? entry.present;
  return {
    names: saved.p.map((p) => entry.players[p - 1] ?? `#${p}`),
    positions: saved.p,
    away: saved.p.map((p) => (here ? !here.includes(p) : false)),
    changed: saved.c,
  };
}

/**
 * Short names for a court card, distinctive part first: the first name, unless another player shown with it has
 * the same first name; then first name and last initial ("Ana C."); then the whole name.
 */
export function shortNames(names: string[]): string[] {
  const words = names.map((n) => n.trim().split(/\s+/).filter(Boolean));
  const first = words.map((w) => w[0] ?? "");
  const initial = words.map((w, i) => (w.length > 1 ? `${first[i]} ${w[w.length - 1][0]}.` : first[i]));
  // Another player shown here has the same short form (the same player listed twice doesn't count).
  const clash = (list: string[], i: number) => list.some((x, j) => j !== i && nameKey(x) === nameKey(list[i]) && nameKey(names[j]) !== nameKey(names[i]));
  return names.map((name, i) => (!clash(first, i) ? first[i] || name.trim() : !clash(initial, i) ? initial[i] : name.trim()));
}

/** "Juan & Pedro"; the whole team as "1 Juan · 2 Pedro · …". */
export function sideText(names: string[], kind: LineupKind | "auto" = "auto"): string {
  const team = kind === "team" || (kind === "auto" && names.length > 2);
  return team ? names.map((n, i) => `${i + 1} ${n}`).join(" · ") : names.join(" & ");
}
