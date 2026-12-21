'use client';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { LanguageSwitch } from '@/components/i18n/LanguageSwitch';
import { Button, SegmentedTabs } from '@/components/ui';
import { ChevronLeftIcon, ChevronRightIcon, QrIcon } from '@/components/ui/icons';
import { I18nProvider, useLocale, useT } from '@/lib/i18n/client';
import { localeFromCookie, PAGE_LANG_ATTR, type Locale } from '@/lib/i18n/locale';
import { cn } from '@/lib/cn';
import { setPageTheme } from '@/lib/theme/theme';
import { boardDisplay, displayLocale, type BoardDisplay, type PublicBoard } from './types';
import { useBoard } from './useBoard';
import { BRACKET_PER_COLUMN, BracketView, CourtsView, courtList, PoolTable, PoolsView, useNames } from './views';
import { CALL_SECONDS, callingCourts, chunk, courtDensity, courtGrid, courtPages, GROUP_SECONDS, mergeCalls, nextHere, newCalls, stillCalled, type Call } from './tv-model';
import { createAutoHide, type AutoHide } from './auto-hide';
import { ComingUp, FollowDialog, MatteIconButton } from './MatteChrome';
import Link from 'next/link';

/** The Now calling banner: the calls shown, the calls waiting for the next banner (Batch C). */
type Calls = { shown: Call[]; waiting: Call[]; grouping: boolean; group: number; key: number };
import { AdvanceLine, CallingMarker, LiveCourts, NowCalling, StageLine, TvCourt } from './tv';

type View = 'courts' | 'pools' | 'bracket';
const VIEWS: View[] = ['courts', 'pools', 'bracket'];
type TvView = View;
const TV_VIEWS: View[] = ['courts', 'pools', 'bracket'];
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

/** Courts, pool pages then the bracket. QR opens separately, keeping the current page. */
export function tvPages(board: PublicBoard, poolsPerPage = POOLS_PER_PAGE): TvPage[] {
  return [
    ...courtPages(courtList(board)).map(items => ({ view: 'courts' as const, items })),
    ...chunk(board.standings.map(s => s.number), poolsPerPage).map(items => ({ view: 'pools' as const, items })),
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

/** Both boards follow the organizer's theme. The phone keeps its language switch. */
function usePageDisplay(display: BoardDisplay | null, locale: Locale) {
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
    setPageTheme(theme, true);
    return () => setPageTheme(null);
  }, [theme]);
}

/** D44: the published board and TV share the same public snapshot and poller. */
export function TournamentBoard({ code, initial, tv = false, link, qr, viewer = null, back = null }: {
  code: string; initial: PublicBoard | null; tv?: boolean; link?: string; qr?: string | null; viewer?: Locale | null; back?: AdminBack | null;
}) {
  const { board, delayed, checkedAt, refresh } = useBoard(code, initial);
  const display = boardDisplay(board);
  const outer = useLocale();
  const locale = display ? displayLocale(display, viewer, tv) : outer;
  usePageDisplay(display, locale);
  return (
    <I18nProvider locale={locale}>
      {tv
        ? <TvBoard code={code} board={board} delayed={delayed} checkedAt={checkedAt} refresh={refresh} link={link} qr={qr} back={back} />
        : <PhoneBoard code={code} board={board} delayed={delayed} checkedAt={checkedAt} refresh={refresh} link={link} qr={qr} back={back} />}
    </I18nProvider>
  );
}

type BoardProps = { code: string; board: PublicBoard | null; delayed: boolean; checkedAt: number | null; refresh: () => void; back: AdminBack | null };
const deskQuery = (back: AdminBack | null) => (back ? `?desk=${back.desk}` : '');

