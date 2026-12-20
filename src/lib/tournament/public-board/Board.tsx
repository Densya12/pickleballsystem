'use client';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { LanguageSwitch } from '@/components/i18n/LanguageSwitch';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { BackLink, Button, SegmentedTabs } from '@/components/ui';
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/ui/icons';
import { I18nProvider, useLocale, useT } from '@/lib/i18n/client';
import { localeFromCookie, PAGE_LANG_ATTR, type Locale } from '@/lib/i18n/locale';
import { cn } from '@/lib/cn';
import { setPageTheme } from '@/lib/theme/theme';
import { boardDisplay, displayLocale, type BoardDisplay, type PublicBoard } from './types';
import { useBoard } from './useBoard';
import { BRACKET_PER_COLUMN, BracketView, CardName, CourtsView, courtList, PoolTable, PoolsView, useNames } from './views';
import { CALL_SECONDS, callingCourts, chunk, courtDensity, courtGrid, courtPages, GROUP_SECONDS, LATER_SET_SECONDS, laterQueue, laterSets, mergeCalls, nextHere, newCalls, stillCalled, type Call } from './tv-model';
import { createAutoHide, type AutoHide } from './auto-hide';
import { keepSuffix } from './names';

/** The Now calling banner: the calls shown, the calls waiting for the next banner (Batch C). */
type Calls = { shown: Call[]; waiting: Call[]; grouping: boolean; group: number; key: number };
import { AdvanceLine, CallingMarker, FollowSlide, LiveCourts, NowCalling, StageBar, StageLine, TvCourt } from './tv';

type View = 'courts' | 'pools' | 'bracket';
const VIEWS: View[] = ['courts', 'pools', 'bracket'];
/** The TV adds Follow on your phone (the big QR) between Pools and Bracket. */
type TvView = View | 'qr';
const TV_VIEWS: TvView[] = ['courts', 'pools', 'qr', 'bracket'];
/** Pools a TV page holds; the TV drops to 2, then 1, when a pool table would cut rows (T8 batch 4). */
export const POOLS_PER_PAGE = 4;
/** A TV bracket page: rounds side by side, up to 4 rounds of up to 4 matches each; a bigger round gets its own pages of 8 (4 × 2). */
const BRACKET_ROUNDS_PER_PAGE = 4;
const BRACKET_PER_GRID = 8;
type TvPage = { view: TvView; items: number[]; nodes?: string[] };

/** Backlog 3 (D48): set by the server only for a platform admin of this board's event. */
export type AdminBack = { desk: string; href: string };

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
 * The TV's views and their pages, in the order ← → steps through them (v22 §6):
 * Courts (every court on one page up to 16, UD-12), Pools and progress 4 pools a
 * page (fewer when they don't fit, see TvBoard), Follow on your phone (the big
 * QR, when there is a link), then the bracket's pages once the knockout exists.
 * Nothing moves by itself.
 */
export function tvPages(board: PublicBoard, follow = false, poolsPerPage = POOLS_PER_PAGE): TvPage[] {
  return [
    ...courtPages(courtList(board)).map(items => ({ view: 'courts' as const, items })),
    ...chunk(board.standings.map(s => s.number), poolsPerPage).map(items => ({ view: 'pools' as const, items })),
    ...(follow ? [{ view: 'qr' as const, items: [] }] : []),
    ...bracketPages(board.bracket).map(nodes => ({ view: 'bracket' as const, items: [], nodes })),
  ];
}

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
 * UD-9 (D48): the board's language and theme. The TV always shows them; on a
 * phone they are the starting values and the viewer's own EN | TL or theme
 * switch wins on that device (D20, D34). Page.tsx applies them before the first
 * paint; this keeps <html lang> and data-theme in step with the live board.
 */
