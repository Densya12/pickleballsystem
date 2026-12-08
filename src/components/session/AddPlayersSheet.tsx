"use client";

import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { BottomSheet, Button, ListGroup } from "@/components/ui";
import { ChevronRightIcon, QrIcon, UserPlusIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";

/**
 * D36: the center "+" in the session tab bar opens this sheet: Walk-in (add
 * someone by name) or Show QR (players check in on their own phone), and
 * Cancel. The native dialog moves focus in, closes on Escape and returns
 * focus to the +. On desktop (D39) it is a centered dialog, opened from the
 * sidebar's "+ Add players" or with the N key (said in the dialog).
 */
export function AddPlayersSheet({ open, onClose, sessionId }: { open: boolean; onClose: () => void; sessionId: string }) {
  const t = useT();
  useEffect(() => {
    if (!open) return;
    // Back can restore the previous document with its dialog still open.
    const closeRestoredSheet = (event: PageTransitionEvent) => {
      if (event.persisted) onClose();
    };
    window.addEventListener("pageshow", closeRestoredSheet);
    return () => window.removeEventListener("pageshow", closeRestoredSheet);
  }, [open, onClose]);

  return (
    <BottomSheet open={open} onClose={onClose} title={t.live.addPlayers}>
      <ListGroup>
        {/* Open Walk-in as a document so a live Queue refresh cannot replace its client-side transition. */}
        <Option href={`/s/${sessionId}/walk-in`} icon={<UserPlusIcon className="size-6" />} title={t.live.walkIn} line={t.live.addWalkInLine} />
        <Option href={`/s/${sessionId}/qr`} onNavigate={onClose} icon={<QrIcon className="size-6" />} title={t.live.showQr} line={t.live.addQrLine} />
      </ListGroup>
      <p className="hidden px-1 text-footnote text-muted lg:block" data-testid="add-shortcut">
        {t.live.addShortcut}
      </p>
      <Button variant="ghost" size="md" fullWidth onClick={onClose}>
        {t.common.cancel}
      </Button>
    </BottomSheet>
  );
}

function Option({ href, onNavigate, icon, title, line }: { href: string; onNavigate?: () => void; icon: ReactNode; title: string; line: string }) {
  const attributes = {
    href,
    // Offline, the guard names the tap by this ("Needs signal to open Walk-in").
    "data-nav-label": title,
    className: "flex min-h-[72px] items-center gap-3.5 px-4 py-3 hover:bg-info focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus",
  };
  const content = (
    <>
      <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-on-accent-soft">
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-headline font-semibold">{title}</span>
        <span className="text-footnote text-muted">{line}</span>
      </span>
      <ChevronRightIcon className="size-4 shrink-0 text-chevron" />
    </>
  );
  return (
    <li>
      {onNavigate
        ? <Link {...attributes} onNavigate={onNavigate}>{content}</Link>
        : <a {...attributes}>{content}</a>}
    </li>
  );
}
