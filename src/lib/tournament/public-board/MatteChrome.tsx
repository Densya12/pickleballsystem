'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { CloseIcon } from '@/components/ui/icons';
import { useT } from '@/lib/i18n/client';
import { CardName, courtList, useNames } from './views';
import { LATER_SET_SECONDS, laterQueue, laterSets } from './tv-model';
import { keepSuffix } from './names';
import type { PublicBoard } from './types';

const REDUCED = '(prefers-reduced-motion: reduce)';
// Layout pixels before TV_BASE scaling. At 1080p, 40 layout px/s is 60 screen px/s.
const TICKER_PX_PER_SECOND = 40;
const noMotion = () => window.matchMedia?.(REDUCED).matches ?? true;
function subscribeMotion(callback: () => void) {
  const query = window.matchMedia?.(REDUCED);
  query?.addEventListener('change', callback);
  return () => query?.removeEventListener('change', callback);
}

export function ComingUp({ board, paused, controlsShown }: { board: PublicBoard; paused: boolean; controlsShown: boolean }) {
  const p = useT().publicBoard;
  const { name, cardName } = useNames(board);
  const queue = laterQueue(board, courtList(board));
  const sets = laterSets(queue);
  const reduced = useSyncExternalStore(subscribeMotion, noMotion, () => true);
  const [hover, setHover] = useState(false);
  const [index, setIndex] = useState(0);
  const [geometry, setGeometry] = useState({ repeat: 1, distance: 0 });
  const windowRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLOListElement>(null);
  // Keep the existing paging behavior for reduced-motion sets.
  const frozen = paused || hover || (reduced && controlsShown);
  const count = sets.length;
  useEffect(() => {
    if (!reduced || frozen || count < 2) return;
    const timer = setInterval(() => setIndex(i => (i + 1) % count), LATER_SET_SECONDS * 1000);
    return () => clearInterval(timer);
  }, [reduced, frozen, count]);
  useEffect(() => {
    const window = windowRef.current, group = groupRef.current;
    if (!window || !group || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      // offsetWidth is measured in layout pixels.
      const width = group.offsetWidth;
      const repeat = width ? Math.max(1, Math.ceil(window.clientWidth / width)) : 1;
      setGeometry({ repeat, distance: width * repeat });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(group);
    observer.observe(window);
    return () => observer.disconnect();
  }, [reduced, count]);
  if (!count) return null;
  const at = index % count;
  const teams = (a: string, b: string, get: (ref: string) => string) => `${keepSuffix(get(a))} ${p.versus} ${keepSuffix(get(b))}`;
  const list = (items: typeof queue, copy?: number) => (
    <ol key={copy} ref={copy === 0 ? groupRef : undefined} aria-hidden={copy ? true : undefined}
      className={copy === undefined ? 'matte-ticker-sets' : 'matte-ticker-group'} data-later-set={copy === undefined ? at + 1 : undefined}>
      {items.map(m => <li key={m.ref} data-later-item={copy ? undefined : ''}>
        <p><CardName full={teams(m.a, m.b, name)} short={teams(m.a, m.b, cardName)} /></p>
        <span className="sr-only">{p.waitingCourt}</span>
      </li>)}
    </ol>
  );
  return (
    <div role="group" aria-label={p.upcoming} data-later data-matte-glass data-paused={frozen}
      className="matte-ticker" onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}>
      <h2>{p.upcoming}</h2>
      {reduced ? list(sets[at]) : <div ref={windowRef} className="matte-ticker-window">
        <div data-marquee className="matte-ticker-track"
          style={{ animationDuration: geometry.distance ? `${geometry.distance / TICKER_PX_PER_SECOND}s` : undefined, animationPlayState: frozen || !geometry.distance ? 'paused' : 'running' }}>
          {Array.from({ length: geometry.repeat * 2 }, (_, i) => list(queue, i))}
        </div>
      </div>}
      {reduced && count > 1 && <p data-later-page className="shrink-0 text-footnote font-semibold tabular-nums">
        <span aria-hidden>{at + 1}/{count}</span><span className="sr-only">{p.laterSet(at + 1, count)}</span>
      </p>}
    </div>
  );
}

export function MatteIconButton({ label, children, onClick, expanded, disabled }: {
  label: string; children: ReactNode; onClick: () => void; expanded?: boolean; disabled?: boolean;
}) {
  return <button type="button" className="matte-icon touch-target" aria-label={label} title={label}
    disabled={disabled} aria-haspopup={expanded === undefined ? undefined : 'dialog'} aria-expanded={expanded}
    onClick={e => {
      if (expanded === false) e.currentTarget.focus();
      onClick();
    }}>{children}</button>;
}

export function FollowDialog({ link, qr, onClose, notify, toast }: {
  link: string; qr: string | null; toast: string; onClose: () => void; notify: (message: string) => void;
}) {
  const p = useT().publicBoard;
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  async function copy() {
    try { await navigator.clipboard.writeText(link); notify(p.linkCopied); }
    catch { notify(p.copyFailed); }
  }
  return <dialog ref={ref} aria-labelledby="matte-follow-title" data-matte-glass className="matte-dialog"
    onCancel={e => { e.preventDefault(); onClose(); }}
    onKeyDown={e => {
      if (e.key !== 'Tab') return;
      const actions = e.currentTarget.querySelectorAll<HTMLElement>('button, a[href]');
      const first = actions[0], last = actions[actions.length - 1];
      const edge = e.shiftKey ? first : last;
      if (e.target === edge) { e.preventDefault(); (e.shiftKey ? last : first)?.focus(); }
    }}
    onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="grid gap-4 p-5 text-center">
      <div className="flex items-center justify-between gap-2">
        <h2 id="matte-follow-title" className="text-title2">{p.follow}</h2>
        <MatteIconButton label={p.close} onClick={onClose}><CloseIcon className="size-5" /></MatteIconButton>
      </div>
      <p className="text-body">{p.followLine}</p>
      {qr && <div role="img" aria-label={p.qr} className="matte-dialog-qr"><div aria-hidden="true" dangerouslySetInnerHTML={{ __html: qr }} /></div>}
      <div className="matte-link-row">
        <a href={link} className="min-w-0 break-all text-subhead underline">{link}</a>
        <button type="button" className="touch-target shrink-0 rounded-full bg-chip px-3 text-subhead font-semibold" onClick={copy}>{p.copyLink}</button>
      </div>
      <div role="status" className="min-h-5">{toast && <p data-matte-glass className="matte-dialog-toast">{toast}</p>}</div>
    </div>
  </dialog>;
}
