'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { boardLineup } from './lineup';
import { MiniCourt } from '@/components/court/MiniCourt';
import { useT } from '@/lib/i18n/client';
import { cn } from '@/lib/cn';
import { poolLabel } from '@/lib/tournament/draw';
import { cardNames, keepSuffix } from './names';
import { active, advanceLine, nextHere, scoreTones } from './tv-model';
import { gameInfo, gamesWon, ranksByGames, type PublicBoard, type PublicMatch, type PublicSource } from './types';

/**
 * T7 step 14 (D46, PD-12): what the phone board and the TV show. Courts
 * (the drawn court with both teams, the score, then Coming up and Latest
 * results), Pools (chips A–H, a compact table, Qualifies) and Bracket
 * (rounds side by side, round names, the champion). Read-only data from the
 * T5 snapshot; nothing here changes how it is computed.
 */
const card = 'matte-card min-w-0 rounded-card bg-surface p-4 [overflow-wrap:anywhere]';
const chip = 'inline-flex shrink-0 items-center rounded-full px-2.5 py-[3px] text-footnote font-medium';
const cellChip = 'max-w-full shrink [overflow-wrap:anywhere]';

export function useNames(board: PublicBoard) {
  const t = useT(), p = t.publicBoard, a = t.advancement;
  const name = (ref: string | null) => board.teams.find(x => x.ref === ref)?.name ?? p.pending;
  /** On court cards and the TV pool tables only: the name without the event's shared prefix ("Barangay San Nicolas" → "San Nicolas"). */
  const short = cardNames(board.teams.map(x => x.name));
  const cardName = (ref: string | null) => short(name(ref));
  const stage = (label: string) => a.labels[label as keyof typeof a.labels] ?? label;
  const place = (m: PublicMatch) => m.pool ? `${t.tournament.pool(poolLabel(m.pool - 1))} · ${p.round} ${m.round}` : stage(m.stage);
  return { name, cardName, stage, place };
}

/**
 * A team on a court card: the short name on screen, the full name for screen readers
 * (the shared prefix is only hidden from sight). `className` styles the visible name.
 * On screen a 1–2 letter last word stays with the word before it (`keepSuffix`: "Bagumbayan A"
 * never wraps to "Bagumbayan" / "A"); a no-break space reads as a space, so screen readers hear
 * the same name, and when a prefix is hidden they get the plain full name.
 */
export function CardName({ full, short, className }: { full: string; short: string; className?: string }) {
  if (short === full) return <span className={className}>{keepSuffix(full)}</span>;
  return <><span aria-hidden className={className}>{keepSuffix(short)}</span><span className="sr-only">{full}</span></>;
}

/** Courts in number order with the busy ones first, then the free ones. */
export function courtList(board: PublicBoard): number[] {
  const count = Math.max(board.event.courts, ...board.matches.filter(active).map(m => m.court ?? 0));
  const busy = (n: number) => board.matches.some(m => m.court === n && active(m));
  return Array.from({ length: count }, (_, i) => i + 1).sort((x, y) => Number(busy(y)) - Number(busy(x)) || x - y);
}

