'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button, CopyButton, Notice, SavedToast, Section, Toggle } from '@/components/ui';
import { useT } from '@/lib/i18n/client';
import { savePublication } from './actions';

/**
 * T7 step 14 (D46, PD-15): the board page. The Publish switch saves at once;
 * player names need the same confirmation as before (the RPC still refuses
 * names without it), asked for by the box after Save is pressed. Once
 * published: a big QR, Copy link, Open phone board, Open TV display and a
 * small live preview.
 */
export function PublicationForm({ id, revision, enabled, showPlayers, url, qr }: {
  id: string; revision: number; enabled: boolean; showPlayers: boolean; url: string | null; qr: string | null;
}) {
  const p = useT().publicBoard;
  const router = useRouter();
  const [on, setOn] = useState(enabled);
  const [names, setNames] = useState(showPlayers);
  const [consent, setConsent] = useState(false);
  const [tried, setTried] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  // A newer saved revision (after a save or another screen) resets the switches to what is saved.
  const [seen, setSeen] = useState(revision);
  if (seen !== revision) {
    setSeen(revision); setOn(enabled); setNames(showPlayers); setConsent(false); setTried(false);
  }

  async function save(nextOn: boolean, nextNames: boolean, confirm: boolean, text: string) {
    setPending(true); setError(false);
    try {
      const result = await savePublication(id, revision, nextOn, nextNames, confirm);
      if (!result.ok) { setError(true); setOn(enabled); return; }
      setToast((t) => ({ text, key: (t?.key ?? 0) + 1 }));
      router.refresh();
    } catch { setError(true); setOn(enabled); }
    finally { setPending(false); }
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
  const askConsent = names && !showPlayers;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <div className="overflow-hidden rounded-group bg-surface">
          <Toggle className="px-4" label={p.publishLabel} description={p.publishHint} checked={on} disabled={pending}
            onCheckedChange={(next) => { setOn(next); void save(next, showPlayers, false, next ? p.publishedToast : p.unpublishedToast); }} />
          <div className="mx-4 border-t border-hairline" />
          <Toggle className="px-4" label={p.namesLabel} description={p.namesHint} checked={names} disabled={pending} onCheckedChange={namesChanged} />
        </div>
        {askConsent && (
          <form noValidate onSubmit={submitNames} className="flex flex-col gap-3 rounded-group bg-surface p-4">
            <label className="flex min-h-11 items-start gap-3">
              <input type="checkbox" className="mt-1 size-5 shrink-0 accent-ink" checked={consent} aria-invalid={tried && !consent ? true : undefined}
                aria-describedby={tried && !consent ? `${id}-consent` : undefined} onChange={(e) => setConsent(e.target.checked)} />
              <span>{p.consent}</span>
            </label>
            {tried && !consent && <p id={`${id}-consent`} className="text-footnote font-medium text-danger">{p.consentRequired}</p>}
            <Button type="submit" variant="outline" size="md" className="self-start" disabled={pending}>{p.saveNames}</Button>
          </form>
        )}
        {error && <Notice kind="error">{p.error}</Notice>}
      </div>

      {enabled && url && (
        <Section id="share" label={p.share}>
          <div className="flex flex-col gap-4">
            {qr && <div role="img" aria-label={p.qr} className="mx-auto w-full max-w-72 rounded-card bg-qr p-4 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />}
            <div className="flex items-center gap-2 rounded-group bg-surface px-4 py-3">
              <p className="min-w-0 flex-1 text-footnote break-all">{url}</p>
              <CopyButton text={url} label={p.copyLink} />
            </div>
            <Button href={url} size="lg" fullWidth>{p.phone}</Button>
            <Button href={`${url}/tv`} variant="outline" size="md" fullWidth>{p.tv}</Button>
            <figure className="flex flex-col items-center gap-2">
              <iframe src={url} title={p.previewTitle} loading="lazy" className="h-[480px] w-[300px] rounded-card border border-hairline bg-page" />
              <figcaption className="text-footnote text-muted">{p.previewTitle}</figcaption>
            </figure>
          </div>
        </Section>
      )}
      <SavedToast message={toast?.text ?? ''} showKey={toast?.key ?? null} />
    </div>
  );
}
