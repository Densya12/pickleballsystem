"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/client";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";
import type { AdvancementState, Impact } from "@/lib/tournament/advancement/types";
import { errorText, isError } from "@/lib/tournament/errors";

export type Reviewed = { impact: Impact; kind: string; args: Json; key: string; request: string };
export type ReviewErrors = { reason?: string; ack?: string; form?: string };

/**
 * T4's preview → confirm, unchanged (D44): a reason, a server preview with its
 * fingerprint, an explicit acknowledgment, and a stale check on Confirm. T7
 * (PD-11) only moves where it shows: the reason, what changes and Confirm
 * sit together. One main button: Preview until there is a current preview
 * for exactly these arguments, then Confirm.
 * `defaultReason` (Confirm knockout): the reason starts filled in with words
 * that fit the step, fully editable and still required; until it is edited it
 * follows the step (e.g. it says so when the rules were changed). What is sent
 * and logged is exactly what the field shows.
 */
export function useReview(id: string, onDone?: (after: AdvancementState, kind: string) => void, defaultReason?: string) {
  const t = useT();
  const d = t.advancement;
  const s = t.tournamentStandings;
  const [db] = useState(createClient);
  /** null: not edited, so the reason is the default (or empty without one). */
  const [typed, setTyped] = useState<string | null>(null);
  const reason = typed ?? defaultReason ?? "";
  const [director, setDirectorState] = useState(false);
  const [askDirector, setAskDirector] = useState(false);
  const [ack, setAckState] = useState(false);
  const [reviewed, setReviewed] = useState<Reviewed | null>(null);
  const [errors, setErrors] = useState<ReviewErrors>({});
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(0);

  // T1 (TUX-01): exact codes. "advancement_rules_required" used to show the "rules_required" words.
  const message = (raw: string) => errorText(raw, d.errors, d.error);
  const payload = (args: Record<string, unknown>) => ({ ...args, reason: reason.trim(), ...(director ? { director: reason.trim() } : {}) }) as unknown as Json;
  const keyOf = (kind: string, args: Json) => `${kind}:${JSON.stringify(args)}`;

  function reset() {
    setReviewed(null);
    setAckState(false);
    setErrors({});
  }
  const setReason = (value: string) => { setTyped(value); reset(); };
  /** Back to the default (a new step starts with its own words). */
  const clearReason = () => setTyped(null);
  const setDirector = (value: boolean) => { setDirectorState(value); reset(); };
  const setAck = (value: boolean) => { setAckState(value); setErrors((e) => ({ ...e, ack: undefined })); };

  /** Is there a preview for exactly these arguments? */
  const previewed = (kind: string, args: Record<string, unknown>) => !!reviewed && reviewed.key === keyOf(kind, payload(args));

  /** The one main button: preview, or confirm the current preview. Resolves true once confirmed. */
  async function press(kind: string, args: Record<string, unknown>, stale = false): Promise<boolean> {
    setTried(Date.now());
    if (!reason.trim()) { setErrors({ reason: s.reasonRequired }); return false; }
    const body = payload(args);
    setBusy(true);
    try {
      if (!reviewed || stale || reviewed.key !== keyOf(kind, body)) {
        setAckState(false);
        const { data, error } = await db.rpc("admin_preview_tournament_advancement", { p_id: id, p_kind: kind, p_args: body });
        if (error) { setReviewed(null); setErrors({ form: message(error.message) }); return false; }
        setReviewed({ impact: data as unknown as Impact, kind, args: body, key: keyOf(kind, body), request: crypto.randomUUID() });
        setErrors({});
        return false;
      }
      if (!ack) { setErrors({ ack: s.ackRequired }); return false; }
      const { data, error } = await db.rpc("admin_confirm_tournament_advancement", {
        p_id: id, p_expected: reviewed.impact.token, p_request: reviewed.request, p_kind: reviewed.kind, p_args: reviewed.args, p_confirm: true,
      });
      if (error) {
        if (isError(error.message, "director_resolution_required")) setAskDirector(true);
        setErrors({ form: message(error.message) });
        return false;
      }
      const done = reviewed.kind;
      setReviewed(null);
      setAckState(false);
      setTyped(null);
      setDirectorState(false);
      setErrors({});
      onDone?.(data as unknown as AdvancementState, done);
      return true;
    } catch {
      setErrors({ form: d.error });
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { reason, setReason, clearReason, prefilled: defaultReason !== undefined, director, setDirector, askDirector: askDirector || director, ack, setAck, reviewed, errors, busy, tried, press, previewed, reset };
}

export type Review = ReturnType<typeof useReview>;
