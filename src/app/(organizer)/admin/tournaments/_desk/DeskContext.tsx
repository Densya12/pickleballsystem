"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useT } from "@/lib/i18n/client";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";
import type { DeskState } from "@/lib/tournament/desk";
import { errorText } from "@/lib/tournament/errors";
import { eventCategories } from "@/lib/tournament/roster";
import { useTournamentDesk } from "@/lib/tournament/useTournamentDesk";

import type { ManageEvent } from "../TournamentActions";

type Desk = ReturnType<typeof useTournamentDesk> & {
  userId: string;
  management?: ManageEvent;
  archived: boolean;
  /** A one-tap desk action (arrival, call, cancel): a failure shows as a toast over the tab bar. */
  act: (kind: string, args: Json) => Promise<string | null>;
  actionError: { code: string; key: number } | null;
  clearActionError: () => void;
};
const DeskContext = createContext<Desk | null>(null);

/**
 * T7 (D46, PD-1): one desk for all four tabs. The layout of the tab routes
 * holds it, so the 2-second refresh, the offline outbox and the sync chip
 * carry on while you move between Courts, Arrivals, Standings and Setup.
 */
export function DeskProvider({ initial, userId, management, children }: { initial: DeskState; userId: string; management?: ManageEvent; children: ReactNode }) {
  const flow = useTournamentDesk(initial, userId);
  const [latest, setLatest] = useState<ManageEvent>();
  const summary = latest && management && latest.revision > management.revision ? latest : management;
  const revision = flow.state?.revision;
  useEffect(() => {
    if (!summary || revision === undefined || revision <= summary.revision) return;
    let current = true;
    void createClient().rpc("admin_tournament_list", {}, { get: true }).eq("id", initial.id).maybeSingle().then(({ data }) => {
      if (current && data) setLatest(data);
    });
    return () => { current = false; };
  }, [initial.id, revision, summary]);
  const [actionError, setActionError] = useState<Desk["actionError"]>(null);
  const { desk } = flow;
  const act = useCallback(async (kind: string, args: Json) => {
    const error = await desk(kind, args);
    setActionError(error ? { code: error, key: Date.now() } : null);
    return error;
  }, [desk]);
  const clearActionError = useCallback(() => setActionError(null), []);
  return <DeskContext.Provider value={{ ...flow, userId, management: summary, archived: !!summary?.archived_at, act, actionError, clearActionError }}>{children}</DeskContext.Provider>;
}

export function useDesk(): Desk {
  const desk = useContext(DeskContext);
  if (!desk) throw new Error("useDesk outside DeskProvider");
  return desk;
}

/** The desk, where a screen can also render without it (the knockout rules form in tests). */
export const useOptionalDesk = (): Desk | null => useContext(DeskContext);

/**
 * Line-ups: the event's player categories (Setup › Scoring's category rule). Loaded once on the page
 * that needs them; empty while loading or when the event has none.
 */
export function useEventCategoryLabels(): string[] {
  const { state } = useDesk();
  const id = state?.id;
  const [labels, setLabels] = useState<string[]>([]);
  useEffect(() => {
    if (!id) return;
    let current = true;
    void createClient().rpc("admin_list_tournaments").eq("id", id).select("player_categories").maybeSingle().then(({ data }) => {
      if (current) setLabels(eventCategories(data?.player_categories, null).labels);
    });
    return () => { current = false; };
  }, [id]);
  return labels;
}

/** A desk error code in words (T3 codes, then offline / anything else). */
export function useDeskMessage() {
  const t = useT();
  const d = t.tournamentDesk;
  return (raw: string) => errorText(raw, d.errors, raw === "offline" ? d.offline : d.error);
}