function usePageDisplay(display: BoardDisplay | null, locale: Locale, tv: boolean) {
  const pinned = !!display;
  useLayoutEffect(() => {
    if (!pinned) return;
    const root = document.documentElement;
    root.setAttribute(PAGE_LANG_ATTR, locale);
    root.lang = locale;
    return () => { root.removeAttribute(PAGE_LANG_ATTR); root.lang = localeFromCookie(document.cookie); };
  }, [pinned, locale]);
  const theme = display?.theme ?? null;
  useLayoutEffect(() => {
    if (!theme) return;
    setPageTheme(theme, tv);
    return () => setPageTheme(null);
  }, [theme, tv]);
}

/**
 * T7 step 14 (D46, PD-13) and v22-9 (D48): the public board. Phone: a quiet
 * "● Live · updated 7:45 PM" (details and Check now behind a tap; "Updates
 * delayed" stays loud), and tabs Courts · Pools · Bracket. TV: see TvBoard.
 * Both show the board's language and theme (UD-9) and, for a platform admin
 * who came from the desk, "‹ Back to event" (backlog 3). Polling and the
 * snapshot are T5's.
 */
export function TournamentBoard({ code, initial, tv = false, link, qr, viewer = null, back = null }: {
  code: string; initial: PublicBoard | null; tv?: boolean; link?: string; qr?: string | null; viewer?: Locale | null; back?: AdminBack | null;
}) {
  const { board, delayed, checkedAt, refresh } = useBoard(code, initial);
  const display = boardDisplay(board);
  const outer = useLocale();
  const locale = display ? displayLocale(display, viewer, tv) : outer;
  usePageDisplay(display, locale, tv);
  return (
    <I18nProvider locale={locale}>
      {tv
        ? <TvBoard code={code} board={board} delayed={delayed} checkedAt={checkedAt} refresh={refresh} link={link} qr={qr} back={back} />
        : <PhoneBoard code={code} board={board} delayed={delayed} checkedAt={checkedAt} refresh={refresh} back={back} />}
    </I18nProvider>
  );
}

type BoardProps = { code: string; board: PublicBoard | null; delayed: boolean; checkedAt: number | null; refresh: () => void; back: AdminBack | null };
const deskQuery = (back: AdminBack | null) => (back ? `?desk=${back.desk}` : '');

function PhoneBoard({ code, board, delayed, checkedAt, refresh, back }: BoardProps) {
  const p = useT().publicBoard;
  const [view, setView] = useState<View>('courts');
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-4 bg-page p-4 text-body text-ink [overflow-wrap:anywhere]">
      {back && board && <nav aria-label={p.adminBar}><BackLink href={back.href} label={p.backToEvent(board.event.name)} /></nav>}
      {/* The name keeps at least 9rem beside the theme and language controls; when they don't fit (200 % text on a
          phone) the controls wrap below on the right instead of squeezing the name to one letter a line (Batch C). */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-36 flex-col gap-1">
          <h1 className="text-title1">{board?.event.name ?? p.title}</h1>
          {board?.event.date && <p className="text-footnote text-muted">{board.event.date}</p>}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2"><ThemeToggle /><LanguageSwitch /></div>
      </header>
      <LiveStatus code={code} delayed={delayed} checkedAt={checkedAt} refresh={refresh} tvHref={`/t/${code}/tv${deskQuery(back)}`} />
      {!board ? <Unavailable /> : <>
        <Champion board={board} />
        <SegmentedTabs label={p.title} value={view} onValueChange={setView}
          options={VIEWS.map(value => ({ value, label: p[value] }))} />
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
function LiveStatus({ delayed, checkedAt, refresh, tv = false, tvHref }: { code: string; delayed: boolean; checkedAt: number | null; refresh: () => void; tv?: boolean; tvHref?: string }) {
  const p = useT().publicBoard;
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const time = checkedAt ? new Date(checkedAt).toLocaleTimeString(locale === 'fil' ? 'fil-PH' : 'en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }) : null;
  const text = delayed ? p.delayed : time ? p.live(time) : p.waiting;
  // The TV (TV polish 2 follow-up): the same words, not a button. Any touch or key shows the controls in this line's place,
  // so nothing here could be pressed; the TV checks for updates by itself every 2 s ("Updates delayed" stays loud).
  if (tv) return (
    <p className={cn('flex items-center gap-2 self-start rounded-full font-medium text-title3', delayed ? 'bg-danger-soft px-3 py-1.5 text-danger' : 'text-secondary')}>
      <span aria-hidden className={cn('size-2 shrink-0 rounded-full', delayed ? 'bg-warn-dot' : time ? 'bg-live' : 'bg-switch-off')} />
      <span role="status">{text}</span>
    </p>
  );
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
            {tvHref && <Button variant="ghost" size="sm" href={tvHref}>{p.tv}</Button>}
          </div>
        </div>
      )}
    </div>
  );
}

/** The current view and page: ink on the selected fill (v22). */
/** The selected view: ink on the selected fill (D48). Keyed on aria-pressed so it outranks the ghost button's bg-transparent (cn does not merge classes). */
const selected = 'aria-pressed:bg-selected aria-pressed:text-ink aria-pressed:hover:bg-selected';

/** Keys the TV reacts to (a remote or a keyboard), unless a form field has focus. */
const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** Activity that brings the TV's controls back (TP2): a pointer, a touch, the wheel, or any key (a remote's arrows and OK). */
const WAKE_EVENTS = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown'] as const;
const inChrome = (target: EventTarget | null) => target instanceof Element && !!target.closest('[data-tv-chrome]');

