import { formatPeso } from "@/lib/format";
import type { Dictionary } from "@/lib/i18n/dictionary";
import type { Locale } from "@/lib/i18n/locale";
import type { PastRow } from "./archive";
import type { Session } from "./data";
import { formatShortDate } from "./time";

/** An ended session as a row (Home › Past, Settings › Archived sessions): "Nov 28 · 12 players" and ₱ collected. */
export function toPastRow(
  session: Pick<Session, "id" | "name" | "starts_at" | "ended_at" | "fee" | "archived_at">,
  stats: { players: number; collected: number } | undefined,
  t: Dictionary,
  locale: Locale,
): PastRow {
  return {
    id: session.id,
    name: session.name,
    line: t.home.pastLine(formatShortDate(new Date(session.starts_at), locale), t.common.players(stats?.players ?? 0)),
    trailing: session.fee > 0 ? formatPeso(stats?.collected ?? 0) : t.common.free,
    endedAt: session.ended_at ?? session.starts_at,
    archivedAt: session.archived_at,
  };
}
