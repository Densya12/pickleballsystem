'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { LanguageSwitch } from '@/components/i18n/LanguageSwitch';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { Button } from '@/components/ui';
import { useLocale, useT } from '@/lib/i18n/client';
import { cn } from '@/lib/cn';
import type { PublicBoard } from './types';
import { useBoard } from './useBoard';
import { BRACKET_PER_COLUMN, BracketView, CourtsView, courtList, PoolTable, PoolsView, useNames } from './views';
import { CALL_SECONDS, chunk, courtGrid, courtPages, nextHere, newCalls, upNextStrip, type Call } from './tv-model';
import { AdvanceLine, FollowSlide, LiveCourts, NowCalling, StageBar, StageLine, TvCourt } from './tv';

type View = 'courts' | 'pools' | 'bracket';
const VIEWS: View[] = ['courts', 'pools', 'bracket'];
/** The TV's slides add Follow on your phone (the big QR) between Pools and Bracket. */
type TvView = View | 'qr';
const TV_VIEWS: TvView[] = ['courts', 'pools', 'qr', 'bracket'];
/** PD-12: Courts stays longer than Pools and Bracket. */
export const SLIDE_SECONDS: Record<TvView, number> = { courts: 20, pools: 10, qr: 8, bracket: 10 };
const POOLS_PER_PAGE = 4;
/** A TV bracket page: rounds side by side, up to 4 rounds of up to 4 matches each; a bigger round gets its own pages of 8 (4 × 2). */
const BRACKET_ROUNDS_PER_PAGE = 4;
const BRACKET_PER_GRID = 8;
type Slide = { view: TvView; items: number[]; nodes?: string[] };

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

/**
 * The TV's pages in order (design v15): Courts (up to 6 a page, 3 × 2) 20 s,
 * then Pools and progress 4 pools a page (A–D, E–H) 10 s each, then Follow on
 * your phone (the big QR, 8 s, when there is a link), then the bracket's pages
 * once the knockout exists.
 */
