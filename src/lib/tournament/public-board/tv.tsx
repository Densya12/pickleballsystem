'use client';
import { MiniCourt } from '@/components/court/MiniCourt';
import { useT } from '@/lib/i18n/client';
import { cn } from '@/lib/cn';
import { courtList, useNames } from './views';
import { active, advanceLine, currentStage, nextHere, stageProgress, type Call, type Stage } from './tv-model';
import { gameInfo, gamesWon, type PublicBoard, type PublicMatch } from './types';

/**
 * T7 TV board (design "v15 · TV board"): the parts only the TV shows. The
 * drawn court is the scoreboard (team names and the current game's score on
 * each half, white on the green court in both themes, the leading score in
 * lime); one status pill per court; a dashed card for a free court with the
 * match suggested next. Sizes are the token scale on a 1280×720 layout; the
 * TV scales the whole board to the screen (TV_BASE in Board.tsx), so on
 * 1920×1080 everything is 1.5× (scores 96 px, team names 30 px).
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

/** The Pools pages' footer for spectators: "Top 2 of each pool advance to the Round of 16". */
export function AdvanceLine({ board }: { board: PublicBoard }) {
  const p = useT().publicBoard;
  const label = useStageLabel();
  const line = advanceLine(board);
  return line ? <>{p.advance(line.perPool, label(line.stage))}</> : null;
}

