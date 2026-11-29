"use client";

import Link from "next/link";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { archiveSessionAction, unarchiveSessionAction } from "@/app/s/[id]/_lib/archive-actions";
import { FeedbackBanner } from "@/components/session/FeedbackBanner";
import { BottomSheet, Button, EmptyState, ListGroup, Notice, Section } from "@/components/ui";
import { ArchiveIcon, ChevronRightIcon, MoreIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { groupPastSessions, type PastRow, type PendingMove } from "@/lib/session/archive";

/** About 6 seconds to undo an archive (D35). */
const UNDO_MS = 6_000;
/** The row collapses and fades (none with reduced motion). */
const FADE_MS = 200;

type Toast =
  | { kind: "archived"; row: PastRow; deadline: number; ready: boolean }
  | { kind: "restored"; row: PastRow }
  | { kind: "error"; text: string };

const reducedMotion = () => {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
};

/**
 * Home › Past with a More (⋯) button per row to archive it, and Archived (N)
 * at the bottom, collapsed, with Restore (D35). Rows move at once; the server
 * lists follow after the action's refresh.
 */
export function HomePast({ past, archived, archivedCount }: { past: PastRow[]; archived: PastRow[]; archivedCount: number }) {
  const t = useT();
  const [pending, addPending] = useOptimistic<Record<string, PendingMove>, { id: string; move: PendingMove }>(
    {},
    (state, { id, move }) => ({ ...state, [id]: move }),
  );
  const [, startTransition] = useTransition();
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const [menuFor, setMenuFor] = useState<PastRow | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastRef = useRef<HTMLDivElement>(null);
  const groups = groupPastSessions({ past, archived, archivedCount }, pending);

  const stopLeaving = (id: string) =>
    setLeaving((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });

  function archive(row: PastRow) {
    setMenuFor(null);
    setLeaving((current) => new Set(current).add(row.id));
    setToast({ kind: "archived", row, deadline: Date.now() + UNDO_MS, ready: false });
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
    if (reducedMotion()) run();
    else window.setTimeout(run, FADE_MS);
  }

  function restore(row: PastRow, from: "undo" | "archived") {
    setToast(from === "undo" ? null : { kind: "restored", row });
    startTransition(async () => {
      addPending({ id: row.id, move: "restore" });
      const result = await unarchiveSessionAction(row.id);
      if (result.error) setToast({ kind: "error", text: result.error });
    });
  }

  // The toast goes away by itself: Archived after its undo time, the others after the same time.
  useEffect(() => {
    if (!toast) return;
    const wait = toast.kind === "archived" ? Math.max(0, toast.deadline - Date.now()) : UNDO_MS;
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
      <Section id="past" label={t.home.past}>
        {groups.past.length > 0 ? (
          <ListGroup>
            {groups.past.map((row) => (
              <PastItem key={row.id} row={row} leaving={leaving.has(row.id)} onMore={() => setMenuFor(row)} />
            ))}
          </ListGroup>
        ) : (
          <EmptyState>{t.home.noPast}</EmptyState>
        )}
      </Section>

      {groups.archivedCount > 0 && (
        <details className="group" data-archived-section="">
          <summary className="section-label mx-1 flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-control focus-visible:outline-3 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
            <ChevronRightIcon className="size-4 shrink-0 transition-transform group-open:rotate-90" />
            <span>{t.archive.archivedSection(groups.archivedCount)}</span>
          </summary>
          <ListGroup className="mt-1">
            {groups.archived.map((row) => (
              <li key={row.id} data-archived-row={row.id} className="flex items-center gap-2 pr-3">
                <Link
                  href={`/s/${row.id}`}
                  className="flex min-h-12 min-w-0 flex-1 flex-col py-3 pl-4 hover:bg-info focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus"
                >
                  <span className="font-medium [overflow-wrap:anywhere]">{row.name}</span>
                  <span className="text-sm text-muted">{row.line}</span>
                </Link>
                <Button variant="outline" size="sm" aria-label={t.archive.restoreLabel(row.name)} onClick={() => restore(row, "archived")}>
                  {t.archive.restore}
                </Button>
              </li>
            ))}
          </ListGroup>
          {groups.archived.length < groups.archivedCount && (
            <p className="mx-1 mt-2 text-sm text-muted">{t.archive.archivedMore(groups.archived.length, groups.archivedCount)}</p>
          )}
        </details>
      )}

      <BottomSheet open={menuFor !== null} onClose={() => setMenuFor(null)} title={menuFor?.name ?? ""} subtitle={menuFor?.line}>
        {menuFor && (
          <div className="flex flex-col gap-2">
            <Button variant="secondary" size="md" fullWidth onClick={() => archive(menuFor)}>
              <ArchiveIcon className="size-[18px]" />
              {t.archive.archive}
            </Button>
            <p className="px-1 text-sm text-muted">{t.archive.archiveHint}</p>
            <Button variant="ghost" size="md" fullWidth onClick={() => setMenuFor(null)}>
              {t.common.cancel}
            </Button>
          </div>
        )}
      </BottomSheet>

      {toast && (
        <div
          ref={toastRef}
          tabIndex={-1}
          className="fixed inset-x-0 bottom-[calc(max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))+4.75rem)] z-40 mx-auto w-full max-w-app px-4 outline-none"
          data-home-toast={toast.kind}
        >
          {toast.kind === "error" ? (
            <Notice kind="error">{toast.text}</Notice>
          ) : (
            <FeedbackBanner
              text={toast.kind === "archived" ? t.archive.archived(toast.row.name) : t.archive.restored(toast.row.name)}
              onClose={() => setToast(null)}
              undo={
                toast.kind === "archived"
                  ? { deadline: toast.deadline, disabled: !toast.ready, onUndo: () => restore(toast.row, "undo") }
                  : null
              }
            />
          )}
        </div>
      )}
    </>
  );
}

function PastItem({ row, leaving, onMore }: { row: PastRow; leaving: boolean; onMore: () => void }) {
  const t = useT();
  return (
    <li
      data-past-row={row.id}
      data-leaving={leaving || undefined}
      // Collapses (grid rows 1fr -> 0fr) and fades in about 200 ms; globals.css turns transitions off with reduced motion.
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
        leaving ? "pointer-events-none grid-rows-[0fr] border-transparent opacity-0" : "grid-rows-[1fr] opacity-100",
      )}
    >
      <div className="flex min-h-0 items-center overflow-hidden">
        <Link
          href={`/s/${row.id}`}
          className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-3 pl-4 hover:bg-info focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-medium [overflow-wrap:anywhere]">{row.name}</span>
            <span className="text-sm text-muted">{row.line}</span>
          </span>
          <span className="shrink-0 font-medium">{row.trailing}</span>
        </Link>
        <button
          type="button"
          aria-label={t.archive.options(row.name)}
          aria-haspopup="dialog"
          onClick={onMore}
          className="mx-1.5 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-secondary hover:bg-subtle focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus"
        >
          <MoreIcon className="size-5" />
        </button>
      </div>
    </li>
  );
}
