"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button, Card, EmptyState, Input, ListGroup, Notice, Section } from "@/components/ui";
import { useLocale, useT } from "@/lib/i18n/client";
import { isNetworkError } from "@/lib/outbox/rules";
import { formatDate } from "@/lib/session/time";
import {
  addToAllowlistAction,
  createInviteLinkAction,
  removeFromAllowlistAction,
  revokeInviteLinkAction,
  type AdminResult,
} from "./actions";

export type AdminLink = {
  id: string;
  url: string;
  note: string | null;
  createdAt: string;
  expiresAt: string;
  status: "unused" | "used" | "expired" | "revoked";
  usedEmail: string | null;
};
export type AdminOrganizer = { email: string; note: string | null; addedAt: string };

const NOTE_MAX = 60;
// A 48px tap area on compact buttons (D32).
const tap = "after:min-h-12 after:min-w-12";

/** D32: New invite link · Invite links · Organizers (the allowlist). */
export function AdminView({ links, organizers }: { links: AdminLink[]; organizers: AdminOrganizer[] }) {
  const t = useT();
  const locale = useLocale();
  const date = (iso: string) => formatDate(new Date(iso), locale);
  const [pending, startTransition] = useTransition();
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newLink, setNewLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  function run(action: () => Promise<AdminResult & { link?: { url: string; expiresAt: string } }>, onDone?: () => void) {
    setBanner(null);
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.error) {
          setError(result.error);
          return;
        }
        if (result.banner) setBanner(result.banner);
        if (result.link) setNewLink(result.link);
        onDone?.();
      } catch (caught) {
        if (!isNetworkError(caught)) throw caught;
        setError(t.live.onlineOnly);
      }
    });
  }

  async function copy(key: string, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(key);
      setBanner(t.admin.linkCopied);
    } catch {
      setError(t.common.copyFailed);
    }
  }

  function createLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = String(new FormData(event.currentTarget).get("note") ?? "");
    if ([...note.trim()].length > NOTE_MAX) {
      setError(t.admin.invalidNote);
      return;
    }
    const form = event.currentTarget;
    run(() => createInviteLinkAction(note), () => form.reset());
  }

  function addEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const form = event.currentTarget;
    run(() => addToAllowlistAction(String(data.get("email") ?? ""), String(data.get("note") ?? "")), () => form.reset());
  }

  const statusText = (link: AdminLink) =>
    link.status === "used"
      ? t.admin.statusUsed(link.usedEmail ?? "")
      : link.status === "expired"
        ? t.admin.statusExpired
        : link.status === "revoked"
          ? t.admin.statusRevoked
          : t.admin.statusUnused;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 empty:hidden" aria-live="polite">
        {error && <Notice kind="error">{error}</Notice>}
        {banner && <Notice kind="success">{banner}</Notice>}
      </div>

      <Section id="new-link" label={t.admin.newLinkTitle}>
        <Card className="flex flex-col gap-3">
          <form onSubmit={createLink} noValidate className="flex flex-col gap-3">
            <Input label={t.admin.note} labelNote={t.common.optional} name="note" maxLength={NOTE_MAX} hint={t.admin.noteHint} autoComplete="off" />
            <Button type="submit" size="md" disabled={pending}>
              {pending ? t.admin.creating : t.admin.createLink}
            </Button>
          </form>
          {newLink && (
            <div className="flex flex-col gap-2 rounded-control bg-info p-3" data-testid="new-link">
              <p className="text-footnote text-muted">{t.admin.linkReady}</p>
              <p className="font-medium break-all">{newLink.url}</p>
              <div className="flex items-center justify-between gap-3">
                <p className="text-footnote text-muted">{t.admin.expires(date(newLink.expiresAt))}</p>
                <Button variant="outline" size="sm" className={tap} onClick={() => void copy("new", newLink.url)}>
                  {copied === "new" ? t.common.copied : t.common.copy}
                </Button>
              </div>
            </div>
          )}
        </Card>
      </Section>

      <Section id="links" label={t.admin.linksTitle}>
        {links.length === 0 ? (
          <EmptyState>{t.admin.noLinks}</EmptyState>
        ) : (
          <ListGroup>
            {links.map((link) => {
              const note = link.note ?? t.admin.noNote;
              return (
                <li key={link.id} className="flex flex-col gap-2 px-4 py-3" data-link-status={link.status} aria-label={note}>
                  <div className="flex flex-col">
                    <span className="font-medium [overflow-wrap:anywhere]">{note}</span>
                    <span className="text-footnote text-muted">
                      {t.admin.created(date(link.createdAt))} · {link.status === "unused" ? t.admin.expires(date(link.expiresAt)) : statusText(link)}
                    </span>
                    {link.status === "unused" && <span className="text-footnote font-medium text-secondary">{statusText(link)}</span>}
                  </div>
                  {link.status === "unused" && (
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" className={tap} aria-label={t.admin.copyLink(note)} onClick={() => void copy(link.id, link.url)}>
                        {copied === link.id ? t.common.copied : t.common.copy}
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        className={tap}
                        disabled={pending}
                        aria-label={t.admin.revokeLink(note)}
                        onClick={() => run(() => revokeInviteLinkAction(link.id))}
                      >
                        {t.admin.revoke}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ListGroup>
        )}
      </Section>

      <Section id="organizers" label={t.admin.organizersTitle}>
        <p className="mx-1 -mt-0.5 mb-2 text-footnote text-muted">{t.admin.organizersHint}</p>
        <Card className="mb-3 flex flex-col gap-3">
          <form onSubmit={addEmail} noValidate className="flex flex-col gap-3">
            <Input label={t.admin.email} name="email" type="email" inputMode="email" autoComplete="off" required />
            <Input label={t.admin.note} labelNote={t.common.optional} name="note" maxLength={NOTE_MAX} autoComplete="off" />
            <Button type="submit" size="md" variant="outline" disabled={pending}>
              {pending ? t.admin.adding : t.admin.addEmail}
            </Button>
          </form>
        </Card>
        {organizers.length === 0 ? (
          <EmptyState>{t.admin.noOrganizers}</EmptyState>
        ) : (
          <ListGroup>
            {organizers.map((o) => (
              <li key={o.email} className="flex flex-col gap-2 px-4 py-3" aria-label={o.email}>
                <div className="flex items-center gap-3">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium [overflow-wrap:anywhere]">{o.email}</span>
                    <span className="text-footnote text-muted">
                      {[o.note, t.admin.added(date(o.addedAt))].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                  {removing !== o.email && (
                    <Button variant="ghost" size="sm" className={`shrink-0 text-danger ${tap}`} aria-label={t.admin.removeLabel(o.email)} onClick={() => setRemoving(o.email)}>
                      {t.admin.remove}
                    </Button>
                  )}
                </div>
                {removing === o.email && (
                  <div role="group" aria-label={t.admin.removeQuestion(o.email)} className="flex flex-col gap-2 rounded-control bg-info p-3">
                    <p className="font-medium [overflow-wrap:anywhere]">{t.admin.removeQuestion(o.email)}</p>
                    <p className="text-footnote text-secondary">{t.admin.removeWarning}</p>
                    <div className="flex gap-2">
                      <Button variant="ghost" size="md" className="flex-1" disabled={pending} onClick={() => setRemoving(null)}>
                        {t.common.cancel}
                      </Button>
                      <Button
                        variant="danger-outline"
                        size="md"
                        className="flex-1"
                        disabled={pending}
                        onClick={() => run(() => removeFromAllowlistAction(o.email), () => setRemoving(null))}
                      >
                        {t.admin.yesRemove}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ListGroup>
        )}
      </Section>
    </div>
  );
}
