"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Notice, Section } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { saveDraftAction } from "./actions";

type Draft = { id: string; name: string; event_date: string | null; court_count: number | null; revision: number };
export function DraftForm({ draft }: { draft?: Draft }) {
  const { tournament: t } = useT();
  const router = useRouter();
  const [name, setName] = useState(draft?.name ?? "");
  const [date, setDate] = useState(draft?.event_date ?? "");
  const [courts, setCourts] = useState(draft?.court_count?.toString() ?? "");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return <Section id="draft-details" label={draft ? t.details : t.newDraft}>
    <form className="flex flex-col gap-4" onSubmit={(e) => {
      e.preventDefault(); setError("");
      start(async () => {
        try {
          const result = await saveDraftAction(draft?.id ?? null, draft?.revision ?? 0, { name, date, courts });
          if (result.error) setError(result.error);
          else if (result.id) router.push(`/admin/tournaments/${result.id}`);
        } catch { setError(t.error); }
      });
    }}>
      <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
        <Input label={t.name} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
        <Input label={t.date} labelNote={t.optional} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <Input label={t.courts} labelNote={t.optional} type="number" inputMode="numeric" min={1} max={64} step={1} value={courts} onChange={(e) => setCourts(e.target.value)} />
        <Button type="submit" variant={draft ? "outline" : "primary"} size={draft ? "md" : "lg"}>{pending ? t.saving : draft ? t.save : t.create}</Button>
      </fieldset>
      {error && <Notice kind="error">{error}</Notice>}
      {error === t.stale && <Button variant="outline" onClick={() => router.refresh()}>{t.reload}</Button>}
    </form>
  </Section>;
}