/**
 * TP2 (TV polish; replaces "the controls are always there"): the controls pill and the admin's Back
 * link (`data-tv-chrome`) show for 8 s, then hide; any activity brings them back for 5 s more
 * (auto-hide.ts). Keyboard focus inside them (focus-visible, so a mouse click doesn't pin them), a
 * pointer over them or the fullscreen error keeps them on screen. The state is an attribute on the
 * board (`data-controls="hidden"`), set straight from the event listeners: a Tab from a hidden row
 * finds it visible again before the browser moves focus. Hidden = opacity 0, visibility hidden, no
 * pointer events; the pill floats in the header's second line, which shows the live line again while
 * the controls hide, so nothing on the board moves (globals.css). Returns whether they show.
 */
function useAutoHideControls(board: RefObject<HTMLElement | null>, error: boolean): boolean {
  const auto = useRef<AutoHide | null>(null);
  // For React (the Later ticker pauses while the controls show, TQ4); the DOM attribute is the one the CSS reads.
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const main = board.current;
    if (!main) return;
    const hide = createAutoHide(shown => {
      if (shown) main.removeAttribute('data-controls'); else main.setAttribute('data-controls', 'hidden');
      setVisible(shown);
    });
    auto.current = hide;
    const wake = () => hide.activity();
    const focusIn = (e: FocusEvent) => hide.hold('focus', inChrome(e.target) && (e.target as Element).matches(':focus-visible'));
    const focusOut = (e: FocusEvent) => { if (!inChrome(e.relatedTarget)) hide.hold('focus', false); };
    const over = (e: PointerEvent) => hide.hold('pointer', inChrome(e.target));
    const out = (e: PointerEvent) => { if (!inChrome(e.relatedTarget)) hide.hold('pointer', false); };
    const options = { capture: true, passive: true };
    for (const type of WAKE_EVENTS) window.addEventListener(type, wake, options);
    document.addEventListener('focusin', focusIn);
    document.addEventListener('focusout', focusOut);
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerout', out);
    return () => {
      for (const type of WAKE_EVENTS) window.removeEventListener(type, wake, options);
      document.removeEventListener('focusin', focusIn);
      document.removeEventListener('focusout', focusOut);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerout', out);
      hide.dispose();
      auto.current = null;
      main.removeAttribute('data-controls');
      setVisible(true);
    };
  }, [board]);
  useEffect(() => { auto.current?.hold('error', error); }, [error]);
  return visible;
}

