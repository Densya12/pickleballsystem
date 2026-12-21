import type { PublicBoard, PublicMatch } from './types';

/**
 * The TV board (design v15; v22 §6, UD-12): what the TV shows, as plain data
 * (tested in tv-model.test.ts). Every court on one screen up to eight, the stage
 * progress, the free courts' "Coming up" and the desk's new calls for the Now
 * calling banner.
 */
export const active = (m: PublicMatch) => m.status === 'called' || m.status === 'playing';
export const chunk = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

/** Matte (Dec 21): keep scores readable by showing at most eight courts per TV page. */
export const COURTS_PER_PAGE = 8;
/** How long a call's banner stays on screen; the view doesn't change (UD-12). */
export const CALL_SECONDS = 10;

/**
 * The court pages. One page: courts in number order, so a court never moves.
 * More (nine courts or more): the busy courts first (`list` comes from courtList),
 * spread evenly (17 → 6 + 6 + 5) and in number order within a page.
 */
export function courtPages(list: number[]): number[][] {
  if (!list.length) return [];
  const pages = Math.ceil(list.length / COURTS_PER_PAGE);
  return chunk(list, Math.ceil(list.length / pages)).map(page => [...page].sort((x, y) => x - y));
}

/**
 * The grid for a page of n courts (v22 §6): one or two courts fill the screen
 * side by side; 3–4 are 2 × 2, 5–6 3 × 2, 7–8 4 × 2, 9–12 4 × 3, 13–16 4 × 4.
 */
export function courtGrid(n: number): string {
  if (n <= 1) return 'grid-cols-1 grid-rows-1';
  if (n === 2) return 'grid-cols-2 grid-rows-1';
  if (n <= 4) return 'grid-cols-2 grid-rows-2';
  if (n <= 6) return 'grid-cols-3 grid-rows-2';
  if (n <= 8) return 'grid-cols-4 grid-rows-2';
  if (n <= 12) return 'grid-cols-4 grid-rows-3';
  return 'grid-cols-4 grid-rows-4';
}

/**
 * How much each court card shows: everything up to 8 courts; 9–12 smaller type;
 * 13–16 compact (names and score only, v22 §6).
 */
export type CourtDensity = 'full' | 'dense' | 'compact';
export const courtDensity = (n: number): CourtDensity => (n <= 8 ? 'full' : n <= 12 ? 'dense' : 'compact');

/**
 * "Coming up" for each free court: the desk's suggestions (up_next, not yet
 * called) in their order, one per free court, lowest court number first.
 */
export function nextHere(board: PublicBoard, courts: number[]): Map<number, PublicMatch> {
  const busy = new Set(board.matches.filter(active).map(m => m.court));
  const free = courts.filter(n => !busy.has(n)).sort((x, y) => x - y);
  const waiting = board.up_next.filter(x => x.kind !== 'called')
    .map(x => board.matches.find(m => m.ref === x.match))
    .filter((m): m is PublicMatch => !!m && m.status === 'scheduled');
  return new Map(free.slice(0, waiting.length).map((court, i) => [court, waiting[i]]));
}

/** The suggestions that aren't on a court yet, for the footer's Coming up strip. */
export function upNextStrip(board: PublicBoard): PublicMatch[] {
  return board.up_next.filter(x => x.kind !== 'called')
    .map(x => board.matches.find(m => m.ref === x.match))
    .filter((m): m is PublicMatch => !!m && m.status === 'scheduled');
}

/** TQ4: how many matches one set of the Courts view's "Later" ticker shows, and how long a set stays. */
export const LATER_PER_SET = 3;
export const LATER_SET_SECONDS = 8;

/**
 * TQ4 (TV polish 2): the Courts view's "Later" queue: the suggestions not yet on a court, minus every
 * match a free court card already shows as "Next here" (nextHere over all the event's courts), so no
 * match is on screen twice and every one left is still waiting for a court.
 */
export function laterQueue(board: PublicBoard, courts: number[]): PublicMatch[] {
  const here = new Set([...nextHere(board, courts).values()].map(m => m.ref));
  return upNextStrip(board).filter(m => !here.has(m.ref));
}

/** TQ4: the ticker's sets, LATER_PER_SET matches each (the last may hold fewer); none when the queue is empty. */
export const laterSets = (queue: PublicMatch[]): PublicMatch[][] => chunk(queue, LATER_PER_SET);

/** One part of the stage bar. `stages` are advancement label keys (the first names the part), or 'knockout'. */
export type Stage = { key: string; stages: string[]; done: number; total: number };
const ROUND_BY_SIZE: Record<number, string> = { 2: 'final', 4: 'semifinal', 8: 'quarterfinal' };

/**
 * How many teams each pool sends on: the draw setting when the snapshot has it
 * (`event.qualifiers_per_pool`), else the qualifiers list once the rules are
 * confirmed; null when neither is known yet.
 */
export function qualifiersPerPool(board: PublicBoard): number | null {
  const setting = board.event.qualifiers_per_pool;
  if (setting) return setting;
  const pools = board.standings.length;
  if (!pools || !board.qualifiers.length || board.qualifiers.length % pools) return null;
  return board.qualifiers.length / pools;
}

/**
 * Pool play x / y, then every knockout round: from the bracket once it exists,
 * else from the number of qualifiers (16 → Round of 16, Quarterfinal,
 * Semifinal, Final), else one "Knockout" part. A third-place match shares the
 * final's round and is never a part of its own.
 */