/** A phone court card (the TV's is TvCourt in tv.tsx). */
export function CourtCard({ board, court, next, highlighted }: { board: PublicBoard; court: number; next?: PublicMatch; highlighted?: boolean }) {
  const p = useT().publicBoard;
  const { name, cardName: short, place } = useNames(board);
  const m = board.matches.find(x => x.court === court && active(x));
  const status = m ? m.status as 'called' | 'playing' : 'free';
  const current = m?.games.at(-1);
  const wins = m ? gamesWon(m) : [0, 0];
  // Line-ups (after the lock): the players of the game on court now, in place of the whole roster.
  const lineup = board.event.players_visible ? boardLineup(m) : null;
  const tones = current ? scoreTones(current.a, current.b) : null;
  const lineupGame = lineup ? p.lineupGame(lineup.game) : '';
  return (
    <article data-court={court} data-status={status} data-highlighted={highlighted || undefined} tabIndex={-1} data-testid={m ? `public-match-${m.ref}` : undefined} aria-label={p.courtN(court)}
      className={cn(card, 'flex flex-col gap-3')}>
      {/* The chip wraps below "Court 1" rather than breaking it ("Cou / rt 1") at 200 % text (Batch C). */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <h2 className="text-title3">{p.courtN(court)}</h2>
        <span className={cn(chip, status === 'playing' ? 'bg-accent text-on-accent' : status === 'called' ? 'bg-warn text-warn' : 'bg-chip text-muted')}>{p.chip[status]}</span>
      </div>
      {!m ? <div className="matte-well rounded-control p-3">
        {next ? <><p className="text-footnote text-secondary">{p.nextHere}</p><p className="font-semibold">{keepSuffix(name(next.a))} {p.versus} {keepSuffix(name(next.b))}</p></>
          : <p className="text-secondary">{p.freeAvailable}</p>}
      </div> : (
        <div className="flex flex-col gap-3">
          {/* The drawn court carries both team names (D46); the same names are given as text next to it. */}
          <div className="relative w-full">
            <MiniCourt format="singles" players={[]} tone="tv" />
            <div aria-hidden className="absolute inset-0 grid grid-cols-2 items-center px-[4%] text-center">
              {[m.a, m.b].map(ref => <span key={ref} className="mx-auto line-clamp-2 max-w-[88%] matte-court-backing rounded-full px-2 py-1 text-footnote font-semibold text-ink">{keepSuffix(short(ref))}</span>)}
            </div>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {/* The players of the game on court sit under each team (2 lines at most, as on the TV), so a pair never
                needs a third line at 200 % text on a 360 px phone. */}
            {lineup && <p data-lineup className="text-footnote font-semibold text-secondary [overflow-wrap:break-word]">{p.lineupHeading(lineupGame)}</p>}
            {[m.a, m.b].map((ref, i) => (
              <div key={ref} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0">
                  <CardName full={name(ref)} short={short(ref)} className="block text-headline font-semibold" />
                  {lineup ? <LineupSide places={i ? lineup.places.b : lineup.places.a} team={!!lineup.team} className="block text-footnote text-secondary" />
                    : null}
                </span>
                <strong className="text-display-score tabular-nums" style={tones ? { color: `var(--tv-score-${tones[i]})` } : undefined}>{current ? (i ? current.b : current.a) : '–'}</strong>
              </div>
            ))}
            <p data-testid={`public-score-${m.ref}`} className="text-footnote font-medium">{current ? p.gameLine(m.games.length, current.a, current.b) : status === 'called' ? p.goToCourt(court) : p.notStarted}</p>
            {current && (() => { const g = gameInfo(m, m.games.length); return (g.name || g.to !== null) && <p className="text-footnote text-muted">{p.gameTag(m.games.length, g.name, g.to)}</p>; })()}
            <p className="text-footnote text-muted">{place(m)} · {p.gamesWon}: {wins[0]} – {wins[1]}</p>
            {m.needs_review && <p className="text-danger">{p.review}</p>}
          </div>
        </div>
      )}
    </article>
  );
}

/**
 * One team's players for the game on court: at most 2 lines, never a cut word. When the places don't
 * fit (a long DreamBreaker order on a small TV card), it shows the first ones that do and "+N".
 * `whole` (a pair on a full TV card, D3): every name always, on as many lines as it takes; the TV card
 * makes room by stepping the team names down instead.
 */
export function LineupSide({ places, team, className, whole = false }: { places: string[]; team: boolean; className?: string; whole?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const key = places.join('|');
  // `round` counts the measures: a reset must measure again even when every place is already shown.
  const [fit, setFit] = useState<{ key: string; shown: number; round: number }>({ key, shown: places.length, round: 0 });
  const shown = whole || fit.key !== key ? places.length : fit.shown;
  const round = fit.round;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!whole && el && shown > 1 && el.scrollHeight > el.clientHeight + 1) setFit({ key, shown: shown - 1, round });
  }, [key, shown, round, whole]);
  // A new text size, card width or loaded font: start again from every place (only when one of those
  // changed, so trimming can't loop).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let live = true;
    const reset = () => { if (live) setFit((f) => ({ key, shown: places.length, round: f.round + 1 })); };
    void document.fonts?.ready.then(reset);
    if (typeof ResizeObserver === 'undefined') return () => { live = false; };
    const measure = () => `${el.parentElement?.clientWidth}|${getComputedStyle(el).fontSize}`;
    let last = measure();
    const observer = new ResizeObserver(() => {
      const now = measure();
      if (now !== last) { last = now; reset(); }
    });
    observer.observe(document.documentElement);
    if (el.parentElement) observer.observe(el.parentElement);
    return () => { live = false; observer.disconnect(); };
  }, [key, places.length]);
  // A no-break space before "·" and "&" keeps the separator at the end of a line, never starting the next one.
  const text = places.length ? places.slice(0, shown).join(team ? '\u00a0· ' : '\u00a0& ') + (shown < places.length ? `\u00a0· +${places.length - shown}` : '') : '—';
  return <span ref={ref} data-lineup-side data-lineup-shown={shown} className={cn('max-w-full [overflow-wrap:break-word]', !whole && 'line-clamp-2', className)}>{text}</span>;
}

