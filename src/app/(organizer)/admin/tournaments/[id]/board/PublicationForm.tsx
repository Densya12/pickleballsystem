'use client';
import { useId, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { BottomSheet, Button, ListGroup, Notice, RadioGroup, RowText, SavedToast, Section, Toggle } from '@/components/ui';
import { ChevronDownUpIcon, ExternalIcon } from '@/components/ui/icons';
import { useT } from '@/lib/i18n/client';
import type { Locale } from '@/lib/i18n/locale';
import { cn } from '@/lib/cn';
import type { Theme } from '@/lib/theme/theme';
import { saveBoardDisplay, savePublication } from './actions';

const actionRow = 'flex min-h-13 w-full items-center gap-3 px-4 py-2.5 text-left text-tint hover:bg-info focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus';

/**
 * Screen 11, Public board settings (v22-9, D48). Published (switch) with its
 * footnote. Display: Language (pop-up), Theme (Light · Dark radio group, UD-11)
 * and Player names (switch; turning them on still needs the players' consent,
 * which the RPC also checks). Share, once published: Copy link, Show QR code
 * (a sheet) and Open TV view ↗. No phone preview (backlog 5). Every change saves
 * at once; the revision is shared with the board's other settings, so a stale
 * screen can't overwrite a newer change.
 */
export function PublicationForm({ id, revision, enabled, showPlayers, url, qr, locale, theme }: {
  id: string; revision: number; enabled: boolean; showPlayers: boolean; url: string | null; qr: string | null; locale: Locale; theme: Theme;
}) {
  const t = useT(), p = t.publicBoard;
  const router = useRouter();
  const uid = useId();
  const [on, setOn] = useState(enabled);
  const [names, setNames] = useState(showPlayers);
  const [lang, setLang] = useState(locale);
  const [look, setLook] = useState(theme);
  const [consent, setConsent] = useState(false);
  const [tried, setTried] = useState(false);
  const [saving, setPending] = useState(false);
  // Every save sends the revision it read; the next one only arrives with the refresh. Until then
  // the controls stay disabled, or a quick second change (Language, then Theme) would be rejected as stale.
  const [refreshing, startRefresh] = useTransition();
  const pending = saving || refreshing;
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [qrOpen, setQrOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  // A newer saved revision (after a save or another screen) resets the controls to what is saved.
  const [seen, setSeen] = useState(revision);
  if (seen !== revision) {
    setSeen(revision); setOn(enabled); setNames(showPlayers); setLang(locale); setLook(theme); setConsent(false); setTried(false);
  }
  const reset = () => { setOn(enabled); setNames(showPlayers); setLang(locale); setLook(theme); };

  async function run(action: () => Promise<{ ok: boolean }>, text: string) {
    setPending(true); setError(false);
    try {
      const result = await action();
      if (!result.ok) { setError(true); reset(); return; }
      setToast((x) => ({ text, key: (x?.key ?? 0) + 1 }));
      startRefresh(() => router.refresh());
    } catch { setError(true); reset(); }
    finally { setPending(false); }
  }
  const save = (nextOn: boolean, nextNames: boolean, confirm: boolean, text: string) =>
    run(() => savePublication(id, revision, nextOn, nextNames, confirm), text);
  function changeDisplay(nextLang: Locale, nextLook: Theme) {
    setLang(nextLang); setLook(nextLook);
    void run(() => saveBoardDisplay(id, revision, nextLang, nextLook), p.displayToast);
  }
  function namesChanged(next: boolean) {
    setNames(next); setConsent(false); setTried(false);
    // Turning names off saves at once; turning them on waits for the confirmation below.
    if (!next && showPlayers) void save(on, false, false, p.namesOffToast);
  }
  function submitNames(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!consent) return;
    void save(on, true, true, p.namesOnToast);
  }
  async function copy() {
    if (!url) return;
    try { await navigator.clipboard.writeText(url); setCopied('copied'); } catch { setCopied('failed'); }
  }
  const askConsent = names && !showPlayers;
  const tvUrl = url ? `${url}/tv?desk=${id}` : null;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col">
        <ListGroup>
          <li className="px-4">
            <Toggle label={p.publishedLabel} checked={on} disabled={pending}
              onCheckedChange={(next) => { setOn(next); void save(next, showPlayers, false, next ? p.publishedToast : p.unpublishedToast); }} />
          </li>
        </ListGroup>
        <p className="mx-4 mt-1.5 text-footnote text-muted">{p.publishHint}</p>
      </div>

      <Section id={`${uid}-display`} label={p.display} footer={p.displayFooter}>
        <ListGroup>
          <li className="flex min-h-13 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2">
            <label htmlFor={`${uid}-language`} className="text-body">{p.language}</label>
            {/* A pop-up button: the native list on every phone. */}
            <span className="relative inline-flex max-w-full items-center">
              <select id={`${uid}-language`} value={lang} disabled={pending} onChange={(e) => changeDisplay(e.target.value as Locale, look)}
                className="min-h-11 max-w-full appearance-none rounded-control bg-transparent pr-7 pl-2 text-right text-body text-secondary focus-visible:outline-3 focus-visible:outline-focus disabled:opacity-60">
                <option value="en">{t.settings.english}</option>
                <option value="fil">{t.settings.taglish}</option>
              </select>
              <ChevronDownUpIcon className="pointer-events-none absolute right-1 size-4 text-tint" />
            </span>
          </li>
          <li className="flex min-h-13 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2">
            <span aria-hidden="true" className="text-body">{p.theme}</span>
            <RadioGroup legend={p.theme} legendHidden name={`${uid}-theme`} look="segmented" className="w-48 max-w-full" disabled={pending}
              value={look} onValueChange={(next) => changeDisplay(lang, next)}
              options={[{ value: 'light', label: t.appearance.light }, { value: 'dark', label: t.appearance.dark }]} />
          </li>
          <li className="px-4">
            <Toggle label={p.namesRow} description={p.namesHint} checked={names} disabled={pending} onCheckedChange={namesChanged} />
          </li>
        </ListGroup>
        {askConsent && (
          <form noValidate onSubmit={submitNames} className="mt-3 flex flex-col gap-3 rounded-group bg-surface p-4">
            <label className="flex min-h-11 items-start gap-3">
              <input type="checkbox" className="mt-1 size-5 shrink-0 accent-ink" checked={consent} aria-invalid={tried && !consent ? true : undefined}
                aria-describedby={tried && !consent ? `${uid}-consent` : undefined} onChange={(e) => setConsent(e.target.checked)} />
              <span>{p.consent}</span>
            </label>
            {tried && !consent && <p id={`${uid}-consent`} className="text-footnote font-medium text-danger">{p.consentRequired}</p>}
            <Button type="submit" variant="outline" size="md" className="self-start" disabled={pending}>{p.saveNames}</Button>
          </form>
        )}
      </Section>
      {error && <Notice kind="error">{p.error}</Notice>}

      {enabled && url && tvUrl && (
        <Section id={`${uid}-share`} label={p.share} footer={p.shareFooter}>
          <ListGroup>
            <li>
              <button type="button" className={actionRow} onClick={() => void copy()}>
                <span className="flex min-w-0 flex-1 flex-col">
                  <RowText title={p.copyLink} detail={<span className="break-all">{url}</span>} />
                </span>
                {copied === 'copied' && <span role="status" className="shrink-0 text-subhead text-success">{t.common.copied}</span>}
              </button>
            </li>
            {qr && (
              <li>
                <button type="button" className={actionRow} onClick={() => setQrOpen(true)}>{p.showQr}</button>
              </li>
            )}
            <li>
              <a href={tvUrl} target="_blank" rel="noopener noreferrer" className={cn(actionRow, 'justify-between')}>
                <span>{p.openTv}<span className="sr-only"> {p.newTab}</span></span>
                <ExternalIcon className="size-4 shrink-0" />
              </a>
            </li>
          </ListGroup>
          {copied === 'failed' && <p role="alert" className="mt-2 text-footnote text-danger">{t.common.copyFailed}</p>}
        </Section>
      )}
      {qr && url && (
        <BottomSheet open={qrOpen} onClose={() => setQrOpen(false)} title={p.qrTitle} subtitle={p.scan}>
          <div className="flex flex-col items-center gap-3 pb-2">
            <div role="img" aria-label={p.qr} className="w-full max-w-72 rounded-card bg-qr p-4 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="text-center text-footnote break-all text-secondary">{url}</p>
          </div>
        </BottomSheet>
      )}
      <SavedToast message={toast?.text ?? ''} showKey={toast?.key ?? null} />
    </div>
  );
}
