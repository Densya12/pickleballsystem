"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/client";
import { isError } from "@/lib/tournament/errors";
import { settingsOf, settingsSave, type DeskSettings } from "@/lib/tournament/settings";
import { useDesk, useDeskMessage } from "./DeskContext";

/**
 * T7 pattern C for the Setup forms. Each form changes only its own settings
 * and sends the rest as saved (the RPC takes all of them). If another screen
 * saved settings since this form opened, it says so above Save and offers
 * Reload instead of overwriting them; arrivals and calls in between don't get
 * in the way (T7: the T3 form failed on any desk change).
 */
export function useSettingsSave() {
  const f = useT().tournamentFlow;
  const message = useDeskMessage();
  const { state, desk } = useDesk();
  const [base, setBase] = useState<DeskSettings>(() => settingsOf(state!));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [savedKey, setSavedKey] = useState<number | null>(null);
  /** Changes after Reload, to re-mount the form with the latest values. */
  const [formKey, setFormKey] = useState(0);

  async function save(patch: Partial<DeskSettings>): Promise<boolean> {
    if (!state) return false;
    setError(null);
    setStale(false);
    const plan = settingsSave(state, base, patch);
    if (!plan) {
      setStale(true);
      setError(f.stale);
      return false;
    }
    setPending(true);
    const failure = await desk("settings", plan.args, plan.revision);
    setPending(false);
    if (failure) {
      if (isError(failure, "tournament_stale")) {
        setStale(true);
        setError(f.stale);
      } else setError(failure === "offline" || /fetch|network/i.test(failure) ? f.networkError : message(failure));
      return false;
    }
    setBase(plan.args);
    setSavedKey(Date.now());
    return true;
  }

  function reload() {
    if (!state) return;
    setBase(settingsOf(state));
    setStale(false);
    setError(null);
    setFormKey((k) => k + 1);
  }

  return { base, save, pending, error, stale, savedKey, reload, formKey, clearError: () => setError(null) };
}