/**
 * The TV (design v15; v22 §6, UD-12, supersedes PD-12): no auto-slide. It opens
 * on Courts, with every court on one screen up to 16. The controls are one compact glass pill
 * (TQ2, TQ3) in the place of the header's second line: an admin's ‹ Back first (TQ1), then Courts ·
 * Pools · Follow · Bracket (aria-pressed), page buttons when a view has pages, Fullscreen and the
 * phone board; it hides itself when nobody touches the TV (TP2, useAutoHideControls) and the live
 * line comes back. It never covers a court card, the Later row or the Now calling marker. ← → step
 * through views and pages, shown or hidden; Home goes back to Courts. A desk call shows the Now
 * calling banner over the header for CALL_SECONDS without changing the view;
 * calls close together share one banner (Batch C).
 */
function TvBoard({ code, board, delayed, checkedAt, refresh, link, qr, back }: BoardProps & { link?: string; qr?: string | null }) {
  const p = useT().publicBoard;
  const zoom = useSyncExternalStore(subscribeResize, readZoom, () => 1);
  const [index, setIndex] = useState(0);
  const [full, setFull] = useState(false);
  const [fullError, setFullError] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);
  const controlsShown = useAutoHideControls(mainRef, fullError);

  // Now calling (Batch C, P2-1). One banner at a time, for CALL_SECONDS. Calls that arrive within
  // GROUP_SECONDS of it appearing join it ("Courts 1–8"); later ones wait, together, for the next banner.
  // A call drops out as soon as its match starts, finishes or is cancelled, waiting or shown, so the TV
  // never announces a stale call. `group` restarts the joining window (a new banner); `key` restarts
  // the display time (calls were added).
  const [seen, setSeen] = useState(board);
  const [calls, setCalls] = useState<Calls>({ shown: [], waiting: [], grouping: false, group: 0, key: 0 });
  if (board !== seen) {
    setSeen(board);
    const fresh = newCalls(seen, board);
    const live = (list: Call[]) => list.filter(c => stillCalled(board, c));
    const shown = live(calls.shown), waiting = live(calls.waiting);
    const join = calls.grouping && shown.length > 0;
    let next: Calls = { ...calls, shown: join ? mergeCalls(shown, fresh) : shown, waiting: join ? waiting : mergeCalls(waiting, fresh) };
    if (next.shown.length > shown.length) next.key++;
    if (!next.shown.length && next.waiting.length) next = { shown: next.waiting, waiting: [], grouping: true, group: calls.group + 1, key: calls.key + 1 };
    if (!next.shown.length) next.grouping = false;
    if (JSON.stringify(next) !== JSON.stringify(calls)) setCalls(next);
  }
  const showing = calls.shown.length > 0;
  // D2: once the banner is gone, a small marker stays in the header while a match still waits on its court.
  const calling = callingCourts(board, showing);
  useEffect(() => {
    if (!showing) return;
    const timer = setTimeout(() => setCalls(c => ({ ...c, grouping: false })), GROUP_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [calls.group, showing]);
  useEffect(() => {
    if (!showing) return;
    const timer = setTimeout(() => setCalls(c => c.waiting.length
      ? { shown: c.waiting, waiting: [], grouping: true, group: c.group + 1, key: c.key + 1 }
      : { ...c, shown: [], grouping: false }), CALL_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [calls.key, showing]);

  // Safety net (T8 batch 4): a pool table that would cut rows (long names with no shared
  // prefix) drops the TV to 2 pools a page, then 1, keeping the same pool on screen.
  const [poolsPerPage, setPoolsPerPage] = useState(POOLS_PER_PAGE);
  const poolsGrid = useRef<HTMLDivElement | null>(null);
  const pages = board ? tvPages(board, !!link, poolsPerPage) : [];
  const current = pages.length ? Math.min(index, pages.length - 1) : 0;
  const page = pages[current];
  const shownPools = page?.view === 'pools' ? page.items.join() : '';
  useLayoutEffect(() => {
    const grid = poolsGrid.current;
    if (!board || !shownPools || !grid || poolsPerPage === 1) return;
    if (![...grid.querySelectorAll('section')].some(s => s.scrollHeight > s.clientHeight + 1)) return;
    const fewer = poolsPerPage > 2 ? 2 : 1;
    const first = Number(shownPools.split(',')[0]);
    setPoolsPerPage(fewer);
    setIndex(Math.max(0, tvPages(board, !!link, fewer).findIndex(x => x.view === 'pools' && x.items.includes(first))));
  }, [board, link, shownPools, poolsPerPage]);
  const ofView = page ? pages.map((x, i) => [x, i] as const).filter(([x]) => x.view === page.view).map(([, i]) => i) : [];
  const count = pages.length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target) || !count) return;
      if (e.key === 'ArrowRight') setIndex(i => (Math.min(i, count - 1) + 1) % count);
      else if (e.key === 'ArrowLeft') setIndex(i => (Math.min(i, count - 1) - 1 + count) % count);
      else if (e.key === 'Home') setIndex(0);
      else return;
      e.preventDefault();
    };
    const fullscreen = () => setFull(!!document.fullscreenElement);
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', fullscreen);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', fullscreen); };
  }, [count]);
  async function fullscreen() {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); setFullError(false); } catch { setFullError(true); }
  }
  const jump = (v: TvView) => { const i = pages.findIndex(x => x.view === v); if (i >= 0) setIndex(i); };
  const viewName: Record<TvView, string> = { courts: p.courts, pools: p.pools, qr: p.follow, bracket: p.bracket };
  const pageNumber = ofView.indexOf(current) + 1;

  return (
    <main ref={mainRef} className="tv-board flex flex-col overflow-hidden bg-page px-8 pt-5 pb-4 text-title3 text-ink [overflow-wrap:anywhere]" data-view={page?.view ?? 'none'}
      style={{ zoom, height: `calc(100dvh / ${zoom})` }}>
      <header className="relative mb-3 flex shrink-0 items-center">
        <div className="relative flex min-w-0 flex-1 flex-col gap-1">
          {/* Now calling sits over the event name and live status, never over courts, pools or the bracket (Batch C).
              Calls are announced politely; the region stays in the page so screen readers hear each new one. */}
          <div aria-live="polite" aria-atomic="true" className={cn('pointer-events-none absolute inset-0 z-10', showing && 'bg-page')}>
            {board && showing && <NowCalling key={calls.group} board={board} calls={calls.shown} />}
          </div>
          {/* The event name starts at the courts' left edge, for everyone (TQ1 follow-up: Back is in the controls). */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <h1 className="text-large-title">{board?.event.name ?? p.title}</h1>
            {board && <Champion board={board} tv />}
          </div>
          {/* The header's second line: "● Live · updated … · Pool play · …", or, while the controls show, the controls in its
              place (crossfade; globals.css data-tv-quiet / data-tv-chrome). The line keeps its box either way and the pill floats
              in it, so the header never changes height and the controls never cover a court card, Later or the marker. */}
          <div className="relative">
            <div data-live-line data-tv-quiet className="flex flex-wrap items-center gap-x-3 text-headline text-secondary">
              <LiveStatus code={code} delayed={delayed} checkedAt={checkedAt} refresh={refresh} tv />
              {board && <><span aria-hidden>·</span><StageLine board={board} /></>}
              {/* A retained champion never hides a pending qualification review (T5). */}
              {board?.qualification_pending && <span className="font-semibold text-danger">{p.review}</span>}
            </div>
            {/* TQ2, TQ3: the controls, one compact glass pill (32 px buttons at 720p, short TV labels; the accessible names stay
                whole). An admin's Back to the event is its first item (TQ1). Glass is this pill only (globals.css, data-tv-glass).
                The line is 25 px tall and the pill 34 px: it starts 2 px above the line (2 px clear of the event name's box) and ends
                in the gap above the courts (5 px clear), so it touches nothing and the header keeps its height (measured, e2e). */}
            <nav aria-label={p.tvControls} data-tv-chrome data-tv-glass
              className="absolute -top-0.5 left-0 flex max-w-full items-center gap-0.5 rounded-full whitespace-nowrap text-ink">
              {back && board && <>
                <Button size="sm" variant="ghost" href={back.href} aria-label={p.backToEvent(board.event.name)}>
                  <ChevronLeftIcon className="size-4 shrink-0" />{p.tvBack}
                </Button>
                <span aria-hidden data-tv-divider className="mx-0.5 h-5 w-px shrink-0 bg-current opacity-20" />
              </>}
              {TV_VIEWS.filter(v => pages.some(x => x.view === v)).map(v => (
                <Button key={v} size="sm" variant="ghost" className={cn(page?.view === v && selected)} aria-pressed={page?.view === v}
                  aria-label={v === 'qr' ? p.follow : undefined} onClick={() => jump(v)}>{v === 'qr' ? p.tvFollow : viewName[v]}</Button>
              ))}
              {/* A view with pages (above 16 courts, many pools, a long bracket): ‹ Pools · 1 / 2 ›. */}
              {ofView.length > 1 && (
                <div data-tv-pager className="flex items-center gap-0.5">
                  <Button size="sm" variant="ghost" aria-label={p.previous} disabled={pageNumber <= 1} onClick={() => setIndex(ofView[pageNumber - 2])}>
                    <ChevronLeftIcon className="size-4 shrink-0" />
                  </Button>
                  <p className="text-subhead font-semibold tabular-nums" data-testid="tv-page">{p.viewPage(viewName[page!.view], pageNumber, ofView.length)}</p>
                  <Button size="sm" variant="ghost" aria-label={p.next} disabled={pageNumber >= ofView.length} onClick={() => setIndex(ofView[pageNumber])}>
                    <ChevronRightIcon className="size-4 shrink-0" />
                  </Button>
                </div>
              )}
              <Button size="sm" variant="ghost" aria-label={full ? p.exitFullscreen : p.fullscreen} onClick={fullscreen}>{full ? p.exitFullscreen : p.tvFullscreen}</Button>
              <Button size="sm" variant="ghost" aria-label={p.phone} href={`/t/${code}${deskQuery(back)}`}>{p.tvPhone}</Button>
              {/* Inside the pill on the solid card (not glass), so it covers nothing; the controls stay while it shows (TP2). */}
              {fullError && <p className="mr-1 max-w-64 rounded-full bg-surface px-3 text-footnote leading-tight whitespace-normal text-danger">{p.fullscreenError}</p>}
            </nav>
          </div>
        </div>
        {/* D2: the Now calling marker is out of the flow, over the header's right side, so the header never changes size and
            nothing below it moves; a long event name goes under it while a match is called. */}
        {calling.length > 0 && (
          <div className="pointer-events-none absolute inset-y-0 right-0 z-10 flex items-center bg-page pl-6"><CallingMarker courts={calling} /></div>
        )}
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 min-w-0 flex-1">
          {!board ? <Unavailable /> : <>
            {page?.view === 'courts' && <CourtsPage board={board} items={page.items} />}
            {page?.view === 'pools' && (
              <div className="flex h-full min-h-0 flex-col gap-4">
                <StageBar board={board} />
                <div className="grid min-h-0 flex-1 grid-cols-[1fr_1.9fr] gap-4">
                  <LiveCourts board={board} />
                  <div ref={poolsGrid} data-pools-per-page={poolsPerPage}
                    className={cn('grid min-h-0 gap-4', page.items.length > 1 ? 'grid-cols-2' : 'grid-cols-1', page.items.length > 2 ? 'grid-rows-2' : 'grid-rows-1')}>
                    {page.items.map(n => <PoolTable key={n} board={board} number={n} tv />)}
                  </div>
                </div>
              </div>
            )}
            {/* Follow on your phone: the big QR, its own view (it can't be scanned from a corner at spectator distance). */}
            {page?.view === 'qr' && link && <FollowSlide link={link} qr={qr ?? null} />}
            {page?.view === 'bracket' && <BracketView board={board} tv nodes={page.nodes} />}
            {!page && <p className="rounded-card bg-surface p-4 text-muted">{p.empty}</p>}
          </>}
        </div>
      </div>

      {/* One quiet row at the bottom, of one fixed height in every view (h-11, 44 px at 720p: the two lines of a Later match), so
          the board above never jumps, even when the row is empty. The controls are no longer here (TQ2). */}
      <footer className="relative mt-3 flex h-11 shrink-0 items-center text-headline text-secondary">
        {board && <FooterLine board={board} view={page?.view} paused={controlsShown} />}
      </footer>
    </main>
  );
}

