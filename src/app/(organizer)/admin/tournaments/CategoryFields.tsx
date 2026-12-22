"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { Button, Input, Notice, Section, Stepper, Toggle } from "@/components/ui";
import { AlertIcon, CheckIcon, PlusIcon } from "@/components/ui/icons";
import { useFocusFirstError } from "@/lib/forms/useFocusFirstError";
import { useT } from "@/lib/i18n/client";
import { compositionText, type CompositionCheck, type EventCategories } from "@/lib/tournament/roster";
import { saveCategoriesAction } from "./actions";

const selectClass = "min-h-11 w-full rounded-control border border-field bg-surface px-3 text-body text-ink focus-visible:outline-3 focus-visible:outline-focus";
type Row = { key: number; from: string | null; label: string };
/** RD-13: up to 8 categories (the RPC refuses more). */
const MAX_CATEGORIES = 8;
let nextKey = 0;

/**
 * T8 batch 5 (RD-13): Setup › Teams › "Player categories" (none by default), add, rename and
 * remove, and the optional "Each team has…" rule. The rule only warns. Saved through the event
 * settings RPC; a rename carries into the saved teams there.
 * Polish batch A: quick-pick chips (Beginner, Intermediate, Advanced) add a common label in one
 * tap; typing still works, the limit stays 8, and a label already in the list can't be added again.
 */
export function CategoriesForm({ tournamentId, revision, categories, onSaved, onSaveStart, onSaveFailed, saving = false }: {
  tournamentId: string; revision: number; categories: EventCategories; onSaved: (text: string) => void;
  /** fix-categories-upload: the Teams screen locks adding teams from the start of a save until the page has the new revision. */
  onSaveStart?: () => void; onSaveFailed?: () => void;
  /** Still saving after the action returned: the refreshed page hasn't landed yet. */
  saving?: boolean;
}) {
  const { tournamentTeams: m, tournament: t, common } = useT();
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [rows, setRows] = useState<Row[]>(() => categories.labels.map((label) => ({ key: nextKey++, from: label, label })));
  const [ruleOn, setRuleOn] = useState(!!categories.rule);
  const [counts, setCounts] = useState<Map<number, number>>(() =>
    new Map(rows.map((row) => [row.key, categories.rule?.[row.label] ?? 0])));
  const [tried, setTried] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const keys = rows.map((row) => row.label.trim().toLowerCase());
  const labelError = (row: Row, i: number) => {
    const length = [...row.label.trim()].length;
    if (!length || length > 40) return m.labelInvalid;
    return keys.indexOf(keys[i]) !== i ? m.labelRepeated : undefined;
  };
  const full = rows.length >= MAX_CATEGORIES;
  function addRow(label: string, focus: boolean) {
    const key = nextKey++;
    setRows((all) => [...all, { key, from: null, label }]);
    setCounts((c) => new Map(c).set(key, 0));
    if (focus) requestAnimationFrame(() => document.getElementById(`${id}-label-${key}`)?.focus());
  }
  const total = rows.reduce((n, row) => n + (counts.get(row.key) ?? 0), 0);
  const ruleError = !ruleOn || !rows.length ? undefined : total === 0 ? m.ruleEmpty : total > 64 ? m.ruleTooBig : undefined;
  const show = tried !== null;
  const invalid = rows.some((row, i) => labelError(row, i)) || !!ruleError;
  useFocusFirstError(formRef, tried, show && (invalid || !!error));

  function submit(e: FormEvent) {
    e.preventDefault();
    setTried(Date.now());
    setError("");
    if (invalid) return;
    const rule = ruleOn && rows.length
      ? Object.fromEntries(rows.filter((row) => (counts.get(row.key) ?? 0) > 0).map((row) => [row.label.trim(), counts.get(row.key)!]))
      : null;
    onSaveStart?.();
    start(async () => {
      try {
        const result = await saveCategoriesAction(tournamentId, revision, { labels: rows.map(({ from, label }) => ({ from, label })), rule });
        if (result.error) { setError(result.error); onSaveFailed?.(); } else onSaved(m.categoriesSaved);
      } catch { setError(t.error); onSaveFailed?.(); }
    });
  }

  return (
    <Section id="categories" label={m.categoriesTitle} footer={m.categoriesFooter}>
      <form ref={formRef} noValidate onSubmit={submit} aria-label={m.categoriesTitle} className="flex flex-col gap-4 rounded-group bg-surface p-4">
        {!rows.length && <p className="text-muted">{m.noCategories}</p>}
        {rows.map((row, i) => (
          <div key={row.key} className="flex items-end gap-2">
            <Input id={`${id}-label-${row.key}`} className="min-w-0 flex-1" label={m.categoryLabel(i + 1)} value={row.label} maxLength={60} error={show ? labelError(row, i) : undefined}
              onChange={(e) => setRows((all) => all.map((x) => (x.key === row.key ? { ...x, label: e.target.value } : x)))} />
            <Button variant="ghost" size="sm" className="mb-1 text-danger" aria-label={m.removeCategory(row.label.trim() || m.categoryLabel(i + 1))}
              onClick={() => setRows((all) => all.filter((x) => x.key !== row.key))}>{t.remove}</Button>
          </div>
        ))}
        <div className="flex flex-col gap-2" role="group" aria-labelledby={`${id}-quick`}>
          <p id={`${id}-quick`} className="text-footnote font-medium text-secondary">{m.quickAddLabel}</p>
          <div className="flex flex-wrap gap-2">
            {m.commonCategories.map((label) => {
              const added = keys.includes(label.toLowerCase());
              return (
                <Button key={label} variant="chip" size="sm" disabled={added || full} data-quick-category={label}
                  aria-label={added ? m.quickAdded(label) : m.quickAdd(label)} onClick={() => addRow(label, false)}>
                  {added ? <CheckIcon className="size-4" /> : <PlusIcon className="size-4" />}
                  {label}
                </Button>
              );
            })}
          </div>
        </div>
        <Button variant="outline" size="md" className="self-start" disabled={full} onClick={() => addRow("", true)}>{m.addCategory}</Button>
        {rows.length > 0 && <>
          <Toggle label={m.ruleLabel} description={m.ruleHint} checked={ruleOn} onCheckedChange={setRuleOn} />
          {ruleOn && (
            <fieldset className="flex min-w-0 flex-col gap-3" aria-describedby={`${id}-total`}>
              <legend className="sr-only">{m.ruleLabel}</legend>
              {rows.map((row, i) => {
                const label = row.label.trim() || m.categoryLabel(i + 1);
                return <Stepper key={row.key} label={m.ruleCount(label)} name={`rule-${row.key}`} min={0} max={64} defaultValue={counts.get(row.key) ?? 0}
                  decrementLabel={m.fewer(label)} incrementLabel={m.more(label)} onValueChange={(n) => setCounts((c) => new Map(c).set(row.key, n))} />;
              })}
              <p id={`${id}-total`} className="text-footnote text-secondary">{m.ruleTotal(total)}</p>
              {show && ruleError && <p className="text-footnote font-medium text-danger" data-form-error>{ruleError}</p>}
            </fieldset>
          )}
        </>}
        {error && <Notice kind="error" data-form-error>{error}</Notice>}
        <Button type="submit" variant="outline" size="md" className="self-start" disabled={pending || saving}>{pending || saving ? common.saving : m.saveCategories}</Button>
      </form>
    </Section>
  );
}

