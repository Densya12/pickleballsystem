import type { Dictionary } from "@/lib/i18n/dictionary";
import type { Locale } from "@/lib/i18n/locale";
import type { Blocker } from "./courts";
import type { DeskMatch } from "./desk";
import { poolLabel } from "./draw";

export const matchPool = (t: Dictionary, pool: number) => t.tournament.pool(poolLabel(pool - 1));

export function matchPlace(t: Dictionary, match: DeskMatch) {
  if (match.stage && match.stage !== "pool") return t.advancement.labels[match.stage];
  return `${matchPool(t, match.pool_number)} · ${t.tournamentDesk.round} ${match.round_number}`;
}

export function blockerText(t: Dictionary, locale: Locale, b: Blocker | null, clock = false) {
  if (!b) return null;
  const c = t.tournamentCourts;
  switch (b.kind) {
    case "arrival": return c.reasons.arrival(b.names);
    case "busy": return c.reasons.busy(b.names, b.court);
    case "rest": {
      if (!clock || !b.releases.length) return c.reasons.rest(b.names, b.minutes);
      const time = new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", {
        hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila",
      });
      return b.releases.map(({ name, at }) => c.restUntil(name, time.format(at))).join(" · ");
    }
    default: return c.reasons[b.kind];
  }
}