/** A page of courts: up to 16 at once (UD-12), each free court with the match suggested next. */
function CourtsPage({ board, items }: { board: PublicBoard; items: number[] }) {
  const next = nextHere(board, courtList(board));
  const density = courtDensity(items.length);
  return <div className={cn('grid h-full', density === 'full' ? 'gap-4' : 'gap-3', courtGrid(items.length))}>{items.map(n => <TvCourt key={n} board={board} court={n} next={next.get(n)} density={density} />)}</div>;
}

/**
 * Courts pages (TQ4, replaces TP3's Up next): the "Later" ticker. Pools pages, for spectators: "Round of 16: top 2 of each
 * pool" (once the number is known; the stage first so it is never cut). The director-review notice stays in the header.
 */
function FooterLine({ board, view, paused }: { board: PublicBoard; view?: TvView; paused: boolean }) {
  if (view === 'courts') return <LaterTicker board={board} paused={paused} />;
  if (view === 'pools') return <p className="min-w-0 truncate"><AdvanceLine board={board} /></p>;
  return null;
}

/**
 * TQ4 (TV polish 2): "Later", the matches waiting for a court that no free court card shows yet as "Next here" (laterQueue),
 * 3 at a time in 3 equal columns: the teams as on the cards (shared prefix hidden, a 1–2 letter last word kept on its line),
 * cut only at the column's edge, and "Waiting for a court" under them. More than 3: sets of 3 that change every 8 s with a
 * "1/3"; never a scroll or a marquee. The paging stops while the controls show, so someone reading at the TV isn't rushed,
 * and a set stays its full 8 s after they hide. Not a live region (nothing is announced every 8 s). With reduced motion a
 * set swaps without the fade. An empty queue leaves the row empty; the row keeps its height.
 */
