'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { LanguageSwitch } from '@/components/i18n/LanguageSwitch';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { Button } from '@/components/ui';
import { useLocale, useT } from '@/lib/i18n/client';
import { cn } from '@/lib/cn';
import type { PublicBoard } from './types';
import { useBoard } from './useBoard';
import { BRACKET_PER_COLUMN, BracketView, CourtCard, CourtsView, courtList, PoolTable, PoolsView, Qualification, useNames } from './views';

type View = 'courts' | 'pools' | 'bracket';
const VIEWS: View[] = ['courts', 'pools', 'bracket'];
/** PD-12: Courts stays longer than Pools and Bracket. */
export const SLIDE_SECONDS: Record<View, number> = { courts: 20, pools: 10, bracket: 10 };
const COURTS_PER_PAGE = 4;
const POOLS_PER_PAGE = 4;
/** A TV bracket page: rounds side by side, up to 4 rounds of up to 4 matches each; a bigger round gets its own pages of 8 (4 × 2). */
const BRACKET_ROUNDS_PER_PAGE = 4;
const BRACKET_PER_GRID = 8;
type Slide = { view: View; items: number[]; nodes?: string[] };
const chunk = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

/**
 * T7-QA-01: the bracket's TV pages, each one fitting 1080p. For 16 qualifiers:
 * "Round of 16" (8 matches), then Quarterfinal to Final. 4–64 teams work the
 * same way: a round with more than 4 matches is paged 8 at a time.
 */
export function bracketPages(bracket: PublicBoard['bracket']): string[][] {
  const rounds = [...new Set(bracket.map(n => n.round))].sort((x, y) => x - y);
  const refs = (round: number) => bracket.filter(n => n.round === round).sort((x, y) => x.position - y.position).map(n => n.ref);
  const pages: string[][] = [];
  let group: number[] = [];
  const flush = () => { if (group.length) pages.push(group.flatMap(refs)); group = []; };
  for (const round of rounds) {
    const list = refs(round);
    if (list.length > BRACKET_PER_COLUMN) { flush(); pages.push(...chunk(list, BRACKET_PER_GRID)); continue; }
    if (group.length === BRACKET_ROUNDS_PER_PAGE) flush();
    group.push(round);
  }
  flush();
  return pages;
}

/** The TV's pages in order: 4 courts a page, then up to 4 pools a page, then the bracket's pages. */
export function tvSlides(board: PublicBoard): Slide[] {
  return [
    ...chunk(courtList(board), COURTS_PER_PAGE).map(items => ({ view: 'courts' as const, items })),
    ...chunk(board.standings.map(s => s.number), POOLS_PER_PAGE).map(items => ({ view: 'pools' as const, items })),
    ...bracketPages(board.bracket).map(nodes => ({ view: 'bracket' as const, items: [], nodes })),
  ];
}

const reducedQuery = '(prefers-reduced-motion: reduce)';
function subscribeReduced(change: () => void) {
  const query = window.matchMedia?.(reducedQuery);
  query?.addEventListener('change', change);
  return () => query?.removeEventListener('change', change);
}
const readReduced = () => window.matchMedia?.(reducedQuery).matches ?? false;

/**
 * T7 step 14 (D46, PD-12, PD-13): the public board. Phone: a quiet
 * "● Live · updated 7:45 PM" (details and Check now behind a tap; "Updates
 * delayed" stays loud), and tabs Courts · Pools · Bracket. TV: no controls
 * until the mouse moves, 4 courts a page, auto-rotate on by default with
 * Pause, pausing while a control has focus or with reduced motion, and a QR
 * with the short link in a corner. Polling and the snapshot are T5's.
 */