/** `compact`: while a call shows above the courts, the opt-in player names make room for the score. */
export function TvCourt({ board, court, next, compact = false }: { board: PublicBoard; court: number; next?: PublicMatch; compact?: boolean }) {
  const p = useT().publicBoard;
  const { name, players, place } = useNames(board);
  const m = board.matches.find(x => x.court === court && active(x));
  const status = m ? m.status as 'called' | 'playing' : 'free';
  const current = m?.games.at(-1);
  const wins = m ? gamesWon(m) : [0, 0];
  const lead = current && current.a !== current.b ? (current.a > current.b ? 0 : 1) : null;
  const info = m && current ? gameInfo(m, m.games.length) : null;
  return (
    <article data-court={court} data-testid={m ? `public-match-${m.ref}` : undefined} aria-label={p.courtN(court)}
      className="flex min-h-0 min-w-0 flex-col gap-2 rounded-card bg-surface p-4 [overflow-wrap:anywhere]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-2xl">{p.courtN(court)}</h2>
        <span className={cn('inline-flex shrink-0 items-center rounded-full px-3 py-0.5 text-lg font-semibold whitespace-nowrap', PILL[status])}>{p.tvChip[status]}</span>
      </div>
      {m ? (
        // The drawn court is the scoreboard: each team on its own half, the score under its name.
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-control">
          <MiniCourt format="singles" players={[]} fill className="absolute inset-0" />
          <div className="absolute inset-0 grid grid-cols-2">
            {[m.a, m.b].map((ref, i) => (
              <div key={ref} className="flex min-w-0 flex-col items-center justify-center px-3 text-center text-on-hero">
                <span className="line-clamp-2 text-xl font-bold">{name(ref)}</span>
                {players(ref) && !compact && <span className="line-clamp-1 text-body">{players(ref)!.join(' · ')}</span>}
                {/* No score yet (called, or before the first point is saved): "vs" in its place, never a dash. */}
                {current
                  ? <span className={cn('font-display text-display-court font-bold tabular-nums', lead === i && 'text-accent')}>{i ? current.b : current.a}</span>
                  : <span className="mt-1 text-xl font-semibold">{p.versus}</span>}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col justify-center gap-1 overflow-hidden rounded-control border-2 border-dashed border-quiet px-5">
          {next ? <>
            <span className="text-lg text-muted">{p.nextHere}</span>
            <span className="line-clamp-2 text-xl font-semibold">{name(next.a)} {p.versus} {name(next.b)}</span>
          </> : <span className="text-lg text-muted">{p.available}</span>}
        </div>
      )}
      {/* One meta line: "Game 2 · Games 1–0" once play has a score ("Game 5 · Deciding game · to 21 · Games 2–2" for a named game, T8), else where the match is from. */}
      <p data-testid={m ? `public-score-${m.ref}` : undefined} className="line-clamp-1 min-h-[1lh] text-lg text-secondary">
        {m && (current ? (info?.name || info?.to != null ? p.tvGameTag(p.gameTag(m.games.length, info.name, info.to), wins[0], wins[1]) : p.tvGame(m.games.length, wins[0], wins[1])) : place(m))}
        {m?.needs_review && <span className="text-danger"> · {p.review}</span>}
      </p>
    </article>
  );
}

/**
 * The desk's call, above the courts for CALL_SECONDS: the loudest thing on
 * screen. Amber in both themes with dark text (5.17:1); the banner is drawn
 * 1.25× on top of the TV's own scale (on 1080p: team names 56 px, "Go to
 * Court N" 28 px, the court number 120 px). The caller puts it inside a
 * polite live region; with reduced motion it appears without sliding in.
 */
export function NowCalling({ board, call }: { board: PublicBoard; call: Call }) {
  const p = useT().publicBoard;
  const { name, place } = useNames(board);
  const m = board.matches.find(x => x.ref === call.ref);
  if (!m) return null;
  return (
    <section aria-label={p.nowCalling} data-call={call.ref} style={{ zoom: 1.25 }}
      className="mb-3 flex items-center gap-5 rounded-card bg-warn-dot px-5 py-2 text-on-accent motion-safe:transition motion-safe:duration-300 motion-safe:starting:-translate-y-4 motion-safe:starting:opacity-0 motion-reduce:transition-none">
      <p className="w-24 shrink-0 font-display text-body leading-tight font-bold tracking-wide uppercase">{p.nowCalling}</p>
      <span aria-hidden className="w-1 self-stretch rounded-full bg-current opacity-30" />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="line-clamp-2 font-display text-3xl font-bold">{name(m.a)} {p.versus} {name(m.b)}</p>
        <p className="text-body font-bold">{p.goTo(call.court)} · {place(m)}</p>
      </div>
      <p aria-hidden className="flex shrink-0 flex-col items-center font-bold">
        <span className="text-sm uppercase">{p.court}</span>
        <span className="font-display text-display-court">{call.court}</span>
      </p>
    </section>
  );
}

/** Pool play x / y → Round of 16 → Quarterfinal → Semifinal → Final: one bar each; done ones full, the current one filled so far, later ones muted. */
export function StageBar({ board }: { board: PublicBoard }) {
  const p = useT().publicBoard;
  const label = useStageLabel();
  const stages = stageProgress(board);
  const now = currentStage(stages);
  return (
    <section aria-label={p.stages} className="shrink-0 rounded-card bg-surface px-5 py-3">
      <ol className="grid gap-3" style={{ gridTemplateColumns: stages.map((_, i) => (i === 0 ? '2.2fr' : '1fr')).join(' ') }}>
        {stages.map((s, i) => {
          const share = s.total ? s.done / s.total : 0;
          return (
            <li key={s.key} aria-current={i === now ? 'step' : undefined} className="flex min-w-0 flex-col gap-1.5">
              <span aria-hidden className="block h-2.5 overflow-hidden rounded-full bg-chip">
                <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round((i < now ? 1 : i === now ? share : 0) * 100)}%` }} />
              </span>
              <span className={cn('text-lg font-semibold', i === now ? 'text-ink' : 'text-muted')}>
                {label(s)}{i === now && s.total ? ` · ${s.done} / ${s.total}` : ''}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Every court in one list: the match (wrapping to two lines) and its score, Starting soon, or Free with what's next there. */
export function LiveCourts({ board }: { board: PublicBoard }) {
  const p = useT().publicBoard;
  const { name } = useNames(board);
  const courts = [...courtList(board)].sort((x, y) => x - y);
  const next = nextHere(board, courts);
  return (
    <section aria-label={p.liveCourts} className="flex min-h-0 flex-col overflow-hidden rounded-card bg-surface px-5 py-3">
      <h2 className="pb-1 font-display text-2xl">{p.liveCourts}</h2>
      <ol className="flex min-h-0 flex-1 flex-col divide-y divide-hairline overflow-hidden border-t border-hairline">
        {courts.map(n => {
          const m = board.matches.find(x => x.court === n && active(x));
          const g = m?.games.at(-1);
          const after = next.get(n);
          const text = m ? `${name(m.a)} ${p.versus} ${name(m.b)}` : after ? p.nextShort(`${name(after.a)} ${p.versus} ${name(after.b)}`) : '';
          const right = m ? (m.status === 'called' ? p.tvChip.called : g ? `${g.a} – ${g.b}` : p.tvChip.playing) : p.tvChip.free;
          return (
            <li key={n} className="flex flex-1 items-center gap-3 py-1 text-lg">
              <span className="w-7 shrink-0 font-display font-bold text-muted tabular-nums">{n}</span>
              <span className="line-clamp-2 min-w-0 flex-1 leading-tight font-semibold">{text}</span>
              <span className={cn('shrink-0 font-display font-bold tabular-nums', m?.status === 'called' ? 'text-warn' : m ? 'text-ink' : 'text-muted')}>{right}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * The Follow slide (8 s once a cycle, after Pools): a QR about half the
 * screen tall, the short link under it and one line on what the phone board
 * shows. The link is always the canonical production URL (Page.tsx).
 */
export function FollowSlide({ link, qr }: { link: string; qr: string | null }) {
  const p = useT().publicBoard;
  return (
    <section aria-label={p.follow} className="flex h-full min-h-0 flex-col items-center justify-center gap-2 rounded-card bg-surface p-3 text-center">
      <h2 className="font-display text-3xl">{p.follow}</h2>
      {/* The QR takes every pixel the three lines leave (about half the screen's height). */}
      {qr && <div className="flex min-h-0 w-full flex-1 justify-center">
        <div role="img" aria-label={p.qr} className="aspect-square h-full rounded-control bg-qr p-3 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} />
      </div>}
      <p className="font-display text-2xl break-all">{link.replace(/^https?:\/\//, '')}</p>
      <p className="text-xl text-secondary">{p.followLine}</p>
    </section>
  );
}
