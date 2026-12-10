"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, FormFooter, Input, Notice, Section } from "@/components/ui";
import { AlertIcon } from "@/components/ui/icons";
import { useFocusFirstError } from "@/lib/forms/useFocusFirstError";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { checkRoster, compositionCheck, compositionText, NO_CATEGORIES, playersText, rosterReview, type EventCategories, type RosterEntry } from "@/lib/tournament/roster";
import { reviewError, UPLOAD_LIMITS, type UploadRow } from "@/lib/tournament/upload/types";
import type { TournamentResult } from "./actions";
import { PlayerCategoryFields } from "./CategoryFields";

const area = "min-h-24 w-full rounded-control border border-field bg-surface px-3.5 py-3 text-body text-ink focus-visible:outline-3 focus-visible:outline-focus aria-[invalid=true]:border-danger";
type Item = { id: number; row: UploadRow };
let nextId = 0;
const wrap = (row: UploadRow): Item => ({ id: nextId++, row });

/**
 * D48: upload groups review suggestions above the other teams. Paste keeps
 * its T7 preview. Both use the T1/T1b validation and review gates, which the
 * import action checks again on the server.
 */
export function RosterPreview({ initial, existing, onSave, expectedPlayers, categories = NO_CATEGORIES }: {
  initial: UploadRow[];
  existing: RosterEntry[];
  expectedPlayers?: number | null;
  /** T8 batch 5: the event's categories; with a rule, each team's mix is checked (advisory only). */
  categories?: EventCategories;
  onSave: (rows: UploadRow[], duplicatesReviewed: boolean) => Promise<TournamentResult>;
}) {
  const { tournamentTeams: m, tournament: t, rosterUpload: u, common } = useT();
  const prefix = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const [items, setItems] = useState<Item[]>(() => initial.map(wrap));
  const rows = items.map((i) => i.row);
  const entries = rows.map((row) => row.entry);
  const checked = checkRoster(entries, existing);
  const review = expectedPlayers === undefined ? null : rosterReview(entries, existing, expectedPlayers);
  const mixes = entries.map((entry) => compositionCheck(entry, categories));
  const requiresReview = (i: number) => !!checked[i].errors.length || (rows[i].issues.length > 0 && !rows[i].reviewed) || checked[i].duplicate;
  const hasProblem = (i: number) => {
    const advisory = review?.rows[i];
    return requiresReview(i) || !!mixes[i] || !!rows[i].unknownCategories?.length
      || !!(advisory && (advisory.size || advisory.teamRepeated || advisory.playersRepeated.length));
  };
  // Keep the editor in its current group while typing, even if an edit resolves the warning.
  const [open, setOpen] = useState<Map<number, boolean>>(() =>
    new Map(review ? [] : items.filter((_, i) => requiresReview(i)).map(({ id }) => [id, true] as const)),
  );
  const [duplicatesReviewed, setDuplicatesReviewed] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ error: string; key: number } | null>(null);
  const duplicates = checked.some((r) => r.duplicate);
  const problems = items.filter((_, i) => hasProblem(i)).length;
  const players = review?.totalPlayers ?? rows.reduce((n, r) => n + r.entry.players.filter((p) => p.trim()).length, 0);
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
    setOpen((o) => new Map(o).set(item.id, true));
    setDuplicatesReviewed(false);
    setResult(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = reviewError(rows, existing, duplicatesReviewed);
    if (problem) {
      setOpen((o) => new Map([...o, ...items.filter((_, i) => requiresReview(i)).map(({ id }) => [id, true] as const)]));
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

  function renderRow({ id, row }: Item, i: number) {
    const label = row.entry.name.trim() || m.unnamed(i + 1);
    const errors = checked[i].errors;
    const toCheck = row.issues.length > 0 && !row.reviewed;
    const isOpen = open.has(id) || (!review && !!errors.length);
    const advisory = review?.rows[i];
    const warning = [
      errors.includes("name") ? t.invalidName : "",
      errors.includes("players") ? t.invalidPlayers : "",
      advisory?.size && review?.expected != null ? m.sizeWarning(advisory.count, review.expected) : "",
      mixes[i] ? compositionText(mixes[i], m) : "",
      row.unknownCategories?.length ? m.unknownCategories(row.unknownCategories) : "",
      advisory?.teamRepeated ? m.repeatedTeam : "",
      ...(advisory?.playersRepeated.map(({ player, other }) => m.repeatedPlayer(player, other)) ?? []),
      toCheck ? row.issues.map((issue) => u.issue[issue]).join(" ") : "",
      checked[i].duplicate && !advisory?.teamRepeated && !advisory?.playersRepeated.length ? t.duplicate : "",
    ].filter(Boolean);
    if (!isOpen) {
      return (
        <li key={id} aria-label={label} className="flex items-start gap-2 px-4 py-3">
          {!!warning.length && <span className="mt-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-warn text-warn"><AlertIcon className="size-4" /></span>}
          <div className="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
            <span className="font-medium">{label}</span>
            <span className="text-footnote text-muted">
              {warning.length ? warning.map((line) => <span key={line} className="block">{line}</span>) : playersText(row.entry)}
            </span>
          </div>
          <Button variant="ghost" size="sm" className={warning.length ? "text-tint" : undefined} aria-label={warning.length ? m.fixTeam(label) : m.editTeam(label)} onClick={() => {
            setOpen((o) => new Map(o).set(id, hasProblem(i)));
            requestAnimationFrame(() => document.getElementById(`${prefix}-team-${id}`)?.focus());
          }}>{warning.length ? m.fix : t.edit}</Button>
        </li>
      );
    }
    return (
      <li key={id} aria-label={label} className="flex min-w-0 flex-col gap-3 px-4 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-footnote font-semibold text-secondary [overflow-wrap:anywhere]">{[m.unnamed(i + 1), u.source(row.source)].filter(Boolean).join(" · ")}</p>
          {(errors.length > 0 || toCheck || checked[i].duplicate) && <span className="rounded-full bg-warn px-2.5 py-[3px] text-footnote font-medium text-warn">{m.problem}</span>}
        </div>
        <Input id={`${prefix}-team-${id}`} label={t.teamName} value={row.entry.name} error={errors.includes("name") ? t.invalidName : undefined}
          onChange={(e) => change(id, { ...row, entry: { ...row.entry, name: e.target.value } })} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${prefix}-players-${id}`} className="text-footnote font-medium text-secondary">{t.players}</label>
          <textarea id={`${prefix}-players-${id}`} className={area} value={row.entry.players.join("\n")} aria-invalid={errors.includes("players") || undefined}
            aria-describedby={`${prefix}-hint-${id}`} onChange={(e) => change(id, { ...row, entry: { ...row.entry, players: e.target.value.split(/\r?\n/) } })} />
          <p id={`${prefix}-hint-${id}`} className={cn("text-footnote", errors.includes("players") ? "font-medium text-danger" : "text-muted")}>{errors.includes("players") ? t.invalidPlayers : t.playersHint}</p>
        </div>
        <PlayerCategoryFields idPrefix={`${prefix}-${id}`} players={row.entry.players} categories={row.entry.categories} labels={categories.labels}
          onChange={(next) => change(id, { ...row, entry: { ...row.entry, categories: next } })} />
        {row.original && (
          <details>
            <summary className="min-h-11 cursor-pointer py-2 text-footnote font-medium">{u.sourceText}</summary>
            <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] text-footnote text-muted">{row.original}</pre>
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
        {(mixes[i] || row.unknownCategories?.length) && <div className="text-footnote text-secondary [overflow-wrap:anywhere]">
          {mixes[i] && <p>{compositionText(mixes[i], m)}</p>}
          {row.unknownCategories?.length ? <p>{m.unknownCategories(row.unknownCategories)}</p> : null}
        </div>}
        {review && advisory && <div className="text-footnote text-secondary [overflow-wrap:anywhere]">
          {advisory.size && review.expected !== null && <p>{m.sizeWarning(advisory.count, review.expected)}</p>}
          {advisory.teamRepeated && <p>{m.repeatedTeam}</p>}
          {advisory.playersRepeated.map(({ player, other }) => <p key={player}>{m.repeatedPlayer(player, other)}</p>)}
        </div>}
        {checked[i].duplicate && <Notice kind="warning">{t.duplicate}</Notice>}
        <div className="flex flex-wrap gap-2">
          {!errors.length && !toCheck && <Button variant="outline" size="sm" onClick={() => setOpen((o) => { const n = new Map(o); n.delete(id); return n; })}>{m.done}</Button>}
          <Button variant="danger-outline" size="sm" onClick={() => remove(id)}>{m.removeRow}</Button>
        </div>
      </li>
    );
  }

  const listStyle = "divide-y divide-separator rounded-group bg-surface";
  const problemGroup = new Set(items.filter(({ id }, i) => open.get(id) ?? hasProblem(i)).map(({ id }) => id));
  return (
    <form ref={formRef} noValidate onSubmit={submit} aria-label={m.previewTitle} className="flex min-w-0 flex-col gap-4">
      {review ? (
        <div role="status" className="flex items-center gap-4 rounded-group bg-accent-soft px-4 py-4 text-on-accent-soft">
          <div aria-hidden="true" className="flex size-[52px] shrink-0 items-center justify-center rounded-full"
            style={{ background: `conic-gradient(currentColor ${rows.length ? (rows.length - problems) / rows.length * 100 : 0}%, var(--background-color-chip) 0)` }}>
            <span className="size-[42px] rounded-full bg-accent-soft" />
          </div>
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <h3 className="text-title3 font-semibold">{m.lookRight(rows.length - problems, rows.length)}</h3>
            <p className="text-subhead">{m.playerCount(players)}{review.expected !== null && ` · ${m.perTeam(review.expected)}`}</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <h3 className="text-title3">{m.previewTitle}</h3>
          <p className="font-semibold" role="status">{m.summary(rows.length, players, problems)}</p>
          <p className="text-footnote text-muted">{m.previewHint}</p>
        </div>
      )}
      {rows.length + existing.length > 64 || rows.length > UPLOAD_LIMITS.rows ? <Notice kind="error">{t.limit}</Notice> : null}

      {review ? (
        <>
          <Section id={`${prefix}-problems`} label={m.needsLook(problems)}
            footer={`${m.checkResults(rows.length, review.fromEvent ? m.eventSize : review.expected === null ? m.noTeamSize : m.usualSize)}${categories.rule ? ` ${m.ruleChecked}` : ""}`}>
            {problemGroup.size > 0 && <ul className={listStyle}>{items.map((item, i) => problemGroup.has(item.id) && renderRow(item, i))}</ul>}
          </Section>
          {items.length > problemGroup.size && (
            <details className="rounded-group bg-surface">
              <summary className="min-h-11 cursor-pointer px-4 py-3 font-medium">{m.otherTeams}</summary>
              <ul className={listStyle}>{items.map((item, i) => !problemGroup.has(item.id) && renderRow(item, i))}</ul>
            </details>
          )}
        </>
      ) : <ul className={listStyle}>{items.map(renderRow)}</ul>}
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