export function TournamentBoard({ code, initial, tv = false, link, qr }: { code: string; initial: PublicBoard | null; tv?: boolean; link?: string; qr?: string | null }) {
  const t = useT(), p = t.publicBoard;
  const { board, delayed, checkedAt, refresh } = useBoard(code, initial);
  const [view, setView] = useState<View>('courts');
  if (tv) return <TvBoard code={code} board={board} delayed={delayed} checkedAt={checkedAt} refresh={refresh} link={link} qr={qr} />;
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-4 bg-page p-4 text-body text-ink [overflow-wrap:anywhere]">
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="font-display text-2xl">{board?.event.name ?? p.title}</h1>
          {board?.event.date && <p className="text-sm text-muted">{board.event.date}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2"><ThemeToggle /><LanguageSwitch /></div>
      </header>
      <LiveStatus code={code} delayed={delayed} checkedAt={checkedAt} refresh={refresh} />
      {!board ? <Unavailable /> : <>
        <Champion board={board} />
        <div role="group" aria-label={p.title} className="flex gap-1 self-start rounded-full bg-chip p-1">
          {VIEWS.map(v => (
            <button key={v} type="button" aria-pressed={v === view} onClick={() => setView(v)}
              className={cn('touch-target min-h-9 rounded-full px-4 text-sm font-medium focus-visible:outline-3 focus-visible:outline-focus', v === view ? 'bg-surface text-ink shadow-sm' : 'text-secondary')}>
              {p[v]}
            </button>
          ))}
        </div>
        {board.qualification_pending && <p className="text-danger">{p.review}</p>}
        {view === 'courts' && <CourtsView board={board} />}
        {view === 'pools' && <PoolsView board={board} />}
        {view === 'bracket' && <BracketView board={board} />}
      </>}
    </main>
  );
}

function Unavailable() {
  const p = useT().publicBoard;
  return <section className="rounded-card bg-surface p-4"><h2 className="font-display text-2xl">{p.unavailable}</h2><p>{p.unavailableHint}</p></section>;
}
function Champion({ board, tv = false }: { board: PublicBoard; tv?: boolean }) {
  const p = useT().publicBoard;
  const { name } = useNames(board);
  if (!board.champion) return null;
  return <p className={cn('rounded-card bg-hero px-4 py-3 font-display text-on-hero', tv ? 'text-3xl' : 'text-xl')}>{p.champion(name(board.champion))}</p>;
}

