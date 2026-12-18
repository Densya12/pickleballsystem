import { DEFAULT_LOCALE, isLocale, type Locale } from '@/lib/i18n/locale';
import type { Theme } from '@/lib/theme/theme';
export type PublicGame = { a: number; b: number };
export type PublicMatch = {
  ref: string; a: string; b: string; stage: string; pool: number | null; round: number;
  court: number | null; status: 'scheduled' | 'called' | 'playing' | 'finished';
  games: PublicGame[];
  /** per_game (T8): each named game or game with its own target; only game, name and points are public. */
  rules: { points: number; margin: number; games: number; per_game?: PublicGameRule[] } | null;
  winner: string | null; finished_at: string | null; needs_review: boolean;
  outcome: { kind: string; reported_games: PublicGame[] | null } | null;
  /** Line-ups: only for a match called or on court, after the lock, with player names public. Names only. */
  lineup?: { game: number; a: string[] | null; b: string[] | null };
};
export type PublicGameRule = { game: number; name?: string; points?: number };
/** draw (T8 batch 3): this side waits for the draw after the round before; no node or team is shown. */
export type PublicSource = { seed?: number; bye?: boolean; from?: string; outcome?: string; draw?: boolean };
export type PublicBoard = {
  code: string; version: number; generated_at: string;
  /** qualifiers_per_pool: the draw's setting, once the snapshot carries it (TV stage bar and "Top N of each pool"). */
  event: { name: string; date: string | null; courts: number; players_visible: boolean; qualifiers_per_pool?: number | null;
    /** v22 (D48, UD-9): the board's own language and theme (absent in snapshots made before it). */
    display?: BoardDisplay };
  teams: { ref: string; name: string; players?: string[] }[];
  matches: PublicMatch[];
  standings: { number: number; complete: boolean; rows: {
    team: string; rank: number | null; played: number; wins: number; losses: number;
    scored: number; conceded: number; difference: number; eligible: boolean; unresolved: boolean;
    /** T8 batch 2: games won and lost in counted pool matches (absent in snapshots made before it). */
    games_won?: number; games_lost?: number; game_difference?: number;
  }[] }[];
  qualifiers: { team: string; pool: number; position: number; seed: number }[];
  bracket: { ref: string; round: number; position: number; stage: string; a: string | null; b: string | null;
    winner: string | null; match: string | null; bye: boolean; settled: boolean;
    source_a: PublicSource; source_b: PublicSource; director_reviewed: boolean }[];
  outcomes: { team: string; match: string | null; kind: "withdrawal" | "retirement" | "forfeit"; stage: string }[];
  /** T8 batch 2: the event's tiebreak order; the boards show G± only when it has game_difference (RD-7). */
  tiebreakers?: string[];
  champion: string | null; rules_confirmed: boolean; qualification_pending: boolean;
  qualification_state: string; director_reviewed: boolean;
  up_next: { match: string; kind: 'called' | 'suggested' }[];
};
export type BoardDisplay = { locale: Locale; theme: Theme };
/** The board's display when the snapshot has a valid one. */
export function boardDisplay(board: Pick<PublicBoard, 'event'> | null | undefined): BoardDisplay | null {
  const d = board?.event.display;
  return d && isLocale(d.locale) && (d.theme === 'light' || d.theme === 'dark') ? { locale: d.locale, theme: d.theme } : null;
}
/**
 * UD-9: the TV always shows the board's language and theme. On a phone they are the starting values:
 * the viewer's own language (the cookie, once chosen) wins, and their stored theme choice wins (theme.ts).
 */
export function displayLocale(display: BoardDisplay | null, viewer: Locale | null, tv: boolean): Locale {
  return (tv ? display?.locale ?? viewer : viewer ?? display?.locale) ?? DEFAULT_LOCALE;
}
export type BoardResponse = { kind: 'snapshot'; code: string; version: number; board: PublicBoard }
  | { kind: 'unchanged'; code: string; version: number };
export const validBoardCode = (code: string) => /^[a-f0-9]{32}$/.test(code);
/** Games won by each side: finished games only (T8: per-game targets). */
export function gamesWon(match: PublicMatch): [number, number] {
  const wins: [number, number] = [0, 0];
  if (!match.rules) return wins;
  // While a match is played, the game on court isn't counted yet (as on the desk): a "Game over?" game may
  // pass its target before the scorer confirms it, and the snapshot doesn't say whether it was confirmed (T8).
  const counted = match.status === 'playing' || match.status === 'called' ? match.games.slice(0, -1) : match.games;
  counted.forEach((game, i) => {
    if (Math.max(game.a, game.b) >= gameTarget(match, i + 1) && Math.abs(game.a - game.b) >= match.rules!.margin)
      wins[game.a > game.b ? 0 : 1]++;
  });
  return wins;
}
/** T8 batch 2 (RD-7): the event ranks by games, so the pool tables show G±. */
export const ranksByGames = (board: Pick<PublicBoard, 'tiebreakers'>) => !!board.tiebreakers?.includes('game_difference');
/** T8: the points to win game n (1-based): the game's own target, else the match's. */
export const gameTarget = (match: PublicMatch, n: number) =>
  match.rules?.per_game?.find((g) => g.game === n)?.points ?? match.rules?.points ?? 0;
/** T8: what a board says about game n: its name, and its target when it differs from the match's. */
export function gameInfo(match: PublicMatch, n: number): { name: string | null; to: number | null } {
  const own = match.rules?.per_game?.find((g) => g.game === n);
  return { name: own?.name ?? null, to: own?.points !== undefined && own.points !== match.rules?.points ? own.points : null };
}