function PhoneBoard({ code, board, delayed, checkedAt, refresh, back, link, qr }: BoardProps & { link?: string; qr?: string | null }) {
  const p = useT().publicBoard;
  const [view, setView] = useState<View>('courts');
  const [court, setCourt] = useState<number | null>(null);
  const [follow, setFollow] = useState(false);
  const [toast, notify] = useBoardToast();
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (court === null || view !== 'courts') return;
    const card = root.current?.querySelector<HTMLElement>(`[data-court="${court}"]`);
    card?.scrollIntoView({ block: 'center' });
    card?.focus({ preventScroll: true });
    const clear = window.setTimeout(() => setCourt(null), 2500);
    return () => window.clearTimeout(clear);
  }, [court, view]);
  return (
    <main ref={root} className="matte-board matte-phone flex min-h-dvh flex-col gap-4 bg-page p-4 text-body text-ink [overflow-wrap:anywhere]">
      <header className="mx-auto flex w-full max-w-5xl flex-col gap-2">
        {back && board && <nav aria-label={p.adminBar}><BoardBack back={back} name={board.event.name} /></nav>}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="min-w-0 flex-1 basis-36 text-title1">{board?.event.name ?? p.title}</h1>
          <div className="ml-auto flex shrink-0 items-center gap-2"><LanguageSwitch />
            {board && link && <MatteIconButton label={p.follow} expanded={follow} onClick={() => setFollow(true)}><QrIcon className="size-5" /></MatteIconButton>}
          </div>
        </div>
        <LiveStatus delayed={delayed} checkedAt={checkedAt} refresh={refresh} tvHref={`/t/${code}/tv${deskQuery(back)}`} board={board} />
      </header>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        {!board ? <Unavailable /> : <>
          <Champion board={board} />
          <SegmentedTabs label={p.title} value={view} onValueChange={setView}
            options={VIEWS.map(value => ({ value, label: p[value] }))} />
          {board.qualification_pending && <p className="text-danger">{p.review}</p>}
          {view === 'courts' && <CourtsView board={board} highlighted={court} />}
          {view === 'pools' && <><PoolsView board={board} onCourt={n => { setView('courts'); setCourt(n); }} /><p className="text-footnote text-secondary"><AdvanceLine board={board} /></p></>}
          {view === 'bracket' && <BracketView board={board} />}
        </>}
      </div>
      {board && follow && link && <FollowDialog link={link} qr={qr ?? null} toast={toast} onClose={() => { setFollow(false); notify(''); }} notify={notify} />}
    </main>
  );
}

function BoardBack({ back, name }: { back: AdminBack; name: string }) {
  const p = useT().publicBoard;
  return <Link href={back.href} className="matte-back touch-target" aria-label={p.backToEvent(name)}><ChevronLeftIcon className="size-4 shrink-0" /><span>{p.backToEvent(name)}</span></Link>;
}

