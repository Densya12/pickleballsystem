'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { boardLineup } from './lineup';
import { MiniCourt } from '@/components/court/MiniCourt';
import { useT } from '@/lib/i18n/client';
import { cn } from '@/lib/cn';
import { CardName, courtList, LineupSide, useNames } from './views';
import { keepSuffix, splitSuffix } from './names';
import { active, advanceLine, courtsText, currentStage, nextHere, scoreTones, stageProgress, type Call, type CourtDensity, type Stage } from './tv-model';
import { gameInfo, gamesWon, type PublicBoard, type PublicMatch } from './types';

/**
 * T7 TV board (design "v15 · TV board", v22 §6): the parts only the TV shows. The
 * drawn court is the scoreboard (team names and the current game's score on
 * each half); one status pill per court; a free court is the same court drawn faded, with
 * "Next here" and the match suggested next (TP5; text only above 12 courts). Sizes are the token scale on a 1280×720 layout; the
 * TV scales the whole board to the screen (TV_BASE in Board.tsx), so on
 * 1920×1080 everything is 1.5× (scores 96 px, team names 30 px).
 * D1 (TV themes): the board's theme picks the look, "Line court" (light: a white court, ink
 * text, the leading score ink and the other grey) or "Night court" (dark: the green court, white
 * text, the leading score lime). The colours are the `.tv-board` variables in globals.css.
 */
const PILL: Record<'called' | 'playing' | 'free', string> = {
  playing: 'bg-accent text-on-accent',
  called: 'bg-warn text-warn',
  free: 'bg-chip text-secondary',
};

/** A stage's name: "Pool play", "Round of 16", "Final" (a third-place match shares the final's round), "Knockout". */
export function useStageLabel() {
  const t = useT(), p = t.publicBoard, labels = t.advancement.labels;
  return (s: Stage | string) => {
    const k = typeof s === 'string' ? s : s.stages[0];
    return k === 'pool' ? p.poolPlay : k === 'knockout' ? p.knockout : labels[k as keyof typeof labels] ?? k;
  };
}

/** The header's "Pool play · 18 of 48 matches". */
export function StageLine({ board }: { board: PublicBoard }) {
  const p = useT().publicBoard;
  const label = useStageLabel();
  const stages = stageProgress(board);
  const now = stages[currentStage(stages)];
  if (!now || !now.total) return now ? <span>{label(now)}</span> : null;
  return <span>{p.stageLine(label(now), now.done, now.total)}</span>;
}

/** The Pools pages' footer for spectators, the stage it leads to first: "Round of 16: top 2 of each pool". */
export function AdvanceLine({ board }: { board: PublicBoard }) {
  const p = useT().publicBoard;
  const label = useStageLabel();
  const line = advanceLine(board);
  return line ? <>{p.advance(line.perPool, label(line.stage))}</> : null;
}

/** Card sizes per density (v22 §6): every court fits at 1280×720 and, scaled 1.5×, at 1920×1080. */
const CARD: Record<CourtDensity, { card: string; title: string; pill: string; name: [string, string, string]; versus: string; score: string; meta: string; free: string; freeMatch: string }> = {
  full: { card: 'gap-2 p-4', title: 'text-title1', pill: 'px-3 py-0.5 text-headline', name: ['text-title3', 'text-headline', 'text-subhead'], versus: 'px-2.5 py-0.5 text-headline', score: 'text-display-court', meta: 'text-headline', free: 'gap-1 px-5', freeMatch: 'line-clamp-2 text-title3' },
  dense: { card: 'gap-1.5 p-3', title: 'text-title3', pill: 'px-2.5 py-0.5 text-subhead', name: ['text-headline', 'text-subhead', 'text-footnote'], versus: 'px-2 py-0.5 text-subhead', score: 'text-title1', meta: 'text-subhead', free: 'gap-0.5 px-3', freeMatch: 'line-clamp-2 text-headline' },
  compact: { card: 'gap-1 p-2.5', title: 'text-headline', pill: 'px-2 text-footnote', name: ['text-subhead', 'text-footnote', 'text-footnote'], versus: 'px-1.5 text-footnote', score: 'text-title2', meta: '', free: 'px-3', freeMatch: 'line-clamp-1 text-subhead' },
};

