"use client";

import { useEffect, useState } from "react";
import { useLocale, useT } from "@/lib/i18n/client";
import { announcementText, createSpeaker } from "@/lib/tagatawag/announce";
import type { DeskMatch } from "@/lib/tournament/desk";
import { blockerText, matchPlace, matchPool } from "@/lib/tournament/court-labels";
import { blocker, type Blocker } from "@/lib/tournament/courts";
import { useDesk } from "./DeskContext";

/** "Pool C · Round 2", or the knockout round's name (pools are letters, PD-10). */
export function usePlace() {
  const t = useT();
  return (m: DeskMatch) => matchPlace(t, m);
}

export function useCompactPlace() {
  const t = useT();
  const c = t.tournamentCourts.compact;
  return (m: DeskMatch) => m.stage && m.stage !== "pool"
    ? c.stage[m.stage]
    : `${matchPool(t, m.pool_number)} · ${c.round(m.round_number)}`;
}

export function useCompactBlockerText() {
  const c = useT().tournamentCourts.compact;
  return (b: Blocker | null, shortName: (name: string) => string) => {
    if (!b) return c.hold.other;
    switch (b.kind) {
      case "arrival": return c.missing(b.names.map(shortName));
      case "busy": return c.busy(b.names.map(shortName), b.court);
      case "rest": return c.rest(b.names.map(shortName), b.minutes);
      default: return c.hold[b.kind];
    }
  };
}

export function scorerInitials(email: string) {
  return (email.split("@")[0].match(/\p{L}/gu) ?? []).slice(0, 2).join("").toUpperCase();
}

/** A clock for "Called 2 min ago" and "rests 4 more min" (no re-render storm: every 15 s). */
export function useNow(every = 15_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(timer);
  }, [every]);
  return now;
}

/** Why a match has to wait, in words and by team name. */
export function useBlockerText() {
  const t = useT();
  const locale = useLocale();
  return (b: Blocker | null, clock?: boolean) => blockerText(t, locale, b, clock);
}

/** The reason text for one match, from the live desk. */
export function useReason(clock = false) {
  const { state } = useDesk();
  const text = useBlockerText();
  const now = useNow();
  return (m: DeskMatch) => (state ? text(blocker(state, m, now), clock) : null);
}

/** Who made a score change: You, the scorer's email (PD-9), or the desk. */
export function useActor() {
  const f = useT().tournamentFlow;
  const { state, userId } = useDesk();
  return (actor: string | null) => (actor === userId ? f.logYou : state?.assignments.find((s) => s.user === actor)?.email ?? f.logDesk);
}

/** Tagatawag: read a call aloud in the chosen language. */
export function useSpeak() {
  const t = useT();
  const locale = useLocale();
  return (m: DeskMatch) => {
    if ("speechSynthesis" in window) createSpeaker(window.speechSynthesis, window.SpeechSynthesisUtterance, locale)(announcementText(`${t.tournamentDesk.court} ${m.court_number}`, [m.name_a, m.name_b], t), () => {});
  };
}
