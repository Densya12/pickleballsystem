import { shortNames } from '../lineups';
import { sharedPrefixWords, withoutPrefix } from './names';
import type { PublicMatch } from './types';

/**
 * Line-ups on the public board and TV (after the lock, with player names public): the players of the
 * game on court now, as short names (the distinctive part first, "Ana C." when two share a first name).
 * The snapshot carries names only, never attendance. A place number stays on the line with its name (no-break space).
 */
export type ShownLineup = { game: number; team: boolean; a: string | null; b: string | null; places: { a: string[]; b: string[] } };

export function boardLineup(m: PublicMatch | undefined): ShownLineup | null {
  const l = m?.lineup;
  if (!l || (!l.a?.length && !l.b?.length)) return null;
  const a = l.a ?? [], b = l.b ?? [];
  // One name never splits over two lines ("Ana R."), nor a place from its number.
  // Words every player shown here shares ("Demo Player 01-1") are dropped first, as court cards do for team names.
  const all = [...a, ...b];
  const k = sharedPrefixWords(all);
  const short = shortNames(all.map((n) => withoutPrefix(n, k))).map((n) => n.replace(/ /g, '\u00a0'));
  const team = a.length > 2 || b.length > 2;
  const places = (names: string[]) => (team ? names.map((n, i) => `${i + 1}\u00a0${n}`) : names);
  const side = (names: string[]) => (names.length ? places(names).join(team ? ' · ' : ' & ') : null);
  const sa = short.slice(0, a.length), sb = short.slice(a.length);
  return { game: l.game, team, a: side(sa), b: side(sb), places: { a: places(sa), b: places(sb) } };
}