/** The line-up under each name: [a pair, the whole team's order]. */
const LINEUP: Record<CourtDensity, [string, string]> = {
  full: ['text-headline', 'text-subhead'],
  dense: ['text-subhead', 'text-footnote'],
  compact: ['text-footnote', 'text-footnote'],
};

/**
 * Team names on a TV court card: up to 2 lines each, broken only between words (and never before a
 * 1–2 letter last word, `keepSuffix`: "Bagumbayan A" stays together). If either name needs more
 * lines, has a word too wide for its half, or a half's name, players and score don't fit the court's
 * height (D3: the players of a pair are never cut), both names drop one type step (`sizes[1]`, so
 * the two halves match), then a second (`sizes[2]`); only at that last step may a word break, and
 * a name end in "…". TQ5: a name with a 1–2 letter last word still breaks only between words at that
 * step; if it doesn't fit even so (`suffixed`), a last step (3, same size) cuts its base on one line
 * and keeps the suffix: "Pinagbuha… A", never "Pinagbuhatan" / "A".
 * Measured again when the names, the density, the players, the score's presence or the court's
 * size change (the TV's zoom is applied after the first layout).
 */
type NameStep = 0 | 1 | 2 | 3;
function useNameStep(key: string, suffixed: boolean) {
  const refs = useRef<(HTMLSpanElement | null)[]>([]);
  const blocks = useRef<(HTMLDivElement | null)[]>([]);
  const [size, setSize] = useState('');
  const [stepped, setStepped] = useState<{ for: string; level: Exclude<NameStep, 0> } | null>(null);
  const full = `${key}|${size}`;
  const level: NameStep = stepped?.for === full ? stepped.level : 0;
  const last = suffixed ? 3 : 2;
  useLayoutEffect(() => {
    if (level >= last) return;
    const names = refs.current.some(el => el && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1));
    const halves = blocks.current.some(el => el?.parentElement && el.offsetHeight > el.parentElement.clientHeight + 1);
    if (names || halves) setStepped({ for: full, level: (level + 1) as Exclude<NameStep, 0> });
  }, [full, level, last]);
  // The court's size (a half's box): when it changes, measure again from the bigger step.
  useEffect(() => {
    const half = blocks.current[0]?.parentElement;
    if (!half || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setSize(`${half.clientWidth}x${half.clientHeight}`));
    observer.observe(half);
    return () => observer.disconnect();
  }, [key]);
  return {
    level,
    ref: (i: number) => (el: HTMLSpanElement | null) => { refs.current[i] = el; },
    block: (i: number) => (el: HTMLDivElement | null) => { blocks.current[i] = el; },
  };
}

/**
 * One court on the TV. `density` (courtDensity): with 13–16 courts the card shows
 * the names and the score only (v22 §6). Before the line-ups are locked the card shows team names
 * only (TP1); after the lock, the current game's players (full and dense cards).
 */
