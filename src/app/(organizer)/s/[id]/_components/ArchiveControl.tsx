"use client";

import { useState, useTransition } from "react";
import { FeedbackBanner } from "@/components/session/FeedbackBanner";
import { Button, Notice } from "@/components/ui";
import { ArchiveIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import { archiveSessionAction, unarchiveSessionAction } from "../_lib/archive-actions";

const UNDO_MS = 6_000;

/**
 * The ended session's summary (D35): "Archive session", or, once archived, a
 * note with Restore. Archiving only hides it from Home's Past list.
 */
export function ArchiveControl({ sessionId, name, archived }: { sessionId: string; name: string; archived: boolean }) {
  const t = useT();
  const [pendingAction, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [undoDeadline, setUndoDeadline] = useState<number | null>(null);

  function run(kind: "archive" | "restore") {
    setError(null);
    startTransition(async () => {
      const result = await (kind === "archive" ? archiveSessionAction : unarchiveSessionAction)(sessionId);
      if (result.error) setError(result.error);
      else setUndoDeadline(kind === "archive" ? Date.now() + UNDO_MS : null);
    });
  }

  return (
    <div className="flex flex-col gap-2" data-archive-control={archived ? "archived" : "active"}>
      {error && <Notice kind="error">{error}</Notice>}
      {archived ? (
        <>
          {undoDeadline !== null ? (
            <FeedbackBanner
              text={t.archive.archived(name)}
              onClose={() => setUndoDeadline(null)}
              undo={{ deadline: undoDeadline, disabled: pendingAction, onUndo: () => run("restore") }}
            />
          ) : (
            <Notice kind="info">{t.archive.archivedNote}</Notice>
          )}
          <Button variant="secondary" size="md" fullWidth disabled={pendingAction} onClick={() => run("restore")}>
            {pendingAction ? t.archive.restoring : t.archive.restore}
          </Button>
        </>
      ) : (
        <>
          <Button variant="secondary" size="md" fullWidth disabled={pendingAction} onClick={() => run("archive")}>
            <ArchiveIcon className="size-[18px]" />
            {pendingAction ? t.archive.archiving : t.archive.archiveSession}
          </Button>
          <p className="px-1 text-footnote text-muted">{t.archive.archiveHint}</p>
        </>
      )}
    </div>
  );
}
