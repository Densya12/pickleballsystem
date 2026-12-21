"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BottomSheet, Button, Input, Notice } from "@/components/ui";
import { PlusIcon } from "@/components/ui/icons";
import { useFocusFirstError } from "@/lib/forms/useFocusFirstError";
import { useT } from "@/lib/i18n/client";
import { saveDraftAction } from "./actions";

/**
 * T7 (D46, deferred from Batch B): "+ New tournament" beside the Tournaments title
 * opens a sheet with name, date and courts; Create opens the new event's
 * home. Same Server Action and rules as before (T1). Pattern C: Create stays
 * enabled, errors appear by their field after pressing it.
 */
export function NewTournament() {
  const t = useT();
  const d = t.tournament;
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [courts, setCourts] = useState("");
  const [result, setResult] = useState<{ error?: string; key: number } | null>(null);
  const [pending, start] = useTransition();
  const error = result?.error;
  const field = { name: error === d.invalidName ? error : undefined, date: error === d.invalidDate ? error : undefined, courts: error === d.invalidCourts ? error : undefined };
  const onField = Object.values(field).some(Boolean);
  useFocusFirstError(formRef, result, !!error);

  return (
    <>
      {/* Section G: the page's main button. Phones (< 640 px) show "+ New" so the title keeps its room
          (with very large text it moves under the title: PageShell wrapTrailing). The name is always the
          full "New tournament". */}
      <Button variant="primary" size="md" aria-label={d.management.newEvent} aria-haspopup="dialog" onClick={() => setOpen(true)}
        className="whitespace-nowrap" data-new-tournament="">
        <PlusIcon className="size-5 shrink-0" />
        <span className="sm:hidden">{d.management.newShort}</span>
        <span className="hidden sm:inline">{d.management.newEvent}</span>
      </Button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={d.newDraft}>
        <form ref={formRef} noValidate className="flex flex-col gap-4 px-1" onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            try {
              const saved = await saveDraftAction(null, 0, { name, date, courts });
              if (saved.error) setResult({ error: saved.error, key: Date.now() });
              else if (saved.id) { setOpen(false); router.push(`/admin/tournaments/${saved.id}`); }
            } catch {
              setResult({ error: d.error, key: Date.now() });
            }
          });
        }}>
          <Input label={d.name} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} error={field.name} autoFocus />
          <Input label={d.date} labelNote={d.optional} type="date" value={date} onChange={(e) => setDate(e.target.value)} error={field.date} />
          <Input label={d.courts} labelNote={d.optional} type="number" inputMode="numeric" min={1} max={64} step={1} value={courts} onChange={(e) => setCourts(e.target.value)} error={field.courts} />
          {error && !onField && <Notice kind="error" data-form-error>{error}</Notice>}
          <Button type="submit" size="lg" fullWidth disabled={pending}>{pending ? d.saving : d.create}</Button>
          <Button variant="ghost" size="md" onClick={() => setOpen(false)}>{d.cancel}</Button>
        </form>
      </BottomSheet>
    </>
  );
}
