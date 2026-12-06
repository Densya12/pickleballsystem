"use client";

import Link from "next/link";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { archiveSessionAction, unarchiveSessionAction } from "@/app/(organizer)/s/[id]/_lib/archive-actions";
import { CollapseRow } from "@/components/session/CollapseRow";
import { FeedbackBanner } from "@/components/session/FeedbackBanner";
import { FloatingToast } from "@/components/session/FloatingToast";
import { BottomSheet, Button, EmptyState, ListGroup, Notice } from "@/components/ui";
import { ArchiveIcon, MoreIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import {
  ARCHIVE_UNDO_MS,
  groupPastSessions,
  prefersReducedMotion,
  ROW_FADE_MS,
  type PastRow,
  type PendingMove,
} from "@/lib/session/archive";

import { RepeatSession } from "./HomeActions";
import { HomeSection } from "./HomeSection";

type Toast = { kind: "archived"; row: PastRow; deadline: number; ready: boolean } | { kind: "error"; text: string };

/**
 * Home › Recent sessions with a More (⋯) button per row to archive it (D35). The row
 * collapses, and a toast offers Undo and says where to find it later
 * (Settings › Archived sessions). Rows move at once; the server's list
 * follows after the action's refresh.
 */
export function HomePast({ past }: { past: PastRow[] }) {
  const t = useT();
  const [pending, addPending] = useOptimistic<Record<string, PendingMove>, { id: string; move: PendingMove }>(
    {},
    (state, { id, move }) => ({ ...state, [id]: move }),
  );
  const [busy, startTransition] = useTransition();
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  // Rows archived from this page, so Undo can bring one back at once.
  const [archivedHere, setArchivedHere] = useState<PastRow[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [menuFor, setMenuFor] = useState<PastRow | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastRef = useRef<HTMLDivElement>(null);
  const rows = groupPastSessions({ past, archived: archivedHere.filter((r) => !past.some((p) => p.id === r.id)), archivedCount: 0 }, pending).past;

  const stopLeaving = (id: string) =>
    setLeaving((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });

  function archive(row: PastRow) {
    setMenuFor(null);
    setLeaving((current) => new Set(current).add(row.id));
    setArchivedHere((current) => [...current.filter((r) => r.id !== row.id), { ...row, archivedAt: new Date().toISOString() }]);
    setToast({ kind: "archived", row, deadline: Date.now() + ARCHIVE_UNDO_MS, ready: false });
    const run = () =>
      startTransition(async () => {
        addPending({ id: row.id, move: "archive" });
        const result = await archiveSessionAction(row.id);
        stopLeaving(row.id);
        setToast((current) =>
          result.error
            ? { kind: "error", text: result.error }
            : current?.kind === "archived" && current.row.id === row.id
              ? { ...current, ready: true }
              : current,
        );
      });
    if (prefersReducedMotion()) run();
    else window.setTimeout(run, ROW_FADE_MS);
  }

  function undo(row: PastRow) {
    setToast(null);
    startTransition(async () => {
      addPending({ id: row.id, move: "restore" });
      const result = await unarchiveSessionAction(row.id);
      if (result.error) setToast({ kind: "error", text: result.error });
    });
  }

  // The toast goes away by itself: after its undo time (errors after the same time).
  useEffect(() => {
    if (!toast) return;
    const wait = toast.kind === "archived" ? Math.max(0, toast.deadline - Date.now()) : ARCHIVE_UNDO_MS;
    const timer = window.setTimeout(() => setToast(null), wait);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // The archived row's More button is gone: keyboard focus moves to the toast (and its Undo).
  const toastKey = toast?.kind === "archived" ? toast.row.id : null;
  useEffect(() => {
    if (toastKey) toastRef.current?.focus();
  }, [toastKey]);

  return (
    <>
      <HomeSection id="past" title={t.home.past} action={rows.length > 4 && (
        <button type="button" aria-expanded={showAll} aria-controls="past-list" onClick={() => setShowAll(!showAll)}
          className="min-h-[44px] max-w-[42%] rounded-button px-1 text-right text-subhead font-medium text-tint [overflow-wrap:anywhere] focus-visible:outline-3 focus-visible:outline-focus">
          {showAll ? t.home.showLess : t.home.seeAll}
        </button>
      )}>
        {rows.length > 0 ? (
          // data-busy: an archive or undo is on its way (tests wait for it before reloading).
          <ListGroup id="past-list" data-busy={busy || undefined}>
            {(showAll ? rows : rows.slice(0, 4)).map((row, index) => (
              <CollapseRow key={row.id} data-past-row={row.id} leaving={leaving.has(row.id)}>
                <div className="flex w-full flex-wrap items-center">
                  <Link
                    href={`/s/${row.id}`}
                    className="flex min-h-13 min-w-0 flex-1 basis-40 items-center gap-2 py-3 pl-4 hover:bg-info focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-medium [overflow-wrap:anywhere]">{row.name}</span>
                      <span className="text-footnote text-muted">{row.line}</span>
                    </span>
                    <span className="max-w-[40%] text-right text-subhead font-medium [overflow-wrap:anywhere]">{row.trailing}</span>
                  </Link>
                  {index === 0 && <div className="ml-2 py-1"><RepeatSession session={row} t={t} /></div>}
                  <button
                    type="button"
                    aria-label={t.archive.options(row.name)}
                    aria-haspopup="dialog"
                    onClick={() => setMenuFor(row)}
                    className="mx-1.5 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-secondary hover:bg-subtle focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus"
                  >
                    <MoreIcon className="size-5" />
                  </button>
                </div>
              </CollapseRow>
            ))}
          </ListGroup>
        ) : (
          <EmptyState>{t.home.noPast}</EmptyState>
        )}
      </HomeSection>

      <BottomSheet open={menuFor !== null} onClose={() => setMenuFor(null)} title={menuFor?.name ?? ""} subtitle={menuFor?.line}>
        {menuFor && (
          <div className="flex flex-col gap-2">
            <Button variant="secondary" size="md" fullWidth onClick={() => archive(menuFor)}>
              <ArchiveIcon className="size-[18px]" />
              {t.archive.archive}
            </Button>
            <p className="px-1 text-footnote text-muted" data-testid="archive-note">
              {t.archive.archiveHint} {t.archive.findLater}
            </p>
            <Button variant="ghost" size="md" fullWidth onClick={() => setMenuFor(null)}>
              {t.common.cancel}
            </Button>
          </div>
        )}
      </BottomSheet>

      {toast && (
        <FloatingToast ref={toastRef} kind={toast.kind}>
          {toast.kind === "error" ? (
            <Notice kind="error">{toast.text}</Notice>
          ) : (
            <FeedbackBanner
              text={t.archive.archived(toast.row.name)}
              detail={t.archive.findLater}
              onClose={() => setToast(null)}
              undo={{ deadline: toast.deadline, disabled: !toast.ready, onUndo: () => undo(toast.row) }}
            />
          )}
        </FloatingToast>
      )}
    </>
  );
}