export function TvCourt({ board, court, next, density = 'full' }: { board: PublicBoard; court: number; next?: PublicMatch; density?: CourtDensity }) {
  const p = useT().publicBoard;
  const { name, cardName, place } = useNames(board);
  const m = board.matches.find(x => x.court === court && active(x));
  const status = m ? m.status as 'called' | 'playing' : 'free';
  const current = m?.games.at(-1);
  const wins = m ? gamesWon(m) : [0, 0];
  const tones = current ? scoreTones(current.a, current.b) : null;
  const info = m && current ? gameInfo(m, m.games.length) : null;
  const c = CARD[density];
  // Line-ups (after the lock): each half shows who plays this game, on full and dense cards (compact: names and score only).
  const lineup = density === 'compact' ? null : boardLineup(m);
  // D3: on full cards a pair's two names are never cut; the team names step down first. A DreamBreaker order keeps "+N".
  const wholePair = density === 'full' && !!lineup && !lineup.team;
  const suffixed = !!m && (!!splitSuffix(cardName(m.a)) || !!splitSuffix(cardName(m.b)));
  const step = useNameStep(m ? `${density}|${m.a}|${m.b}|${cardName(m.a)}|${cardName(m.b)}|${lineup ? `${lineup.a}|${lineup.b}` : ''}|${current ? 1 : 0}` : '', suffixed);
  const size = c.name[Math.min(step.level, 2)];
  return (
    <article data-court={court} data-status={status} data-testid={m ? `public-match-${m.ref}` : undefined} aria-label={p.courtN(court)}
      className={cn('flex min-h-0 min-w-0 flex-col overflow-hidden rounded-card bg-surface [overflow-wrap:anywhere]', c.card)}>
      <div className="flex shrink-0 items-center justify-between gap-2">
        <h2 className={cn('min-w-0 truncate', c.title)}>{p.courtN(court)}</h2>
        <span className={cn('inline-flex shrink-0 items-center rounded-full font-semibold whitespace-nowrap', c.pill, PILL[status])}>{p.chip[status]}</span>
      </div>
      {m ? (
        // The drawn court is the scoreboard: each team on its own half, the score under its name.
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-control">
          <MiniCourt format="singles" players={[]} fill tone="tv" className="absolute inset-0" />
          <div className="absolute inset-0 grid grid-cols-2">
            {[m.a, m.b].map((ref, i) => (
              // Called (no score yet): the names sit clear of the one "vs" on the net.
              <div key={ref} className={cn('flex min-h-0 min-w-0 flex-col items-center justify-center px-2 text-center leading-tight', !current && (i ? 'pl-6' : 'pr-6'))}>
                {/* The name, players and score sit on the court's own fill, so no court line ever crosses them (D1). */}
                <div ref={step.block(i)} data-court-text className="flex max-w-full min-w-0 flex-col items-center rounded-icon px-0.5"
                  style={{ backgroundColor: 'var(--tv-court-fill)', color: 'var(--tv-court-text)' }}>
                  {/* TQ5: a 1–2 letter last word is never split from its name, not even at the smallest step. */}
                  {step.level === 3 && splitSuffix(cardName(ref)) ? (
                    <span ref={step.ref(i)} data-name-step={step.level} className={cn('flex max-w-full min-w-0 font-bold', size)}>
                      <ClippedName full={name(ref)} short={cardName(ref)} />
                    </span>
                  ) : (
                    <span ref={step.ref(i)} data-name-step={step.level} className={cn('line-clamp-2 max-w-full font-bold', step.level >= 2 && !splitSuffix(cardName(ref)) ? '[overflow-wrap:anywhere]' : '[overflow-wrap:normal]', size)}>
                      <CardName full={name(ref)} short={cardName(ref)} />
                    </span>
                  )}
                  {/* TP1: before the line-ups are locked, team names only (the whole roster is for the phone board). */}
                  {lineup && <LineupSide places={i ? lineup.places.b : lineup.places.a} team={lineup.team} whole={wholePair} className={LINEUP[density][lineup.team ? 1 : 0]} />}
                  {tones && <span data-score-tone={tones[i]} className={cn('font-bold tabular-nums', c.score)} style={{ color: `var(--tv-score-${tones[i]})` }}>{i ? current!.b : current!.a}</span>}
                </div>
              </div>
            ))}
          </div>
          {/* No score yet (called, or before the first point is saved): one "vs" between the two names, never a dash. */}
          {!current && <span className={cn('absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-hero font-semibold text-on-hero', c.versus)}>{p.versus}</span>}
        </div>
      ) : density === 'compact' ? (
        // More than 12 courts: text only, no drawing.
        <div className={cn('flex min-h-0 flex-1 flex-col justify-center overflow-hidden rounded-control border-2 border-dashed border-quiet', c.free)}>
          {next ? (
            <span className={cn('font-semibold', c.freeMatch)}>
              <CardName full={p.nextShort(`${keepSuffix(name(next.a))} ${p.versus} ${name(next.b)}`)} short={p.nextShort(`${keepSuffix(cardName(next.a))} ${p.versus} ${cardName(next.b)}`)} />
            </span>
          ) : <span className="text-subhead text-muted">{p.available}</span>}
        </div>
      ) : (
        // TP5: a free court is the same drawn court, faded, with what plays here next on a backing in the card's colour.
        <div data-free-court className="relative min-h-0 flex-1 overflow-hidden rounded-control">
          <MiniCourt format="singles" players={[]} fill tone="tv" className="absolute inset-0 opacity-35" />
          <div className="absolute inset-0 flex items-center justify-center p-3">
            <div data-court-text className={cn('flex max-w-full min-w-0 flex-col items-center rounded-icon bg-surface py-1 text-center leading-tight', c.free)}>
              {next ? <>
                <span className={cn('text-secondary', density === 'full' ? 'text-headline' : 'text-subhead')}>{p.nextHere}</span>
                <span className={cn('max-w-full font-semibold', c.freeMatch)}>
                  <CardName full={`${keepSuffix(name(next.a))} ${p.versus} ${name(next.b)}`} short={`${keepSuffix(cardName(next.a))} ${p.versus} ${cardName(next.b)}`} />
                </span>
              </> : <span className={cn('text-secondary', density === 'full' ? 'text-title3' : 'text-headline')}>{p.freeAvailable}</span>}
            </div>
          </div>
        </div>
      )}
      {/* One meta line: "Games 1–0 · Game 2" once play has a score ("Games 2–2 · Game 5 · DreamBreaker · to 21" for a named game, T8), else where the match is from.
          The games count comes first, so only the tail (a game name, "to 21") is ever cut. One line, cut mid-word at the card's
          edge ("· DreamBre…", truncate), so a long word never leaves the line half empty; the full line stays in the DOM for screen readers. Not on compact cards. */}
      {density !== 'compact' && (
        <p data-testid={m ? `public-score-${m.ref}` : undefined} className={cn('min-h-[1lh] shrink-0 truncate text-secondary', c.meta)}>
          {m && (current ? (info?.name || info?.to != null ? p.tvGameTag(p.gameTag(m.games.length, info.name, info.to), wins[0], wins[1]) : p.tvGame(m.games.length, wins[0], wins[1]))
            : status === 'called' ? p.goToCourt(court)
            : lineup ? `${p.lineupGame(lineup.game)} · ${place(m)}` : place(m))}
          {m?.needs_review && <span className="text-danger"> · {p.review}</span>}
        </p>
      )}
    </article>
  );
}