function LaterTicker({ board, paused }: { board: PublicBoard; paused: boolean }) {
  const p = useT().publicBoard;
  const { name, cardName } = useNames(board);
  const sets = laterSets(laterQueue(board, courtList(board)));
  const count = sets.length;
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (paused || count < 2) return;
    const timer = setInterval(() => setIndex(i => ((i % count) + 1) % count), LATER_SET_SECONDS * 1000);
    return () => clearInterval(timer);
  }, [paused, count]);
  if (!count) return null;
  const at = index % count;
  const teams = (a: string, b: string, n: (ref: string) => string) => `${keepSuffix(n(a))} ${p.versus} ${n(b)}`;
  return (
    <div role="group" aria-label={p.later} data-later className="flex h-full min-w-0 flex-1 items-center gap-5">
      <h2 className="shrink-0 font-semibold text-ink">{p.later}</h2>
      <ol key={at} data-later-set={at + 1}
        className="grid min-w-0 flex-1 grid-cols-3 gap-5 motion-safe:transition-opacity motion-safe:duration-300 motion-safe:starting:opacity-0">
        {sets[at].map(m => (
          <li key={m.ref} data-later-item className="flex min-w-0 flex-col">
            <p className="truncate font-semibold text-ink"><CardName full={teams(m.a, m.b, name)} short={teams(m.a, m.b, cardName)} /></p>
            <p className="truncate text-subhead">{p.waitingCourt}</p>
          </li>
        ))}
      </ol>
      {count > 1 && (
        <p data-later-page className="shrink-0 text-subhead font-semibold tabular-nums">
          <span aria-hidden>{at + 1}/{count}</span><span className="sr-only">{p.laterSet(at + 1, count)}</span>
        </p>
      )}
    </div>
  );
}
