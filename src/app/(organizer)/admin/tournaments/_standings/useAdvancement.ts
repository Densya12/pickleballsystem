"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { AdvancementState } from "@/lib/tournament/advancement/types";

/** The T4 standings model, refreshed every 3 s (as the T4 screen did) and right after each confirmed change. */
export function useAdvancement(initial: AdvancementState) {
  const [db] = useState(createClient);
  const [state, setState] = useState(initial);
  const load = useCallback(async () => {
    const { data, error } = await db.rpc("admin_tournament_advancement", { p_id: initial.id });
    if (!error && data) {
      const fresh = data as unknown as AdvancementState;
      setState(fresh);
      return fresh;
    }
    return null;
  }, [db, initial.id]);
  useEffect(() => {
    const timer = window.setInterval(() => void load(), 3_000);
    return () => window.clearInterval(timer);
  }, [load]);
  return { state, setState, load };
}
