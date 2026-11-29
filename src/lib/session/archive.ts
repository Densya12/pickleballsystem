/** About 6 seconds to undo an archive (D35). */
export const ARCHIVE_UNDO_MS = 6_000;
/** Archived and restored rows collapse and fade in about 200 ms (none with reduced motion). */
export const ROW_FADE_MS = 200;

export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * Home › Past and Settings › Archived sessions (D35). The server sends both lists; while an
 * archive or restore is on its way, the row moves at once (optimistic) and the
 * count follows. Once the server's lists already show the move, nothing is
 * moved twice, so the pending state can stay until the refresh lands.
 */
export type PastRow = {
  id: string;
  name: string;
  /** "Nov 28 · 12 players" */
  line: string;
  /** Collected amount or "Free". */
  trailing: string;
  /** For ordering Past (newest first). */
  endedAt: string;
  /** For ordering Archived (newest first); null while not archived. */
  archivedAt: string | null;
};

export type PendingMove = "archive" | "restore";

export type PastGroups = {
  past: PastRow[];
  archived: PastRow[];
  archivedCount: number;
};

const newestFirst = (key: (row: PastRow) => string | null) => (a: PastRow, b: PastRow) =>
  (key(b) ?? "").localeCompare(key(a) ?? "") || a.id.localeCompare(b.id);

export function groupPastSessions(
  input: { past: readonly PastRow[]; archived: readonly PastRow[]; archivedCount: number },
  pending: Readonly<Record<string, PendingMove>> = {},
  now: Date = new Date(),
): PastGroups {
  const toArchive = input.past.filter((row) => pending[row.id] === "archive");
  const toRestore = input.archived.filter((row) => pending[row.id] === "restore");
  const archivedAt = now.toISOString();

  const past = [
    ...input.past.filter((row) => pending[row.id] !== "archive"),
    ...toRestore.map((row) => ({ ...row, archivedAt: null })),
  ].sort(newestFirst((row) => row.endedAt));
  const archived = [
    ...input.archived.filter((row) => pending[row.id] !== "restore"),
    ...toArchive.map((row) => ({ ...row, archivedAt })),
  ].sort(newestFirst((row) => row.archivedAt));

  return {
    past,
    archived,
    archivedCount: Math.max(0, input.archivedCount + toArchive.length - toRestore.length),
  };
}
