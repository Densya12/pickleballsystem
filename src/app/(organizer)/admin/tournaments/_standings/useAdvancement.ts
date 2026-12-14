"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { AdvancementState } from "@/lib/tournament/advancement/types";
import { useOptionalDesk } from "../_desk/DeskContext";
import { standingsKey, withLiveScores } from "./advancementSync";

/** At most one advancement fetch per 3 s: never more often than the old fixed poll. */
export const ADVANCEMENT_GAP_MS = 3_000;

/**
 * The T4 standings model.
 * - Inside the desk (every Standings screen): fetched when the page opens, when it comes back into
 *   view or focus, and when the desk's 2-second poll brings a change the standings depend on
 *   (standingsKey). The bracket's live scores come from the desk meanwhile (withLiveScores).
 * - Without a desk (forms rendered on their own, tests): every 3 s, as before.
 * - Never while the tab is hidden: a change seen then is fetched when the tab shows again.
 * Screens also set it right after each confirmed change.
 */
export function useAdvancement(initial: AdvancementState) {
  const [db] = useState(createClient);
  const desk = useOptionalDesk();
  const deskState = desk?.state ?? null;
  const inDesk = !!desk;
  const [fetched, setState] = useState(initial);
  const load = useCallback(async () => {
    const { data, error } = await db.rpc("admin_tournament_advancement", { p_id: initial.id });
    if (!error && data) {
      const fresh = data as unknown as AdvancementState;
      setState(fresh);
      return fresh;
    }
    return null;
  }, [db, initial.id]);

  // One fetch at a time, at most one per ADVANCEMENT_GAP_MS; asks while hidden wait for the tab to show.
  const request = useRef<() => void>(() => {});
  useEffect(() => {
    let last = 0, running = false, again = false, missed = false, timer: number | undefined;
    const ask = () => {
      if (document.visibilityState === "hidden") { missed = true; return; }
      missed = false;
      if (running) { again = true; return; }
      if (timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        running = true;
        last = Date.now();
        void load().finally(() => {
          running = false;
          if (again) { again = false; ask(); }
        });
      }, Math.max(0, last + ADVANCEMENT_GAP_MS - Date.now()));
    };
    request.current = ask;
    const shown = () => { if (document.visibilityState === "visible" && (inDesk || missed)) ask(); };
    const focused = () => { if (inDesk) ask(); };
    document.addEventListener("visibilitychange", shown);
    window.addEventListener("focus", focused);
    const interval = inDesk ? undefined : window.setInterval(ask, ADVANCEMENT_GAP_MS);
    if (inDesk) ask();
    return () => {
      document.removeEventListener("visibilitychange", shown);
      window.removeEventListener("focus", focused);
      window.clearInterval(interval);
      window.clearTimeout(timer);
      request.current = () => {};
    };
  }, [load, inDesk]);

  // A change in what the standings depend on, seen by the desk's poll.
  const key = useMemo(() => (deskState ? standingsKey(deskState) : null), [deskState]);
  const seen = useRef(key);
  useEffect(() => {
    if (key === seen.current) return;
    seen.current = key;
    request.current();
  }, [key]);

  const state = useMemo(() => withLiveScores(fetched, deskState), [fetched, deskState]);
  return { state, setState, load };
}
