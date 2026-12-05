"use client";

import { useEffect, useState } from "react";
import { useLocale, useT } from "@/lib/i18n/client";
import { announcementText, createSpeaker } from "@/lib/tagatawag/announce";
import type { DeskMatch } from "@/lib/tournament/desk";
import { poolLabel } from "@/lib/tournament/draw";
import { blocker, type Blocker } from "@/lib/tournament/courts";
import { useDesk } from "./DeskContext";

/** "Pool C · Round 2", or the knockout round's name (pools are letters, PD-10). */
export function usePlace() {
  const t = useT();
  return (m: DeskMatch) =>
    m.stage && m.stage !== "pool"
      ? t.advancement.labels[m.stage]
      : `${t.tournament.pool(poolLabel(m.pool_number - 1))} · ${t.tournamentDesk.round} ${m.round_number}`;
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
  const c = useT().tournamentCourts;
  return (b: Blocker | null) => {
    if (!b) return null;
    switch (b.kind) {
      case "arrival": return c.reasons.arrival(b.names);
      case "busy": return c.reasons.busy(b.names, b.court);
      case "rest": return c.reasons.rest(b.names, b.minutes);
      default: return c.reasons[b.kind];
    }
  };
}

/** The reason text for one match, from the live desk. */
export function useReason() {
  const { state } = useDesk();
  const text = useBlockerText();
  const now = useNow();
  return (m: DeskMatch) => (state ? text(blocker(state, m, now)) : null);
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