export function stageProgress(board: PublicBoard): Stage[] {
  const out: Stage[] = [];
  const pool = board.matches.filter(m => m.pool !== null);
  if (pool.length) out.push({ key: 'pool', stages: ['pool'], done: pool.filter(m => m.status === 'finished').length, total: pool.length });
  const perPool = qualifiersPerPool(board);
  const teams = perPool ? perPool * board.standings.length : 0;
  if (board.bracket.length) {
    for (const round of [...new Set(board.bracket.map(n => n.round))].sort((x, y) => x - y)) {
      const nodes = board.bracket.filter(n => n.round === round && !n.bye);
      const stages = [...new Set(board.bracket.filter(n => n.round === round).sort((x, y) => x.position - y.position).map(n => n.stage))]
        .sort((x, y) => Number(x === 'third_place') - Number(y === 'third_place'));
      out.push({ key: `round-${round}`, stages, done: nodes.filter(n => n.winner).length, total: nodes.length });
    }
  } else if (teams >= 2) {
    for (let size = 2 ** Math.ceil(Math.log2(teams)); size >= 2; size /= 2) {
      out.push({ key: `size-${size}`, stages: [ROUND_BY_SIZE[size] ?? `round_${size}`], done: 0, total: size / 2 });
    }
  } else out.push({ key: 'knockout', stages: ['knockout'], done: 0, total: 0 });
  return out;
}

/** "<first knockout round>: top N of each pool": N and the round's label key, when both are known. */
export function advanceLine(board: PublicBoard): { perPool: number; stage: string } | null {
  const perPool = qualifiersPerPool(board);
  const first = stageProgress(board).find(s => s.key !== 'pool');
  return perPool && first && first.key !== 'knockout' ? { perPool, stage: first.stages[0] } : null;
}

/** The stage being played now: the first one not finished (the last when all are). */
export function currentStage(stages: Stage[]): number {
  const i = stages.findIndex(s => s.done < s.total || (s.total === 0 && s.key === 'knockout'));
  return i < 0 ? stages.length - 1 : i;
}

/** A desk call to announce. */
export type Call = { ref: string; court: number };

/** Calls closer together than this (from the moment a banner appears) share it (Batch C, P2-1). */
export const GROUP_SECONDS = 5;

/** A call is still worth announcing only while its match waits on that court: started, finished or cancelled calls drop out. */
export const stillCalled = (board: PublicBoard | null, call: Call) =>
  !!board?.matches.some(m => m.ref === call.ref && m.status === 'called' && m.court === call.court);

/**
 * D2 (TV themes): the courts for the header's "Now calling" marker. Every court with a match still
 * 'called' on it, lowest first; none while the banner is on screen (it already shows the call).
 * A court drops out as soon as its match starts, finishes or is cancelled.
 */
export function callingCourts(board: PublicBoard | null, bannerShowing: boolean): number[] {
  if (!board || bannerShowing) return [];
  return [...new Set(board.matches.filter(m => m.status === 'called' && m.court !== null).map(m => m.court!))].sort((x, y) => x - y);
}

/** How each half's score is drawn on a TV court (D1): the leader, the other side, or both level. Colours per theme are in globals.css. */
export type ScoreTone = 'lead' | 'trail' | 'tie';
export const scoreTones = (a: number, b: number): [ScoreTone, ScoreTone] =>
  a === b ? ['tie', 'tie'] : a > b ? ['lead', 'trail'] : ['trail', 'lead'];

/** Adds calls to a list once each, lowest court first. */
export const mergeCalls = (list: Call[], more: Call[]) =>
  [...list, ...more.filter(c => !list.some(x => x.ref === c.ref && x.court === c.court))].sort((x, y) => x.court - y.court);

/** Court numbers as ranges, for "Courts 1–8" or "Courts 1–3, 5 and 7": [[1, 3], [5, 5], [7, 7]]. */
export function courtRanges(courts: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const n of [...new Set(courts)].sort((x, y) => x - y)) {
    const last = out.at(-1);
    if (last && n === last[1] + 1) last[1] = n; else out.push([n, n]);
  }
  return out;
}

/** "1–8", "1 and 2", "1, 3 and 5", "1–3, 5 and 7–9" (Taglish: "at"). */
export function courtsText(courts: number[], and: string) {
  // Two neighbours read better as "1 and 2" than "1–2"; three or more make a range.
  const parts = courtRanges(courts).flatMap(([a, b]) => (a === b ? [String(a)] : b === a + 1 ? [String(a), String(b)] : [`${a}–${b}`]));
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${and} ${parts.at(-1)}`;
}

/**
 * The matches the desk called since the last snapshot, lowest court first. A
 * match called before the TV opened isn't announced (it already shows
 * "Called"); a match called again after being sent back is.
 */
export function newCalls(prev: PublicBoard | null, next: PublicBoard | null): Call[] {
  if (!prev || !next) return [];
  const before = new Set(prev.matches.filter(m => m.status === 'called').map(m => m.ref));
  return next.matches.filter(m => m.status === 'called' && m.court !== null && !before.has(m.ref))
    .sort((x, y) => x.court! - y.court!).map(m => ({ ref: m.ref, court: m.court! }));
}
