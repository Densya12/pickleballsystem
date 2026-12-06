"use client";

import Link from "next/link";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { unarchiveSessionAction } from "@/app/(organizer)/s/[id]/_lib/archive-actions";
import { CollapseRow } from "@/components/session/CollapseRow";
import { FeedbackBanner } from "@/components/session/FeedbackBanner";
import { FloatingToast } from "@/components/session/FloatingToast";
import { Button, EmptyState, ListGroup, Notice } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { ARCHIVE_UNDO_MS, groupPastSessions, prefersReducedMotion, ROW_FADE_MS, type PastRow, type PendingMove } from "@/lib/session/archive";

type Toast = { kind: "restored"; row: PastRow } | { kind: "error"; text: string };

/**
 * The archived sessions (D35), newest archive first. Restore collapses the row
 * (about 200 ms; none with reduced motion) and says "Restored <name>"; the
 * session is back in Home › Past.
 */
export function ArchivedList({ rows, total }: { rows: PastRow[]; total: number }) {
  const t = useT();
  const [pending, addPending] = useOptimistic<Record<string, PendingMove>, string>({}, (state, id) => ({ ...state, [id]: "restore" }));
  const [busy, startTransition] = useTransition();
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const [toast, setToast] = useState<Toast | null>(null);
  const { archived, archivedCount } = groupPastSessions({ past: [], archived: rows, archivedCount: total }, pending);

  function restore(row: PastRow) {
    setLeaving((current) => new Set(current).add(row.id));
    setToast({ kind: "restored", row });
    const run = () =>
      startTransition(async () => {
        addPending(row.id);
        const result = await unarchiveSessionAction(row.id);
        setLeaving((current) => {
          const next = new Set(current);
          next.delete(row.id);
          return next;
        });
        if (result.error) setToast({ kind: "error", text: result.error });
      });
    if (prefersReducedMotion()) run();
    else window.setTimeout(run, ROW_FADE_MS);
  }

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), ARCHIVE_UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <div className="flex flex-col gap-2" data-busy={busy || undefined}>
      {archived.length > 0 ? (
        <ListGroup>
          {archived.map((row) => (
            <CollapseRow key={row.id} data-archived-row={row.id} leaving={leaving.has(row.id)} className="pr-3">
              <Link
                href={`/s/${row.id}`}
                className="flex min-h-13 min-w-0 flex-1 flex-col py-3 pl-4 hover:bg-info focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus"
              >
                <span className="font-medium [overflow-wrap:anywhere]">{row.name}</span>
                <span className="text-footnote text-muted">
                  {row.line} · {row.trailing}
                </span>
              </Link>
              <Button
                variant="outline"
                size="md"
                className="ml-2 shrink-0 rounded-full px-4"
                aria-label={t.archive.restoreLabel(row.name)}
                onClick={() => restore(row)}
              >
                {t.archive.restore}
              </Button>
            </CollapseRow>
          ))}
        </ListGroup>
      ) : (
        <EmptyState>{t.archive.empty}</EmptyState>
      )}
      {archived.length < archivedCount && (
        <p className="mx-1 text-footnote text-muted" data-testid="archived-more">
          {t.archive.archivedMore(archived.length, archivedCount)}
        </p>
      )}

      {toast && (
        <FloatingToast kind={toast.kind}>
          {toast.kind === "error" ? (
            <Notice kind="error">{toast.text}</Notice>
          ) : (
            <FeedbackBanner text={t.archive.restored(toast.row.name)} onClose={() => setToast(null)} />
          )}
        </FloatingToast>
      )}
    </div>
  );
}