/**
 * TQ5: a name that doesn't fit even at the smallest step, on one line: the base cut with "…", the 1–2 letter suffix whole
 * after it ("Pinagbuha… A"). Screen readers get the plain full name.
 */
function ClippedName({ full, short }: { full: string; short: string }) {
  const [base, suffix] = splitSuffix(short)!;
  return <>
    <span aria-hidden data-clipped-name className="flex max-w-full min-w-0 whitespace-nowrap">
      <span className="min-w-0 truncate">{base}</span><span className="shrink-0">{`\u00a0${suffix}`}</span>
    </span>
    <span className="sr-only">{full}</span>
  </>;
}

/**
 * The desk's call, over whatever view is shown for CALL_SECONDS (UD-12: the view
 * doesn't change, and nothing under it moves): the loudest thing on screen. Amber in both themes with dark text (5.17:1); the banner is drawn
 * 1.25× on top of the TV's own scale (on 1080p: team names 56 px, "Go to
 * Court N" 28 px, the court number 120 px). The caller puts it inside a
 * polite live region; with reduced motion it appears without sliding in.
 */
/**
 * Now calling (Batch C, P2-1): over the header, never over the courts, pools or bracket. One call:
 * the teams, "Go to Court N" and the court number. Several called together: "Courts 1–8" and "Teams,
 * go to your courts" (the court cards show who); screen readers hear every court and match.
 */