export function tvSlides(board: PublicBoard, follow = false): Slide[] {
  return [
    ...courtPages(courtList(board)).map(items => ({ view: 'courts' as const, items })),
    ...chunk(board.standings.map(s => s.number), POOLS_PER_PAGE).map(items => ({ view: 'pools' as const, items })),
    ...(follow ? [{ view: 'qr' as const, items: [] }] : []),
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
 * The TV is laid out once at 1280×720 with the token type scale and scaled to
 * fill the screen (CSS zoom): 1.5× on 1920×1080, so a 64 px score shows at
 * 96 px and whatever fits 720p fits 1080p. Never below 1×.
 */
const TV_BASE = { width: 1280, height: 720 };
function subscribeResize(change: () => void) {
  window.addEventListener('resize', change);
  return () => window.removeEventListener('resize', change);
}
const readZoom = () => Math.max(1, Math.min(window.innerWidth / TV_BASE.width, window.innerHeight / TV_BASE.height));

/**
 * T7 step 14 (D46, PD-12, PD-13): the public board. Phone: a quiet
 * "● Live · updated 7:45 PM" (details and Check now behind a tap; "Updates
 * delayed" stays loud), and tabs Courts · Pools · Bracket. TV (design v15):
 * the event, Live · stage · progress and the QR with the short link on top;
 * the drawn courts as scoreboards, 6 a page; a Now calling banner for each
 * desk call (rotation waits for it); Pools and progress; then the bracket.
 * No controls until the mouse moves, and then in their own row; auto-rotate
 * is on by default with Pause, pausing while a control has focus or with
 * reduced motion. Polling and the snapshot are T5's.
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
          <h1 className="text-title1">{board?.event.name ?? p.title}</h1>
          {board?.event.date && <p className="text-footnote text-muted">{board.event.date}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2"><ThemeToggle /><LanguageSwitch /></div>
      </header>
      <LiveStatus code={code} delayed={delayed} checkedAt={checkedAt} refresh={refresh} />
      {!board ? <Unavailable /> : <>
        <Champion board={board} />
        <div role="group" aria-label={p.title} className="flex gap-1 self-start rounded-full bg-chip p-1">
          {VIEWS.map(v => (
            <button key={v} type="button" aria-pressed={v === view} onClick={() => setView(v)}
              className={cn('touch-target min-h-9 rounded-full px-4 text-footnote font-medium focus-visible:outline-3 focus-visible:outline-focus', v === view ? 'bg-surface text-ink shadow-sm' : 'text-secondary')}>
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
  return <section className="rounded-card bg-surface p-4"><h2 className="text-title1">{p.unavailable}</h2><p>{p.unavailableHint}</p></section>;
}
function Champion({ board, tv = false }: { board: PublicBoard; tv?: boolean }) {
  const p = useT().publicBoard;
  const { name } = useNames(board);
  if (!board.champion) return null;
  return <p className={cn('bg-hero text-on-hero', tv ? 'rounded-full px-5 py-1 text-title3' : 'rounded-card px-4 py-3 text-title3')}>{p.champion(name(board.champion))}</p>;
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
          delayed ? 'bg-danger-soft px-3 py-1.5 text-danger' : 'text-secondary', tv ? 'text-title3' : 'text-footnote')}>
        <span aria-hidden className={cn('size-2 shrink-0 rounded-full', delayed ? 'bg-warn-dot' : time ? 'bg-live' : 'bg-switch-off')} />
        <span role="status">{text}</span>
      </button>
      {open && (
        <div className="flex flex-col gap-2 rounded-card bg-surface p-3 text-footnote">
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
  const zoom = useSyncExternalStore(subscribeResize, readZoom, () => 1);
  // Auto-rotate is on by default; reduced motion starts it paused (Play still works).
  const [choice, setChoice] = useState<'play' | 'pause' | null>(null);
  const [focused, setFocused] = useState(false);
  const [controls, setControls] = useState(false);
  const [index, setIndex] = useState(0);
  const [full, setFull] = useState(false);
  const [fullError, setFullError] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Now calling: each match the desk calls after the TV opened joins a queue; the first shows for CALL_SECONDS.
  const [seen, setSeen] = useState(board);
  const [queue, setQueue] = useState<Call[]>([]);
  if (board !== seen) {
    setSeen(board);
    const fresh = newCalls(seen, board);
    if (fresh.length) setQueue(q => [...q, ...fresh.filter(c => !q.some(x => x.ref === c.ref))]);
  }
  const call = queue[0] ?? null;

  const slides = board ? tvSlides(board, !!link) : [];
  // While a call shows, the courts page with that court is on screen.
  const callPage = call ? slides.findIndex(s => s.view === 'courts' && s.items.includes(call.court)) : -1;
  const current = callPage >= 0 ? callPage : slides.length ? Math.min(index, slides.length - 1) : 0;
  const slide = slides[current];
  const paused = choice ? choice === 'pause' : reduced;
  const running = !paused && !focused && !call && slides.length > 1;

  const callPageRef = useRef(callPage);
  useEffect(() => { callPageRef.current = callPage; });
  useEffect(() => {
    if (!call) return;
    const timer = setTimeout(() => {
      // Rotation goes on from the page the call was shown on, with its full time.
      if (callPageRef.current >= 0) setIndex(callPageRef.current);
      setQueue(q => q.slice(1));
    }, CALL_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [call]);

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
  const jump = (v: TvView) => { const i = slides.findIndex(s => s.view === v); if (i >= 0) setIndex(i); };
  const shown = controls || focused;
  const viewName: Record<TvView, string> = { courts: p.courts, pools: p.pools, qr: p.follow, bracket: p.bracket };

  return (
    <main className="flex flex-col overflow-hidden bg-page px-8 py-6 text-title3 text-ink [overflow-wrap:anywhere]" data-slide={slide?.view ?? 'none'}
      style={{ zoom, height: `calc(100dvh / ${zoom})` }}>
      <header className="mb-4 flex shrink-0 items-center justify-between gap-8">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <h1 className="text-large-title">{board?.event.name ?? p.title}</h1>
            {board && <Champion board={board} tv />}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 text-headline text-secondary">
            <LiveStatus code={code} delayed={delayed} checkedAt={checkedAt} refresh={refresh} tv />
            {board && <><span aria-hidden>·</span><StageLine board={board} /></>}
            {/* A retained champion never hides a pending qualification review (T5). */}
            {board?.qualification_pending && <span className="font-semibold text-danger">{p.review}</span>}
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col">
        {/* Calls are announced politely; the region stays in the page so screen readers hear each new one. */}
        <div aria-live="polite" aria-atomic="true">{board && call && <NowCalling key={`${call.ref}-${call.court}`} board={board} call={call} />}</div>
        <div className="min-h-0 min-w-0 flex-1">
          {!board ? <Unavailable /> : <>
            {slide?.view === 'courts' && <CourtsSlide board={board} items={slide.items} compact={!!call} />}
            {slide?.view === 'pools' && (
              <div className="flex h-full min-h-0 flex-col gap-4">
                <StageBar board={board} />
                <div className="grid min-h-0 flex-1 grid-cols-[1fr_1.9fr] gap-4">
                  <LiveCourts board={board} />
                  <div className={cn('grid min-h-0 grid-cols-2 gap-4', slide.items.length > 2 ? 'grid-rows-2' : 'grid-rows-1')}>{slide.items.map(n => <PoolTable key={n} board={board} number={n} tv />)}</div>
                </div>
              </div>
            )}
            {/* Follow on your phone: the big QR, its own slide (it can't be scanned from a corner at spectator distance). */}
            {slide?.view === 'qr' && link && <FollowSlide link={link} qr={qr ?? null} />}
            {slide?.view === 'bracket' && <BracketView board={board} tv nodes={slide.nodes} />}
            {!slide && <p className="rounded-card bg-surface p-4 text-muted">{p.empty}</p>}
          </>}
        </div>
      </div>

      {/* No controls until the mouse moves; keyboard focus shows them too, and pauses the rotation. They take their own row, so they never cover the board. */}
      <div
        data-tv-controls={shown ? 'shown' : 'hidden'}
        onFocus={() => setFocused(true)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}
        className={cn('flex shrink-0 flex-wrap items-center justify-end gap-2', shown ? 'mt-4' : 'pointer-events-none h-0 overflow-hidden opacity-0')}
      >
        {slides.length > 0 && TV_VIEWS.filter(v => slides.some(s => s.view === v)).map(v => (
          <Button key={v} size="md" variant={slide?.view === v ? 'primary' : 'outline'} aria-pressed={slide?.view === v} onClick={() => jump(v)}>{viewName[v]}</Button>
        ))}
        <Button size="md" variant="outline" aria-pressed={!paused} onClick={() => setChoice(paused ? 'play' : 'pause')}>{paused ? p.play : p.pause}</Button>
        <Button size="md" variant="outline" onClick={fullscreen}>{full ? p.exitFullscreen : p.fullscreen}</Button>
        <ThemeToggle />
        <LanguageSwitch />
        <Button size="md" variant="ghost" href={`/t/${code}`}>{p.phone}</Button>
        {fullError && <p className="w-full text-right text-footnote text-danger">{p.fullscreenError}</p>}
      </div>

      <footer className="mt-4 flex shrink-0 items-center justify-between gap-6 text-headline text-secondary">
        <p className="min-w-0 flex-1 truncate">{board && <FooterLine board={board} view={slide?.view} />}</p>
        {slides.length > 1 && (
          <div className="flex shrink-0 items-center gap-4">
            <p className="text-muted">{viewName[slide.view]} · {current + 1} / {slides.length}</p>
            <span aria-hidden className="flex items-center gap-2">
              {slides.map((_, i) => <span key={i} className={cn('block h-3 rounded-full', i === current ? 'w-9 bg-primary' : 'w-3 bg-switch-off')} />)}
            </span>
          </div>
        )}
      </footer>
    </main>
  );
}

/** A page of courts: 3 × 2 (2 × 2 up to 4), each free court with the match suggested next. */
function CourtsSlide({ board, items, compact }: { board: PublicBoard; items: number[]; compact: boolean }) {
  const next = nextHere(board, courtList(board));
  return <div className={cn('grid h-full gap-4', courtGrid(items.length))}>{items.map(n => <TvCourt key={n} board={board} court={n} next={next.get(n)} compact={compact} />)}</div>;
}

/**
 * Courts pages: "Up next · A vs B · C vs D". Pools pages, for spectators: "Top 2
 * of each pool advance to the Round of 16" (once the number is known). The
 * director-review notice stays in the header.
 */
function FooterLine({ board, view }: { board: PublicBoard; view?: TvView }) {
  const p = useT().publicBoard;
  const { name } = useNames(board);
  if (view === 'courts') {
    const strip = upNextStrip(board);
    return <><b className="font-semibold text-ink">{p.upcoming}</b> · {strip.length ? strip.slice(0, 4).map(m => `${name(m.a)} ${p.versus} ${name(m.b)}`).join(' · ') : p.noUpNext}</>;
  }
  if (view === 'pools') return <AdvanceLine board={board} />;
  return null;
}
