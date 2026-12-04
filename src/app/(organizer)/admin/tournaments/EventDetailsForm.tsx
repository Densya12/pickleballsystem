"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, FormFooter, Input, SaveButton, SavedToast } from "@/components/ui";
import { useFocusFirstError } from "@/lib/forms/useFocusFirstError";
import { useT } from "@/lib/i18n/client";
import { saveDraftAction } from "./actions";

type Draft = { id: string; name: string; event_date: string | null; court_count: number | null; revision: number };

/** A draft's name, date and courts with T7 pattern C: Save stays at the bottom, "Saved ✓" and a toast, errors by the field or above Save. */
export function EventDetailsForm({ draft }: { draft: Draft }) {
  const t = useT();
  const d = t.tournament;
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(draft.name);
  const [date, setDate] = useState(draft.event_date ?? "");
  const [courts, setCourts] = useState(draft.court_count?.toString() ?? "");
  const [result, setResult] = useState<{ error?: string; key: number } | null>(null);
  const [savedKey, setSavedKey] = useState<number | null>(null);
  const [pending, start] = useTransition();
  // Reload after "changed on another screen": once the newer draft arrives, show its values.
  const [reloading, setReloading] = useState(false);
  const [seenRevision, setSeenRevision] = useState(draft.revision);
  if (draft.revision !== seenRevision) {
    setSeenRevision(draft.revision);
    if (reloading) {
      setReloading(false);
      setName(draft.name);
      setDate(draft.event_date ?? "");
      setCourts(draft.court_count?.toString() ?? "");
      setResult(null);
    }
  }
  const error = result?.error;
  const fieldError = { name: error === d.invalidName ? error : undefined, date: error === d.invalidDate ? error : undefined, courts: error === d.invalidCourts ? error : undefined };
  const onField = Object.values(fieldError).some(Boolean);
  useFocusFirstError(formRef, result, !!error);

  return (
    <form ref={formRef} noValidate className="flex flex-col gap-4" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        try {
          const saved = await saveDraftAction(draft.id, draft.revision, { name, date, courts });
          setResult({ error: saved.error, key: Date.now() });
          if (!saved.error) setSavedKey(Date.now());
        } catch {
          setResult({ error: t.tournamentFlow.networkError, key: Date.now() });
        }
      });
    }}>
      <Input label={d.name} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} error={fieldError.name} />
      <Input label={d.date} labelNote={d.optional} type="date" value={date} onChange={(e) => setDate(e.target.value)} error={fieldError.date} />
      <Input label={d.courts} labelNote={d.optional} type="number" inputMode="numeric" min={1} max={64} step={1} value={courts} onChange={(e) => setCourts(e.target.value)} error={fieldError.courts} />
      <FormFooter error={error && !onField ? error : null}>
        {error === d.stale && <Button type="button" variant="outline" size="md" onClick={() => { setReloading(true); router.refresh(); }}>{d.reload}</Button>}
        <SaveButton pending={pending} savedKey={savedKey} />
      </FormFooter>
      <SavedToast message={t.tournamentFlow.detailsSaved} showKey={savedKey} aboveFooter />
    </form>
  );
}