export function NowCalling({ board, calls }: { board: PublicBoard; calls: Call[] }) {
  const p = useT().publicBoard;
  const { name, place } = useNames(board);
  const shown = calls.flatMap(c => { const m = board.matches.find(x => x.ref === c.ref); return m ? [{ c, m }] : []; });
  if (!shown.length) return null;
  const one = shown.length === 1 ? shown[0] : null;
  return (
    <section aria-label={p.nowCalling} data-call={shown.map(x => x.c.ref).join(' ')} data-courts={shown.map(x => x.c.court).join(' ')}
      className="flex h-full items-center gap-5 rounded-card bg-warn-dot px-5 py-1 text-on-accent shadow-float motion-safe:transition motion-safe:duration-300 motion-safe:starting:-translate-y-4 motion-safe:starting:opacity-0 motion-reduce:transition-none">
      <p className="w-24 shrink-0 text-body leading-tight font-bold tracking-wide uppercase">{p.nowCalling}</p>
      <span aria-hidden className="w-1 self-stretch rounded-full bg-current opacity-30" />
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        {one ? <>
          <p className="line-clamp-2 text-title1 leading-tight font-bold">{name(one.m.a)} {p.versus} {name(one.m.b)}</p>
          <p className="text-body font-bold">{p.goTo(one.c.court)} · {place(one.m)}</p>
        </> : <>
          <p className="text-large-title leading-tight font-bold">{p.callCourts(courtsText(shown.map(x => x.c.court), p.listAnd))}</p>
          <p className="text-body font-bold">{p.goToCourts}</p>
          <ul className="sr-only">{shown.map(({ c, m }) => <li key={c.ref}>{p.callLine(c.court, name(m.a), name(m.b))}</li>)}</ul>
        </>}
      </div>
      {one && (
        <p aria-hidden className="flex shrink-0 flex-col items-center font-bold leading-none">
          <span className="text-footnote uppercase">{p.court}</span>
          <span className="text-display-court leading-none">{one.c.court}</span>
        </p>
      )}
    </section>
  );
}

/**
 * D2 (TV themes): after the 10 s banner, "Now calling: Court 4" (or "Courts 4 and 7") stays in the
 * header, top right, while those matches are still called; it goes when they start. Amber with dark
 * text (5.17:1) as the banner. The court is Large Title: 51 px on 1080p. It is not a live region (the
 * banner already announced the call) and it never moves: no slide or fade. Board.tsx draws it out of the
 * flow, over the header's right side, so the header never changes size and nothing below it moves.
 */
export function CallingMarker({ courts }: { courts: number[] }) {
  const p = useT().publicBoard;
  return (
    <p data-calling-marker data-courts={courts.join(' ')}
      className="flex shrink-0 items-baseline gap-2 rounded-full bg-warn-dot px-5 py-1.5 whitespace-nowrap text-on-accent font-bold">
      <span className="text-headline">{p.callingMarker}</span>{' '}
      <span data-calling-courts className="text-large-title leading-none">{courts.length === 1 ? p.courtN(courts[0]) : p.callCourts(courtsText(courts, p.listAnd))}</span>
    </p>
  );
}

