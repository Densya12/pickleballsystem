"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, FormFooter, Input, Notice } from "@/components/ui";
import { useFocusFirstError } from "@/lib/forms/useFocusFirstError";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { checkRoster, type RosterEntry } from "@/lib/tournament/roster";
import { reviewError, UPLOAD_LIMITS, type UploadRow } from "@/lib/tournament/upload/types";
import type { TournamentResult } from "./actions";

const area = "min-h-24 w-full rounded-control border border-field bg-surface px-3.5 py-3 text-body text-ink focus-visible:outline-3 focus-visible:outline-focus aria-[invalid=true]:border-danger";
type Item = { id: number; row: UploadRow };
let nextId = 0;
const wrap = (row: UploadRow): Item => ({ id: nextId++, row });

/**
 * T7 step 13 (PD-15): the preview of an upload or a paste. A summary first,
 * one line per team, and only rows with a problem (invalid, to check, or a
 * possible duplicate) open as fields; others have Edit. "Save N teams" stays
 * enabled at the bottom and says what to fix when pressed. The checks are the
 * T1/T1b ones (checkRoster, reviewError); the action re-checks on the server.
 */
export function RosterPreview({ initial, existing, onSave }: {
  initial: UploadRow[];
  existing: RosterEntry[];
  onSave: (rows: UploadRow[], duplicatesReviewed: boolean) => Promise<TournamentResult>;
}) {
  const { tournamentTeams: m, tournament: t, rosterUpload: u, common } = useT();
  const prefix = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const [items, setItems] = useState<Item[]>(() => initial.map(wrap));
  const rows = items.map((i) => i.row);
  const checked = checkRoster(rows.map((r) => r.entry), existing);
  const hasProblem = (i: number) => !!checked[i].errors.length || (items[i].row.issues.length > 0 && !items[i].row.reviewed) || checked[i].duplicate;
  // Rows that had a problem stay open while being fixed; others open on Edit.
  const [open, setOpen] = useState<Set<number>>(() => new Set(items.filter((_, i) => hasProblem(i)).map((i) => i.id)));
  const [duplicatesReviewed, setDuplicatesReviewed] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ error: string; key: number } | null>(null);
  const duplicates = checked.some((r) => r.duplicate);
  const problems = items.filter((_, i) => hasProblem(i)).length;
  const players = rows.reduce((n, r) => n + r.entry.players.filter((p) => p.trim()).length, 0);
  useFocusFirstError(formRef, result, !!result);
  // A new key each time, so the same message is announced and focused again after another failed tap.
  const fail = (error: string) => setResult((r) => ({ error, key: (r?.key ?? 0) + 1 }));

  function change(id: number, row: UploadRow) {
    // Any edit asks for the checks again: rows marked to check, and the duplicates box.
    setItems((all) => all.map((i) => (i.id === id ? { id, row: { ...row, reviewed: false } } : { ...i, row: { ...i.row, reviewed: false } })));
    setDuplicatesReviewed(false);
    setResult(null);
  }
  function remove(id: number) {
    setItems((all) => all.filter((i) => i.id !== id).map((i) => ({ ...i, row: { ...i.row, reviewed: false } })));
    setDuplicatesReviewed(false);
    setResult(null);
  }
  function add() {
    const item = wrap({ entry: { name: "", players: [] }, source: {}, original: "", issues: [], reviewed: false });
    setItems((all) => [...all, item]);
    setOpen((o) => new Set(o).add(item.id));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = reviewError(rows, existing, duplicatesReviewed);
    if (problem) {
      setOpen((o) => new Set([...o, ...items.filter((_, i) => hasProblem(i)).map((i) => i.id)]));
      const text = problem === "limit" ? t.limit : problem === "issues" ? u.reviewRequired : problem === "duplicates" ? u.duplicatesRequired : m.fixRows;
      fail(text);
      return;
    }
    setPending(true);
    try {
      const saved = await onSave(rows, duplicatesReviewed);
      if (saved.error) fail(saved.error);
    } catch {
      fail(t.error);
    } finally {
      setPending(false);
    }
  }

  return (
    <form ref={formRef} noValidate onSubmit={submit} aria-label={m.previewTitle} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-title3">{m.previewTitle}</h3>
        <p className="font-semibold" role="status">{m.summary(rows.length, players, problems)}</p>
        <p className="text-footnote text-muted">{m.previewHint}</p>
      </div>
      {rows.length + existing.length > 64 || rows.length > UPLOAD_LIMITS.rows ? <Notice kind="error">{t.limit}</Notice> : null}

      <ul className="divide-y divide-hairline overflow-hidden rounded-group bg-surface">
        {items.map(({ id, row }, i) => {
          const label = row.entry.name.trim() || m.unnamed(i + 1);
          const errors = checked[i].errors;
          const toCheck = row.issues.length > 0 && !row.reviewed;
          const isOpen = open.has(id) || !!errors.length;
          if (!isOpen) {
            return (
              <li key={id} aria-label={label} className="flex items-center gap-3 px-4 py-3">
                <div className="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
                  <span className="font-medium">{row.entry.name}</span>
                  <span className="text-footnote text-muted">{row.entry.players.join(" · ")}</span>
                </div>
                <Button variant="ghost" size="sm" aria-label={m.editTeam(label)} onClick={() => setOpen((o) => new Set(o).add(id))}>{t.edit}</Button>
              </li>
            );
          }
          return (
            <li key={id} aria-label={label} className="flex min-w-0 flex-col gap-3 px-4 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-footnote font-semibold text-secondary">{[m.unnamed(i + 1), u.source(row.source)].filter(Boolean).join(" · ")}</p>
                {(errors.length > 0 || toCheck || checked[i].duplicate) && <span className="rounded-full bg-warn px-2.5 py-[3px] text-footnote font-medium text-warn">{m.problem}</span>}
              </div>
              <Input label={t.teamName} value={row.entry.name} error={errors.includes("name") ? t.invalidName : undefined}
                onChange={(e) => change(id, { ...row, entry: { ...row.entry, name: e.target.value } })} />
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${prefix}-players-${id}`} className="text-footnote font-medium text-secondary">{t.players}</label>
                <textarea id={`${prefix}-players-${id}`} className={area} value={row.entry.players.join("\n")} aria-invalid={errors.includes("players") || undefined}
                  aria-describedby={`${prefix}-hint-${id}`} onChange={(e) => change(id, { ...row, entry: { ...row.entry, players: e.target.value.split(/\r?\n/) } })} />
                <p id={`${prefix}-hint-${id}`} className={cn("text-footnote", errors.includes("players") ? "font-medium text-danger" : "text-muted")}>{errors.includes("players") ? t.invalidPlayers : t.playersHint}</p>
              </div>
              {row.original && (
                <details>
                  <summary className="min-h-11 cursor-pointer py-2 text-footnote font-medium">{u.sourceText}</summary>
                  <pre className="whitespace-pre-wrap break-words text-footnote text-muted">{row.original}</pre>
                </details>
              )}
              {row.issues.length > 0 && <>
                <Notice kind="warning"><ul>{row.issues.map((issue) => <li key={issue}>{u.issue[issue]}</li>)}</ul></Notice>
                <label className="flex min-h-11 items-start gap-3 text-footnote">
                  <input type="checkbox" className="mt-1 size-5 shrink-0 accent-ink" checked={row.reviewed}
                    aria-invalid={result && toCheck ? true : undefined}
                    onChange={(e) => setItems((all) => all.map((x) => (x.id === id ? { id, row: { ...row, reviewed: e.target.checked } } : x)))} />
                  {u.reviewed}
                </label>
              </>}
              {checked[i].duplicate && <Notice kind="warning">{t.duplicate}</Notice>}
              <div className="flex flex-wrap gap-2">
                {!errors.length && !toCheck && <Button variant="outline" size="sm" onClick={() => setOpen((o) => { const n = new Set(o); n.delete(id); return n; })}>{m.done}</Button>}
                <Button variant="danger-outline" size="sm" onClick={() => remove(id)}>{m.removeRow}</Button>
              </div>
            </li>
          );
        })}
      </ul>
      <Button variant="outline" size="md" className="self-start" disabled={rows.length >= UPLOAD_LIMITS.rows} onClick={add}>{m.addRow}</Button>
      {duplicates && (
        <label className="flex min-h-11 items-start gap-3 text-footnote">
          <input type="checkbox" className="mt-1 size-5 shrink-0 accent-ink" checked={duplicatesReviewed} aria-invalid={result && !duplicatesReviewed ? true : undefined}
            onChange={(e) => setDuplicatesReviewed(e.target.checked)} />
          {t.reviewed}
        </label>
      )}
      <FormFooter error={result?.error}>
        {/* Another screen changed the draft (or locked it with the draw): reload the saved teams, as before (T1b). */}
        {(result?.error === t.stale || result?.error === t.locked) && <Button variant="outline" size="md" onClick={() => router.refresh()}>{t.reload}</Button>}
        <Button type="submit" size="lg" fullWidth disabled={pending}>{pending ? common.saving : m.save(rows.length)}</Button>
      </FormFooter>
    </form>
  );
}