/** One category per player (same order as the players), for Add one team, Edit and the upload preview. */
export function PlayerCategoryFields({ idPrefix, players, categories, labels, onChange }: {
  idPrefix: string; players: string[]; categories: (string | null)[] | undefined; labels: string[]; onChange: (next: (string | null)[]) => void;
}) {
  const { tournamentTeams: m } = useT();
  const shown = players.map((player, i) => ({ player: player.trim(), i })).filter(({ player }) => player);
  if (!labels.length || !shown.length) return null;
  const set = (i: number, value: string) => onChange(players.map((_, j) => (j === i ? value || null : categories?.[j] ?? null)));
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1 text-footnote font-medium text-secondary">{m.playerCategories}</legend>
      {shown.map(({ player, i }) => (
        <div key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <label htmlFor={`${idPrefix}-cat-${i}`} className="min-w-0 flex-1 basis-32 [overflow-wrap:anywhere]">
            <span className="sr-only">{m.playerCategory(player)}</span>
            <span aria-hidden="true">{player}</span>
          </label>
          <select id={`${idPrefix}-cat-${i}`} className={`${selectClass} max-w-full flex-1 basis-40`} value={categories?.[i] ?? ""} onChange={(e) => set(i, e.target.value)}>
            <option value="">{m.notSet}</option>
            {labels.map((label) => <option key={label} value={label}>{label}</option>)}
          </select>
        </div>
      ))}
    </fieldset>
  );
}

/** RD-13: a team that breaks the rule, in words ("2 Intermediate, 4 Beginner — rule says 3 + 3"). Never blocks. */
export function CompositionChip({ check }: { check: CompositionCheck }) {
  const { tournamentTeams: m } = useT();
  return (
    <span data-composition="" className="inline-flex max-w-full items-start gap-1.5 self-start rounded-control bg-warn px-2.5 py-1 text-footnote font-medium text-warn [overflow-wrap:anywhere]">
      <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
      {compositionText(check, m)}
    </span>
  );
}