/** Pool play x / y → Round of 16 → Quarterfinal → Semifinal → Final: one bar each; done ones full, the current one filled so far, later ones muted. */
export function StageBar({ board }: { board: PublicBoard }) {
  const p = useT().publicBoard;
  const label = useStageLabel();
  const stages = stageProgress(board);
  const now = currentStage(stages);
  return (
    <section aria-label={p.stages} data-tv-panel className="shrink-0 rounded-card bg-surface px-5 py-3">
      <ol className="grid gap-3" style={{ gridTemplateColumns: stages.map((_, i) => (i === 0 ? '2.2fr' : '1fr')).join(' ') }}>
        {stages.map((s, i) => {
          const share = s.total ? s.done / s.total : 0;
          return (
            <li key={s.key} aria-current={i === now ? 'step' : undefined} className="flex min-w-0 flex-col gap-1.5">
              <span aria-hidden className="block h-2.5 overflow-hidden rounded-full bg-chip">
                <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round((i < now ? 1 : i === now ? share : 0) * 100)}%` }} />
              </span>
              <span className={cn('text-headline font-semibold', i === now ? 'text-ink' : 'text-muted')}>
                {label(s)}{i === now && s.total ? ` · ${s.done} / ${s.total}` : ''}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Every court in one list: the match (wrapping to two lines) and its score, Called, or Free with what's next there. */
export function LiveCourts({ board }: { board: PublicBoard }) {
  const p = useT().publicBoard;
  const { name } = useNames(board);
  const courts = [...courtList(board)].sort((x, y) => x - y);
  const next = nextHere(board, courts);
  return (
    <section aria-label={p.liveCourts} data-tv-panel className="flex min-h-0 flex-col overflow-hidden rounded-card bg-surface px-5 py-3">
      <h2 className="pb-1 text-title1">{p.liveCourts}</h2>
      <ol className="flex min-h-0 flex-1 flex-col divide-y divide-hairline overflow-hidden border-t border-hairline">
        {courts.map(n => {
          const m = board.matches.find(x => x.court === n && active(x));
          const g = m?.games.at(-1);
          const after = next.get(n);
          // A 1–2 letter last word stays with its name ("San Roque A" never ends a line with "A" alone; display only).
          const teams = (x: PublicMatch) => `${keepSuffix(name(x.a))} ${p.versus} ${keepSuffix(name(x.b))}`;
          const text = m ? teams(m) : after ? p.nextShort(teams(after)) : '';
          const right = m ? (m.status === 'called' ? p.chip.called : g ? `${g.a} – ${g.b}` : p.chip.playing) : p.chip.free;
          return (
            <li key={n} className="flex flex-1 items-center gap-3 py-1 text-headline">
              <span className="w-7 shrink-0 font-bold text-muted tabular-nums">{n}</span>
              <span className="line-clamp-2 min-w-0 flex-1 leading-tight font-semibold">{text}</span>
              <span className={cn('shrink-0 font-bold tabular-nums', m?.status === 'called' ? 'text-warn' : m ? 'text-ink' : 'text-muted')}>{right}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * The Follow view (after Pools, by its button or the arrow keys): a QR about half the
 * screen tall, the short link under it and one line on what the phone board
 * shows. The link is always the canonical production URL (Page.tsx).
 */
export function FollowSlide({ link, qr }: { link: string; qr: string | null }) {
  const p = useT().publicBoard;
  return (
    <section aria-label={p.follow} className="flex h-full min-h-0 flex-col items-center justify-center gap-2 rounded-card bg-surface p-3 text-center">
      <h2 className="text-large-title">{p.follow}</h2>
      {/* The QR takes every pixel the three lines leave (about half the screen's height). */}
      {qr && <div className="flex min-h-0 w-full flex-1 justify-center">
        <div role="img" aria-label={p.qr} className="aspect-square h-full rounded-control bg-qr p-3 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} />
      </div>}
      <p className="text-title1 break-all">{link.replace(/^https?:\/\//, '')}</p>
      <p className="text-title3 text-secondary">{p.followLine}</p>
    </section>
  );
}