/** A finished match: winner, games, any administrative outcome next to the played score. */
function ResultRow({ board, m }: { board: PublicBoard; m: PublicMatch }) {
  const t = useT(), p = t.publicBoard, a = t.advancement;
  const { name, place } = useNames(board);
  const last = m.games.at(-1);
  const wins = gamesWon(m);
  return (
    <li data-testid={`public-match-${m.ref}`} className="flex flex-col gap-0.5 px-4 py-3 [overflow-wrap:anywhere]">
      <p className="font-semibold">{name(m.a)} {p.versus} {name(m.b)}</p>
      <p className="text-footnote text-muted">{place(m)} · {p.gamesWon}: {wins[0]} – {wins[1]}</p>
      <p data-testid={`public-score-${m.ref}`} className="text-footnote">{last ? p.gameLine(m.games.length, last.a, last.b) : p.noResult}</p>
      {m.games.length > 1 && <p className="text-footnote text-muted">{p.actual}: {m.games.map((g, i) => `${p.game} ${i + 1}${gameInfo(m, i + 1).name ? ` (${gameInfo(m, i + 1).name})` : ''}: ${g.a}–${g.b}`).join(' · ')}</p>}
      {m.winner && <p className="text-footnote font-semibold">{p.winner}: {name(m.winner)}</p>}
      {m.outcome && <div className="mt-1 rounded-control bg-subtle p-2 text-footnote">
        <p>{a.administrative}: {a[m.outcome.kind as 'forfeit' | 'retirement' | 'withdrawal'] ?? m.outcome.kind}</p>
        <p>{p.actual}: {m.games.length ? m.games.map(g => `${g.a}–${g.b}`).join(' · ') : '–'}</p>
        <p>{a.awarded}: {m.outcome.reported_games?.map(g => `${g.a}–${g.b}`).join(' · ') || '–'}</p>
      </div>}
      {m.needs_review && <p className="text-footnote text-danger">{p.review}</p>}
    </li>
  );
}

/** Phone Courts: every court, then Coming up (called and suggested), then Latest results. */
export function CourtsView({ board, highlighted }: { board: PublicBoard; highlighted?: number | null }) {
  const t = useT(), p = t.publicBoard, a = t.advancement;
  const { name, place } = useNames(board);
  const [all, setAll] = useState(false);
  const results = [...board.matches].filter(m => m.status === 'finished').sort((x, y) => (y.finished_at ?? '').localeCompare(x.finished_at ?? ''));
  const loose = board.outcomes.filter(o => !o.match);
  const shown = all ? results : results.slice(0, 6);
  const courts = courtList(board);
  const next = nextHere(board, courts);
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-2">{courts.map(n => <CourtCard key={n} board={board} court={n} next={next.get(n)} highlighted={n === highlighted} />)}</div>
      <section aria-labelledby="up-next" className="flex flex-col gap-2">
        <h2 id="up-next" className="section-label mx-4">{p.upcoming}</h2>
        {board.up_next.length ? (
          <ol className="divide-y divide-hairline overflow-hidden rounded-group bg-surface">
            {board.up_next.flatMap(x => {
              const m = board.matches.find(m => m.ref === x.match);
              return m ? [<li key={m.ref} className="flex flex-col gap-0.5 px-4 py-3 [overflow-wrap:anywhere]">
                <p className="font-semibold">{name(m.a)} {p.versus} {name(m.b)}</p>
                <p className="text-footnote text-muted">{x.kind === 'called' ? `${p.chip.called}${m.court ? ` · ${p.courtN(m.court)}` : ''}` : p.upcoming} · {place(m)}</p>
              </li>] : [];
            })}
          </ol>
        ) : <p className="text-muted">{p.noUpNext}</p>}
        <p className="mx-1 text-footnote text-muted">{p.orderHint}</p>
      </section>
      <section aria-labelledby="latest-results" className="flex flex-col gap-2">
        <h2 id="latest-results" className="section-label mx-4">{p.latest}</h2>
        {results.length || loose.length ? (
          <ul className="divide-y divide-hairline overflow-hidden rounded-group bg-surface">
            {shown.map(m => <ResultRow key={m.ref} board={board} m={m} />)}
            {loose.map((o, i) => <li key={`outcome-${i}`} className="px-4 py-3 text-footnote"><p className="font-semibold">{name(o.team)}</p><p>{a.administrative}: {a[o.kind]} · {o.stage === 'pool' ? a.labels.pool : a.bracket}</p></li>)}
          </ul>
        ) : <p className="text-muted">{p.noResults}</p>}
        {results.length > 6 && <button type="button" className="touch-target mx-1 self-start text-footnote font-medium underline underline-offset-2" aria-expanded={all} onClick={() => setAll(!all)}>{all ? p.showFewer : p.seeAll(results.length)}</button>}
      </section>
    </div>
  );
}

