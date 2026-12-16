import type { Dictionary } from "@/lib/i18n/dictionary";

/* Plain helpers (no "use client"): the knockout page reads ?from= on the server, the sub-page and the flow on the client. */

/** T1 (TUX-01): where Confirm knockout step 1 was opened from, so Back returns there. */
export type KnockoutFrom = "setup" | "exceptions" | "draw";
export const knockoutFrom = (raw: string | null | undefined): KnockoutFrom | undefined =>
  raw === "setup" || raw === "exceptions" || raw === "draw" ? raw : undefined;

/** The way back: the BackLink's destination name and the button's words. Standings when not given. */
export function backFor(from: KnockoutFrom | undefined, id: string, t: Dictionary, forfeit = "") {
  const base = `/admin/tournaments/${id}`;
  const s = t.tournamentStandings;
  switch (from) {
    case "setup": return { href: `${base}/setup`, label: t.tournamentFlow.tabs.setup, button: s.backTo.setup };
    case "exceptions": return { href: `${base}/standings/exceptions${forfeit ? `?${forfeit}` : ""}`, label: s.exceptionsTitle, button: s.backTo.exceptions };
    case "draw": return { href: `${base}/draw`, label: t.tournament.drawTitle, button: s.backTo.draw };
    default: return { href: `${base}/standings`, label: t.tournamentFlow.tabs.standings, button: s.backTo.standings };
  }
}
