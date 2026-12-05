export type PublicGame = { a: number; b: number };
export type PublicMatch = {
  ref: string; a: string; b: string; stage: string; pool: number | null; round: number;
  court: number | null; status: 'scheduled' | 'called' | 'playing' | 'finished';
  games: PublicGame[]; rules: { points: number; margin: number; games: number } | null;
  winner: string | null; finished_at: string | null; needs_review: boolean;
  outcome: { kind: string; reported_games: PublicGame[] | null } | null;
};
export type PublicSource = { seed?: number; bye?: boolean; from?: string; outcome?: string };
export type PublicBoard = {
  code: string; version: number; generated_at: string;
  /** qualifiers_per_pool: the draw's setting, once the snapshot carries it (TV stage bar and "Top N of each pool"). */
  event: { name: string; date: string | null; courts: number; players_visible: boolean; qualifiers_per_pool?: number | null };
  teams: { ref: string; name: string; players?: string[] }[];
  matches: PublicMatch[];
  standings: { number: number; complete: boolean; rows: {
    team: string; rank: number | null; played: number; wins: number; losses: number;
    scored: number; conceded: number; difference: number; eligible: boolean; unresolved: boolean;
  }[] }[];
  qualifiers: { team: string; pool: number; position: number; seed: number }[];
  bracket: { ref: string; round: number; position: number; stage: string; a: string | null; b: string | null;
    winner: string | null; match: string | null; bye: boolean; settled: boolean;
    source_a: PublicSource; source_b: PublicSource; director_reviewed: boolean }[];
  outcomes: { team: string; match: string | null; kind: "withdrawal" | "retirement" | "forfeit"; stage: string }[];
  champion: string | null; rules_confirmed: boolean; qualification_pending: boolean;
  qualification_state: string; director_reviewed: boolean;
  up_next: { match: string; kind: 'called' | 'suggested' }[];
};
export type BoardResponse = { kind: 'snapshot'; code: string; version: number; board: PublicBoard }
  | { kind: 'unchanged'; code: string; version: number };
export const validBoardCode = (code: string) => /^[a-f0-9]{32}$/.test(code);
export function gamesWon(match: PublicMatch): [number, number] {
  const wins: [number, number] = [0, 0];
  if (!match.rules) return wins;
  for (const game of match.games) {
    if (Math.max(game.a, game.b) >= match.rules.points && Math.abs(game.a - game.b) >= match.rules.margin)
      wins[game.a > game.b ? 0 : 1]++;
  }
  return wins;
}