/** PD-13: "● Live · updated 7:45 PM"; a tap shows how updates work, the last check and Check now. */
function LiveStatus({ code, delayed, checkedAt, refresh, tv = false }: { code: string; delayed: boolean; checkedAt: number | null; refresh: () => void; tv?: boolean }) {
  const p = useT().publicBoard;
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const time = checkedAt ? new Date(checkedAt).toLocaleTimeString(locale === 'fil' ? 'fil-PH' : 'en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }) : null;
  const text = delayed ? p.delayed : time ? p.live(time) : p.waiting;
  return (
    <div className="flex flex-col gap-2">
      <button type="button" aria-expanded={open} aria-label={`${text}. ${p.statusDetails}`} onClick={() => setOpen(!open)}
        className={cn('touch-target flex items-center gap-2 self-start rounded-full font-medium focus-visible:outline-3 focus-visible:outline-focus',
          delayed ? 'bg-danger-soft px-3 py-1.5 text-danger' : 'text-secondary', tv ? 'text-xl' : 'text-sm')}>
        <span aria-hidden className={cn('size-2 shrink-0 rounded-full', delayed ? 'bg-warn-dot' : time ? 'bg-live' : 'bg-switch-off')} />
        <span role="status">{text}</span>
      </button>
      {open && (
        <div className="flex flex-col gap-2 rounded-card bg-surface p-3 text-sm">
          <p>{p.polling}</p>
          <p>{p.checked}: {checkedAt ? new Date(checkedAt).toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila' }) : '–'}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={refresh}>{p.refresh}</Button>
            {!tv && <Button variant="ghost" size="sm" href={`/t/${code}/tv`}>{p.tv}</Button>}
          </div>
        </div>
      )}
    </div>
  );
}

function TvBoard({ code, board, delayed, checkedAt, refresh, link, qr }: { code: string; board: PublicBoard | null; delayed: boolean; checkedAt: number | null; refresh: () => void; link?: string; qr?: string | null }) {
  const p = useT().publicBoard;
  const reduced = useSyncExternalStore(subscribeReduced, readReduced, () => false);
  // Auto-rotate is on by default; reduced motion starts it paused (Play still works).
  const [choice, setChoice] = useState<'play' | 'pause' | null>(null);
  const [focused, setFocused] = useState(false);
  const [controls, setControls] = useState(false);
  const [index, setIndex] = useState(0);
  const [full, setFull] = useState(false);
  const [fullError, setFullError] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slides = board ? tvSlides(board) : [];
  const current = slides.length ? Math.min(index, slides.length - 1) : 0;
  const slide = slides[current];
  const paused = choice ? choice === 'pause' : reduced;
  const running = !paused && !focused && slides.length > 1;

  // Keyed by the slide's place and view only: a poll that re-renders the board must not restart the timer.
  const view = slide?.view;
  useEffect(() => {
    if (!running || !view) return;
    const timer = setTimeout(() => setIndex((current + 1) % slides.length), SLIDE_SECONDS[view] * 1000);
    return () => clearTimeout(timer);
  }, [running, current, view, slides.length]);
  useEffect(() => {
    const show = () => {
      setControls(true);
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => setControls(false), 4000);
    };
    const fullscreen = () => setFull(!!document.fullscreenElement);
    window.addEventListener('mousemove', show);
    window.addEventListener('keydown', show);
    document.addEventListener('fullscreenchange', fullscreen);
    return () => {
      window.removeEventListener('mousemove', show);
      window.removeEventListener('keydown', show);
      document.removeEventListener('fullscreenchange', fullscreen);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, []);
  async function fullscreen() {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); setFullError(false); } catch { setFullError(true); }
  }
  const jump = (v: View) => { const i = slides.findIndex(s => s.view === v); if (i >= 0) setIndex(i); };
  const shown = controls || focused;

  return (
    <main className="relative flex h-dvh flex-col gap-4 overflow-hidden bg-page p-8 text-xl text-ink [overflow-wrap:anywhere]" data-slide={slide?.view ?? 'none'}>
      <header className="flex items-end justify-between gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="font-display text-3xl">{board?.event.name ?? p.title}</h1>
          <LiveStatus code={code} delayed={delayed} checkedAt={checkedAt} refresh={refresh} tv />
        </div>
        {slides.length > 1 && <p className="shrink-0 text-lg text-muted">{p[slide.view]} · {current + 1} / {slides.length}</p>}
      </header>

      {/* No controls until the mouse moves; keyboard focus shows them too, and pauses the rotation. */}
      <div
        data-tv-controls={shown ? 'shown' : 'hidden'}
        onFocus={() => setFocused(true)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}
        className={cn('absolute top-6 right-8 z-10 flex flex-wrap items-center justify-end gap-2 rounded-card bg-surface p-2 shadow-lg transition-opacity motion-reduce:transition-none', shown ? 'opacity-100' : 'pointer-events-none opacity-0')}
      >
        {slides.length > 0 && VIEWS.filter(v => slides.some(s => s.view === v)).map(v => (
          <Button key={v} size="md" variant={slide?.view === v ? 'primary' : 'outline'} aria-pressed={slide?.view === v} onClick={() => jump(v)}>{p[v]}</Button>
        ))}
        <Button size="md" variant="outline" aria-pressed={!paused} onClick={() => setChoice(paused ? 'play' : 'pause')}>{paused ? p.play : p.pause}</Button>
        <Button size="md" variant="outline" onClick={fullscreen}>{full ? p.exitFullscreen : p.fullscreen}</Button>
        <LanguageSwitch />
        <Button size="md" variant="ghost" href={`/t/${code}`}>{p.phone}</Button>
        {fullError && <p className="w-full text-sm text-danger">{p.fullscreenError}</p>}
      </div>

      {board && <Champion board={board} tv />}
      {/* A retained champion never hides a pending qualification review (T5). */}
      {board?.qualification_pending && <p className="text-2xl font-semibold text-danger">{p.review}</p>}
      {/* T7-QA-01: the QR has its own column, so it never covers a court, a pool or a match. */}
      <div className="flex min-h-0 flex-1 gap-6">
        <div className="min-h-0 min-w-0 flex-1">
          {!board ? <Unavailable /> : <>
            {slide?.view === 'courts' && <div className="grid h-full grid-cols-2 grid-rows-2 gap-4">{slide.items.map(n => <CourtCard key={n} board={board} court={n} tv />)}</div>}
            {slide?.view === 'pools' && <div className="flex h-full flex-col gap-3"><Qualification board={board} tv /><div className="grid min-h-0 flex-1 grid-cols-2 gap-4">{slide.items.map(n => <PoolTable key={n} board={board} number={n} tv />)}</div></div>}
            {slide?.view === 'bracket' && <BracketView board={board} tv nodes={slide.nodes} />}
            {!slide && <p className="rounded-card bg-surface p-4 text-muted">{p.empty}</p>}
          </>}
        </div>
        {link && (
          <aside aria-label={p.scan} className="flex w-60 shrink-0 flex-col justify-end">
            <div className="flex flex-col gap-3 rounded-card bg-surface p-4">
              {qr && <div role="img" aria-label={p.qr} className="aspect-square w-full rounded-control bg-qr p-2 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} />}
              <p className="text-lg font-semibold">{p.scan}</p>
              <p className="text-sm break-all text-muted">{link.replace(/^https?:\/\//, '')}</p>
            </div>
          </aside>
        )}
      </div>
    </main>
  );
}