function useBoardToast() {
  const [message, set] = useState('');
  useEffect(() => {
    if (!message) return;
    const timeout = window.setTimeout(() => set(''), 4000);
    return () => window.clearTimeout(timeout);
  }, [message]);
  return [message, set] as const;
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

function LiveStatus({ delayed, checkedAt, refresh, tvHref, board }: {
  delayed: boolean; checkedAt: number | null; refresh?: () => void; tvHref?: string; board: PublicBoard | null;
}) {
  const p = useT().publicBoard;
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const time = checkedAt ? new Date(checkedAt).toLocaleTimeString(locale === 'fil' ? 'fil-PH' : 'en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }) : null;
  const text = delayed ? p.delayed : time ? p.live(time) : p.waiting;
  const metadata = <><span role="status" className={cn(delayed && 'text-danger')}>{text}</span>{board && <> · <StageLine board={board} /></>}</>;
  return <div data-live-line className="matte-metadata">
    {refresh
      ? <button type="button" aria-expanded={open} aria-label={`${text}. ${p.statusDetails}`} onClick={() => setOpen(!open)} className="matte-update-button touch-target">{metadata}</button>
      : <p className="truncate">{metadata}</p>}
    {board && <StageLine board={board} progress />}
    {open && refresh && <div className="flex flex-col gap-2 rounded-card bg-surface p-3 text-footnote">
      <p>{p.polling}</p><p>{p.checked} {time ?? '–'}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={refresh}>{p.refresh}</Button>
        {tvHref && <Button variant="ghost" size="sm" href={tvHref}>{p.tv}</Button>}
      </div>
    </div>}
  </div>;
}

/** The current view and page: ink on the selected fill (v22). */
/** The selected view: ink on the selected fill (D48). Keyed on aria-pressed so it outranks the ghost button's bg-transparent (cn does not merge classes). */
const selected = 'aria-pressed:bg-selected aria-pressed:text-ink aria-pressed:hover:bg-selected';

/** Keys the TV reacts to (a remote or a keyboard), unless a form field has focus. */
const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** Activity that brings the TV's controls back (TP2): a pointer, a touch, the wheel, or any key (a remote's arrows and OK). */
const WAKE_EVENTS = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown'] as const;
const inChrome = (target: EventTarget | null) => target instanceof Element && !!target.closest('[data-tv-chrome]');

/** Hide the TV controls inside their reserved zone. Keyboard focus and hover keep them visible. */
function useAutoHideControls(board: RefObject<HTMLElement | null>, modalOpen: boolean): boolean {
  const auto = useRef<AutoHide | null>(null);
  // The CSS uses the attribute. Reduced-motion ticker paging also needs the current state.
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
  useEffect(() => { auto.current?.hold('error', modalOpen); }, [modalOpen]);
  return visible;
}

/** The TV keeps its view while calls appear in the reserved header. */
function TvBoard({ board, delayed, checkedAt, link, qr, back }: BoardProps & { link?: string; qr?: string | null }) {
  const p = useT().publicBoard;
  const zoom = useSyncExternalStore(subscribeResize, readZoom, () => 1);
  const [index, setIndex] = useState(0);
  const [full, setFull] = useState(false);
  const [follow, setFollow] = useState(false);
  const [tickerPaused, setTickerPaused] = useState(false);
  const [toast, notify] = useBoardToast();
  const mainRef = useRef<HTMLElement | null>(null);
  const controlsShown = useAutoHideControls(mainRef, follow);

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
  const pages = board ? tvPages(board, poolsPerPage) : [];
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
    setIndex(Math.max(0, tvPages(board, fewer).findIndex(x => x.view === 'pools' && x.items.includes(first))));
  }, [board, shownPools, poolsPerPage]);
  const ofView = page ? pages.map((x, i) => [x, i] as const).filter(([x]) => x.view === page.view).map(([, i]) => i) : [];
  const count = pages.length;

  const poolStart = pages.findIndex(x => x.view === 'pools');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target) || !count || follow) return;
      if (e.key === 'ArrowRight') setIndex(i => (Math.min(i, count - 1) + 1) % count);
      else if (e.key === 'ArrowLeft') setIndex(i => (Math.min(i, count - 1) - 1 + count) % count);
      else if (e.key === 'Home' || e.key === '1') setIndex(0);
      else if (e.key === '2' && poolStart >= 0) setIndex(poolStart);
      else if (e.key.toLowerCase() === 'f' && !e.repeat) void fullscreen(p.fullscreenError, notify);
      else if (e.key === ' ' && page?.view !== 'bracket' && !(e.target instanceof Element && e.target.closest('button, a'))) {
        if (!e.repeat) setTickerPaused(value => !value);
      }
      else return;
      e.preventDefault();
    };
    const syncFullscreen = () => setFull(!!document.fullscreenElement);
    syncFullscreen();
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', syncFullscreen); };
  }, [count, follow, notify, p.fullscreenError, page?.view, poolStart]);
  const jump = (v: TvView) => { const i = pages.findIndex(x => x.view === v); if (i >= 0) setIndex(i); };
  const viewName: Record<TvView, string> = { courts: p.courts, pools: p.pools, bracket: p.bracket };
  const pageNumber = ofView.indexOf(current) + 1;
  const fullscreenLabel = full ? p.exitFullscreen : p.fullscreen;

  return (
    <main ref={mainRef} className="matte-board tv-board flex flex-col overflow-hidden bg-page text-title3 text-ink [overflow-wrap:anywhere]" data-view={page?.view ?? 'none'}
      style={{ zoom, height: `calc(100dvh / ${zoom})` }}>
      <header className="matte-tv-header">
        <div className="matte-header-title">
          {back && board && <nav aria-label={p.adminBar}><BoardBack back={back} name={board.event.name} /></nav>}
          <h1 className="truncate text-large-title" title={board?.event.name}>{board?.event.name ?? p.title}</h1>
          <LiveStatus delayed={delayed} checkedAt={checkedAt} board={board} />
        </div>
        <div className="matte-header-nav">
          <nav aria-label={p.tvControls} data-tv-chrome data-tv-glass data-matte-glass className="matte-nav">
            {TV_VIEWS.filter(v => pages.some(x => x.view === v)).map(v => (
              <Button key={v} size="sm" variant="ghost" className={cn(page?.view === v && selected)}
                aria-pressed={page?.view === v} onClick={() => jump(v)}>{viewName[v]}</Button>
            ))}
            <span aria-hidden className="matte-divider" />
            {board && link && <MatteIconButton label={p.follow} expanded={follow} onClick={() => setFollow(true)}><QrIcon className="size-5" /></MatteIconButton>}
            <MatteIconButton label={fullscreenLabel} onClick={() => void fullscreen(p.fullscreenError, notify)}><FullscreenIcon full={full} /></MatteIconButton>
          {ofView.length > 1 && <div data-tv-pager data-tv-chrome className="matte-pager">
            <MatteIconButton label={p.previous} disabled={pageNumber <= 1} onClick={() => { if (pageNumber > 1) setIndex(ofView[pageNumber - 2]); }}><ChevronLeftIcon className="size-4" /></MatteIconButton>
            <p className="text-footnote font-semibold tabular-nums" data-testid="tv-page">{p.viewPage(viewName[page!.view], pageNumber, ofView.length)}</p>
            <MatteIconButton label={p.next} disabled={pageNumber >= ofView.length} onClick={() => { if (pageNumber < ofView.length) setIndex(ofView[pageNumber]); }}><ChevronRightIcon className="size-4" /></MatteIconButton>
          </div>}
          </nav>
        </div>
        <div className="matte-header-status">
          {calling.length > 0 ? <CallingMarker courts={calling} /> : board && <Champion board={board} tv />}
          {board?.qualification_pending && <p className="truncate text-footnote text-danger">{p.review}</p>}
        </div>
        <div aria-live="polite" aria-atomic="true" className={cn('pointer-events-none absolute inset-0 z-10', showing && 'bg-page')}>
          {board && showing && <NowCalling key={calls.group} board={board} calls={calls.shown} />}
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 min-w-0 flex-1">
          {!board ? <Unavailable /> : <>
            {page?.view === 'courts' && <CourtsPage board={board} items={page.items} zoom={zoom} />}
            {page?.view === 'pools' && (
              <div className="flex h-full min-h-0 flex-col gap-4">
                <div className="matte-pools-layout grid min-h-0 flex-1 gap-4">
                  <LiveCourts board={board} />
                  <div ref={poolsGrid} data-pools-per-page={poolsPerPage}
                    className={cn('grid min-h-0 gap-4', page.items.length > 1 ? 'grid-cols-2' : 'grid-cols-1', page.items.length > 2 ? 'grid-rows-2' : 'grid-rows-1')}>
                    {page.items.map(n => <PoolTable key={n} board={board} number={n} tv />)}
                  </div>
                </div>
              </div>
            )}
            {page?.view === 'bracket' && <BracketView board={board} tv nodes={page.nodes} />}
            {!page && <p className="rounded-card bg-surface p-4 text-muted">{p.empty}</p>}
          </>}
        </div>
      </div>

      <footer className="matte-tv-footer text-secondary">
        {board && page?.view !== 'bracket' && <ComingUp board={board} paused={tickerPaused || follow} controlsShown={controlsShown} />}
        {board && page?.view === 'pools' && <p className="shrink-0 text-footnote"><AdvanceLine board={board} /></p>}
      </footer>
      {toast && !follow && <p role="status" data-matte-glass className="matte-toast">{toast}</p>}
      {board && follow && link && <FollowDialog link={link} qr={qr ?? null} toast={toast} onClose={() => { setFollow(false); notify(''); }} notify={notify} />}
    </main>
  );
}

/** A page of up to eight courts. Each free court shows its next suggested match. */
function CourtsPage({ board, items, zoom }: { board: PublicBoard; items: number[]; zoom: number }) {
  const next = nextHere(board, courtList(board));
  const density = courtDensity(items.length);
  return <div className={cn('matte-courts-grid grid h-full', density === 'full' ? 'gap-4' : 'gap-3', courtGrid(items.length))}>{items.map(n => <TvCourt key={n} board={board} court={n} next={next.get(n)} density={density} zoom={zoom} />)}</div>;
}

async function fullscreen(error: string, notify: (message: string) => void) {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { notify(error); }
}

function FullscreenIcon({ full }: { full: boolean }) {
  return <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d={full ? 'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5' : 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5'} />
  </svg>;
}