/**
 * One pool's table: rank, team, W–L, ±, and Qualifies / Not eligible in words; G± too when the event ranks by games (T8).
 * On the TV the team names drop the event's shared prefix (T8 batch 4); the phone keeps full names. The TV's stat
 * columns are narrow (48 px holds "3–0" and "+33" at 1280×720), so the longest names keep a whole line; the panel
 * follows the board's theme (TV themes: white in light, dark green in dark).
 */
export function PoolTable({ board, number, tv = false, onCourt }: { board: PublicBoard; number: number; tv?: boolean; onCourt?: (n: number) => void }) {
  const t = useT(), p = t.publicBoard, a = t.advancement;
  const { name, cardName } = useNames(board);
  const pool = board.standings.find(x => x.number === number)!;
  const title = t.tournament.pool(poolLabel(number - 1));
  const byGames = ranksByGames(board);
  const advance = advanceLine(board)?.perPool;
  const signed = (n: number) => (n > 0 ? `+${n}` : n);
  return (
    <section aria-label={title} data-tv-panel={tv || undefined} className={cn(card, 'flex flex-col gap-2', tv && 'min-h-0 overflow-hidden px-4 py-2')}>
      <h2 className="text-title3">{title}</h2>
      {!pool.complete && !tv && <p className="text-footnote text-muted">{p.unsettled}</p>}
      <div className={tv ? "contents" : "min-w-0 overflow-x-auto"}>
      <table className={cn('w-full table-fixed border-collapse text-left', tv ? 'min-h-0 text-headline' : 'matte-phone-pool text-subhead')}>
        <caption className="sr-only">{title}</caption>
        <thead className={cn('text-muted', tv ? 'text-body' : 'text-footnote')}>
          <tr className={cn(tv ? '[&>th]:py-0' : '[&>th]:py-1')}><th scope="col" className={cn('font-medium', tv ? 'w-6' : 'w-6')}>#</th><th scope="col" className="font-medium">{p.team}</th><th scope="col" className={cn('text-right font-medium', tv ? 'w-10' : 'w-10')}>{p.wl}</th><th scope="col" className={cn('text-right font-medium', tv ? 'w-9' : 'w-8')}>{p.diff}</th>
            {byGames && <th scope="col" className={cn('text-right font-medium', tv ? 'w-9' : 'w-8')}><span aria-hidden="true">{p.gd}</span><span className="sr-only">{p.gdLabel}</span></th>}<th scope="col" className="matte-status-col text-right font-medium">{p.courtStatus}</th></tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {pool.rows.map(row => {
            const qualifies = board.qualifiers.some(q => q.team === row.team);
            // The TV marks a tie once the pool is complete, when the director has to decide; until then the footer says the standings are provisional.
            const tie = row.unresolved && (!tv || pool.complete);
            const playing = board.matches.find(m => m.status === 'playing' && m.court && (m.a === row.team || m.b === row.team));
            const lineup = board.event.players_visible ? boardLineup(playing) : null;
            return (
              <tr key={row.team} data-advance-cut={advance !== undefined && row.rank === advance + 1 ? true : undefined} data-testid={`public-standing-${row.team}`}>
                {/* No place before the team has a finished match (not "1" for everyone at 0–0). */}
                <td className={cn('tabular-nums', tv ? 'py-0.5' : 'py-2')}>{row.played > 0 ? row.rank ?? '–' : '–'}</td>
                <td className={cn(tv ? 'py-0.5' : 'py-2')}>
                  <span className={cn(tv && 'flex min-w-0 flex-wrap items-center gap-x-3')}>
                  {/* T8 batch 4: the TV hides the event's shared prefix here too, as on court cards ("Team 01"); screen readers get the full name. */}
                  {tv
                    ? <span data-pool-name><CardName full={name(row.team)} short={cardName(row.team)} className={cn('font-semibold [overflow-wrap:anywhere]', !qualifies && 'font-normal')} /></span>
                    : <CardName full={name(row.team)} short={name(row.team)} className="font-semibold [overflow-wrap:anywhere]" />}
                  {lineup && <span className="block w-full text-footnote text-secondary">{playing?.a === row.team ? lineup.a : lineup.b}</span>}
                  {/* In a narrow team cell (320 px phones) a long chip wraps inside the cell instead of widening the page. */}
                  {(qualifies || !row.eligible || tie) && <span className={cn('flex min-w-0 flex-wrap gap-1', !tv && 'mt-0.5')}>
                    {qualifies && <span className={cn(chip, cellChip, 'bg-chip text-ink')}>{p.qualifies}</span>}
                    {!row.eligible && <span className={cn(chip, cellChip, 'bg-chip text-muted')}>{p.notEligible}</span>}
                    {tie && <span className={cn(chip, cellChip, 'bg-warn text-warn')}>{tv ? p.tie : a.unresolved}</span>}
                  </span>}
                  </span>
                </td>
                <td className={cn('text-right tabular-nums', tv ? 'py-0.5' : 'py-2')}>{row.wins}–{row.losses}</td>
                <td className={cn('text-right tabular-nums', tv ? 'py-0.5 text-secondary' : 'py-2')}>{signed(row.difference)}</td>
                {byGames && <td className={cn('text-right tabular-nums', tv ? 'py-0.5 text-secondary' : 'py-2')}>{signed(row.game_difference ?? 0)}</td>}
                <td className="text-right text-footnote">
                  {playing?.court ? onCourt
                    ? <button type="button" className="matte-court-badge touch-target" onClick={() => onCourt(playing.court!)}>{p.courtN(playing.court)}</button>
                    : <span className="matte-court-badge">{p.courtN(playing.court)}</span>
                    : <span className="text-secondary">{p.courtWaiting}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </section>
  );
}

/** Phone Pools: All + A–H chips, then the tables; the qualification state above them. */
export function PoolsView({ board, onCourt }: { board: PublicBoard; onCourt?: (n: number) => void }) {
  const t = useT(), p = t.publicBoard;
  const [pool, setPool] = useState<number | null>(null);
  return (
    <div className="flex flex-col gap-4">
      <Qualification board={board} />
      {board.standings.length > 1 && (
        <div role="group" aria-label={p.pools} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {[null, ...board.standings.map(s => s.number)].map(n => (
            <button key={n ?? 'all'} type="button" aria-pressed={pool === n} onClick={() => setPool(n)}
              className={cn('touch-target min-h-9 shrink-0 rounded-full px-4 text-footnote font-medium whitespace-nowrap focus-visible:outline-3 focus-visible:outline-focus', pool === n ? 'bg-primary text-on-primary' : 'bg-surface text-ink')}>
              {n === null ? p.allPools : t.tournament.pool(poolLabel(n - 1))}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {board.standings.filter(s => pool === null || s.number === pool).map(s => <PoolTable key={s.number} board={board} number={s.number} onCourt={onCourt} />)}
      </div>
      {!board.standings.length && <p className="text-muted">{p.empty}</p>}
    </div>
  );
}

export function Qualification({ board, tv = false }: { board: PublicBoard; tv?: boolean }) {
  const p = useT().publicBoard;
  return (
    <div className={cn('flex flex-col gap-0.5 text-muted', tv ? 'text-title3' : 'text-footnote')}>
      {(!board.rules_confirmed || !board.standings.every(s => s.complete)) && <p>{p.provisional}</p>}
      <p>{p.qualification}: {p[board.qualification_state as 'ready'] ?? p.director_review}</p>
      {board.director_reviewed && <p>{p.resolved}</p>}
    </div>
  );
}

/** On a TV bracket page, a round column holds up to this many matches; a bigger round is shown as a grid (T7-QA-01). */
export const BRACKET_PER_COLUMN = 4;

/**
 * Bracket: rounds side by side (sideways scroll on a phone), round names, the
 * champion. On the TV, `nodes` is one page from `bracketPages` (T7-QA-01): a
 * single big round is laid out 4 × 2, smaller rounds side by side.
 */
export function BracketView({ board, tv = false, nodes: only }: { board: PublicBoard; tv?: boolean; nodes?: string[] }) {
  const t = useT(), p = t.publicBoard, a = t.advancement;
  const { name, stage } = useNames(board);
  const source = (s: PublicSource, round: number) => {
    if (s.bye) return a.bye;
    if (s.seed) return `${a.seed} ${s.seed}`;
    // T8 batch 3: "Drawn after the quarterfinals" until the desk draws this round.
    if (s.draw) return a.drawnAfter(a.roundsPlural[board.bracket.find(n => n.round === round - 1 && n.stage !== 'third_place')?.stage ?? ''] ?? '');
    const node = board.bracket.find(n => n.ref === s.from);
    return node ? `${s.outcome === 'loser' ? a.loserOf : a.winnerOf} ${stage(node.stage)} ${node.position}` : p.pending;
  };
  const shown = only ? board.bracket.filter(n => only.includes(n.ref)) : board.bracket;
  const rounds = [...new Set(shown.map(n => n.round))].sort((x, y) => x - y);
  if (!rounds.length) return <div className="flex flex-col gap-3"><Qualification board={board} tv={tv} /><p className={cn(card, 'text-muted')}>{a.noBracket}</p></div>;
  const inRound = (round: number) => shown.filter(n => n.round === round).sort((x, y) => x.position - y.position);
  const title = (round: number) => [...new Set(inRound(round).map(n => stage(n.stage)))].join(' · ');
  const node = (n: PublicBoard['bracket'][number]) => {
    const m = n.match ? board.matches.find(x => x.ref === n.match) : null;
    return (
      <article key={n.ref} data-bracket-node={n.ref} className={cn(card, 'flex flex-col gap-1 p-3', tv && 'gap-0.5 px-4 py-2 text-headline')}>
        {/* On the TV the round's title above the column already names the stage. */}
        {!tv && <p className="text-footnote text-muted">{stage(n.stage)} · {n.position}</p>}
        {(['a', 'b'] as const).map(side => {
          const team = n[side];
          const won = !!team && n.winner === team;
          return <p key={side} className={cn('flex items-center justify-between gap-2', won && 'font-semibold')}>
            <span>{team ? name(team) : source(side === 'a' ? n.source_a : n.source_b, n.round)}</span>
            {won && <span className={cn(chip, 'bg-chip text-ink')}>{p.winner}</span>}
          </p>;
        })}
        {n.bye && <p className="text-footnote text-muted">{p.bye}</p>}
        {m && m.games.length > 0 && <p className={cn('text-muted', tv ? 'text-body' : 'text-footnote')}>{m.games.map(g => `${g.a}–${g.b}`).join(' · ')}</p>}
        {m?.outcome && <p className="text-footnote">{a.administrative}: {a[m.outcome.kind as 'forfeit'] ?? m.outcome.kind}</p>}
        {n.director_reviewed && <p className="text-footnote">{p.resolved}</p>}
      </article>
    );
  };
  if (tv && rounds.length === 1 && shown.length > BRACKET_PER_COLUMN) {
    return (
      <div role="region" aria-label={p.bracket} className="flex h-full min-h-0 flex-col gap-3">
        <h3 className="text-title3 font-semibold text-secondary">{title(rounds[0])}</h3>
        <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-2 content-start gap-3">{inRound(rounds[0]).map(node)}</div>
      </div>
    );
  }
  return (
    <div className={cn('flex flex-col gap-3', tv && 'h-full min-h-0')}>
      {!tv && <Qualification board={board} />}
      <div role="region" aria-label={p.bracket} tabIndex={tv ? undefined : 0} className={cn('flex gap-3 focus-visible:outline-3 focus-visible:outline-focus', tv ? 'min-h-0 flex-1' : '-mx-4 overflow-x-auto px-4 pb-2')}>
        {rounds.map(round => (
          <div key={round} className={cn('flex shrink-0 flex-col', tv ? 'min-w-0 flex-1 gap-2' : 'w-56 gap-3')}>
            <h3 className={cn('font-semibold text-secondary', tv ? 'text-title3' : 'text-footnote')}>{title(round)}</h3>
            <div className={cn('flex flex-1 flex-col justify-around', tv ? 'min-h-0 gap-2' : 'gap-3')}>{inRound(round).map(node)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
