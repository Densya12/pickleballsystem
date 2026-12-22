"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Notice, SavedToast, Section, SegmentedTabs } from "@/components/ui";
import { useFocusFirstError } from "@/lib/forms/useFocusFirstError";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { checkRoster, compositionCheck, NO_CATEGORIES, parseRoster, playersText, type EventCategories, type RosterEntry, type RosterTeam } from "@/lib/tournament/roster";
import type { UploadRow } from "@/lib/tournament/upload/types";
import { importRosterAction, removeTeamAction, saveTeamAction, type TournamentResult } from "./actions";
import { CategoriesForm, CompositionChip, PlayerCategoryFields } from "./CategoryFields";
import { RosterPreview } from "./RosterPreview";
import { UploadRoster } from "./UploadRoster";

const textAreaClass = "min-h-28 w-full rounded-control border border-field bg-surface px-3.5 py-3 text-body text-ink focus-visible:outline-3 focus-visible:outline-focus disabled:opacity-60 aria-[invalid=true]:border-danger";
const splitPlayers = (s: string) => s.split(/\r?\n/).map((p) => p.trim());
type Way = "upload" | "paste" | "one";

/**
 * D46/D48: the draft has Upload, Paste and Add one team. With an empty roster,
 * the import comes first. The editor is
 * re-mounted on every saved revision, so the "saved" toast lives one level up.
 */
export function TeamsScreen({ tournamentId, revision, teams, expectedPlayers, categories = NO_CATEGORIES }: {
  tournamentId: string; revision: number; teams: RosterTeam[]; expectedPlayers?: number | null; categories?: EventCategories;
}) {
  const { tournamentTeams: m } = useT();
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const saved = (text: string) => setToast({ text, key: Date.now() });
  /*
   * fix-categories-upload: both editors below remount on a new revision, and the action returns
   * before the refreshed page (new categories, new revision) lands. A categories save therefore
   * locks the roster from its start until that page is here, and says "saved" only then: a file is
   * never chosen into an editor that is about to be replaced, or read without the new categories.
   */
  const [categoriesSave, setCategoriesSave] = useState<{ from: number; done: boolean } | null>(null);
  if (categoriesSave?.done && revision > categoriesSave.from) {
    setCategoriesSave(null);
    setToast({ text: m.categoriesSaved, key: revision });
  }
  return <>
    <RosterEditor key={revision} tournamentId={tournamentId} revision={revision} teams={teams} expectedPlayers={expectedPlayers} categories={categories} onSaved={saved} busy={!!categoriesSave} />
    {/* T8 batch 5: after the roster, so the first thing on a new draft is still adding teams. */}
    <div className="mt-8"><CategoriesForm key={revision} tournamentId={tournamentId} revision={revision} categories={categories} saving={!!categoriesSave}
      onSaveStart={() => setCategoriesSave({ from: revision, done: false })} onSaveFailed={() => setCategoriesSave(null)}
      onSaved={() => setCategoriesSave((save) => save && { ...save, done: true })} /></div>
    {/* A new preview can open while the toast is still up: keep it clear of the sticky "Save N teams" footer. */}
    <SavedToast message={toast?.text ?? ""} showKey={toast?.key ?? null} aboveFooter />
  </>;
}

function RosterEditor({ tournamentId, revision, teams, onSaved, expectedPlayers, categories, busy = false }: {
  tournamentId: string; revision: number; teams: RosterTeam[]; expectedPlayers?: number | null; categories: EventCategories; onSaved: (text: string) => void;
  /** A categories save is on its way: every control waits (one disabled fieldset), and says why. */
  busy?: boolean;
}) {
  const { tournament: t, tournamentTeams: m } = useT();
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [way, setWay] = useState<Way>("upload");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const savedChecks = checkRoster(teams);
  const full = teams.length >= 64;

  function remove(team: RosterTeam) {
    setError("");
    start(async () => {
      try {
        const result = await removeTeamAction(tournamentId, revision, team.id);
        if (result.error) setError(result.error); else onSaved(m.teamRemoved(team.name));
      } catch { setError(t.error); }
    });
  }

  const roster = (
    <Section id="roster" label={`${t.roster} · ${t.count(teams.length)}`}>
      <p className="mb-3 text-footnote text-muted">{t.rosterHint}</p>
      {!teams.length ? <p className="text-muted">{t.rosterEmpty}</p> : (
        <ul className="divide-y divide-hairline overflow-hidden rounded-group bg-surface">
          {teams.map((team, i) => <li key={team.id} aria-label={team.name} className="flex flex-col gap-2 px-4 py-3">
            {editing === team.id ? (
              <TeamForm tournamentId={tournamentId} revision={revision} teams={teams} team={team} categories={categories} onCancel={() => setEditing(null)} onSaved={() => onSaved(m.teamSaved)} />
            ) : <>
              {/* At large text the buttons move under the name instead of squeezing it. */}
              <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                <div className="flex min-w-[min(100%,12rem)] flex-1 flex-col [overflow-wrap:anywhere]">
                  <span className="font-medium">{team.name}</span>
                  <span className="text-footnote text-muted">{playersText(team)}</span>
                </div>
                <div className="flex max-w-full flex-wrap gap-1">
                  <Button variant="ghost" size="sm" aria-label={m.editTeam(team.name)} disabled={pending} onClick={() => setEditing(team.id)}>{t.edit}</Button>
                  <Button variant="ghost" size="sm" className="text-danger" disabled={pending} onClick={() => setRemoving(team.id)}>{t.remove}</Button>
                </div>
              </div>
              {(() => { const check = compositionCheck(team, categories); return check && <CompositionChip check={check} />; })()}
              {savedChecks[i].duplicate && <Notice kind="warning">{t.duplicate}</Notice>}
              {removing === team.id && <div className="flex flex-col gap-2">
                <p>{t.removeQuestion(team.name)}</p>
                <div className="flex gap-2"><Button variant="danger-outline" size="sm" disabled={pending} onClick={() => remove(team)}>{t.confirmRemove}</Button><Button variant="ghost" size="sm" onClick={() => setRemoving(null)}>{t.cancel}</Button></div>
              </div>}
            </>}
          </li>)}
        </ul>
      )}
    </Section>
  );

  return <fieldset disabled={busy} className="m-0 flex min-w-0 flex-col gap-8 border-0 p-0">
    <div role="status" className="empty:hidden">{busy && <Notice kind="info" live={false}>{m.categoriesSaving}</Notice>}</div>
    {error && <Notice kind="error">{error}</Notice>}
    {error === t.stale && <Button variant="outline" onClick={() => router.refresh()}>{t.reload}</Button>}
    {teams.length > 0 && roster}

    {full ? <Notice kind="info">{t.limit}</Notice> : (
      <Section id="add-teams" label={m.addTitle}>
        <SegmentedTabs label={m.addTitle} value={way} onValueChange={setWay} className="mb-4 w-full [&>button]:basis-auto"
          options={(["upload", "paste", "one"] as const).map(value => ({ value, label: m.ways[value] }))} />
        {way === "upload" && <UploadRoster tournamentId={tournamentId} revision={revision} teams={teams} expectedPlayers={expectedPlayers} categories={categories} onSaved={(n) => onSaved(m.savedTeams(n))} />}
        {way === "paste" && <PastePanel tournamentId={tournamentId} revision={revision} teams={teams} categories={categories} onSaved={(n) => onSaved(m.savedTeams(n))} />}
        {way === "one" && <div className="rounded-group bg-surface p-4"><TeamForm tournamentId={tournamentId} revision={revision} teams={teams} categories={categories} onSaved={() => onSaved(m.teamSaved)} /></div>}
      </Section>
    )}
    {teams.length === 0 && roster}
  </fieldset>;
}

/** Paste a list: one team per line, "Team | Player | Player". Same preview as an upload. */
function PastePanel({ tournamentId, revision, teams, categories, onSaved }: { tournamentId: string; revision: number; teams: RosterTeam[]; categories: EventCategories; onSaved: (n: number) => void }) {
  const { tournament: t, tournamentTeams: m } = useT();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<{ rows: UploadRow[]; key: number } | null>(null);
  const lines = text.trim().split(/\r?\n/);
  return <div className="flex flex-col gap-4">
    <div className="flex flex-col gap-1.5">
      <label htmlFor="paste-roster-text" className="text-footnote font-medium text-secondary">{t.paste}</label>
      <textarea id="paste-roster-text" className={textAreaClass} value={text} aria-describedby="paste-hint" onChange={(e) => { setText(e.target.value); setPreview(null); }} />
      <p id="paste-hint" className="text-footnote text-muted">{t.pasteHint}{categories.labels.length > 0 && ` ${m.pasteCategories(categories.labels[0])}`}</p>
    </div>
    <Button variant="outline" size="md" className="self-start" onClick={() => setPreview({ key: Date.now(), rows: parseRoster(text, categories.labels).map((entry, i) => ({ entry, source: { row: i + 1 }, original: lines[i] ?? "", issues: [], reviewed: false })) })}>{t.preview}</Button>
    {preview && (
      <RosterPreview key={preview.key} initial={preview.rows} existing={teams} categories={categories}
        onSave={async (rows) => {
          const result = await importRosterAction(tournamentId, revision, rows.map((r) => r.entry));
          if (!result.error) onSaved(rows.length);
          return result;
        }} />
    )}
  </div>;
}

/**
 * One team by hand, or editing a saved one (pattern C, PD-15): no errors
 * before Save; Save stays enabled and, when pressed, says what to fix by
 * the field. A possible duplicate is a warning, kept with a tick.
 */
function TeamForm({ tournamentId, revision, teams, team, categories, onCancel, onSaved }: {
  tournamentId: string; revision: number; teams: RosterTeam[]; team?: RosterTeam; categories: EventCategories; onCancel?: () => void; onSaved: () => void;
}) {
  const { tournament: t, tournamentTeams: m, common } = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(team?.name ?? "");
  const [players, setPlayers] = useState(team?.players.join("\n") ?? "");
  // T8 batch 5: one category per player line, kept by line while the names are typed.
  const [cats, setCats] = useState<(string | null)[]>(team?.categories ?? []);
  const [ack, setAck] = useState(false);
  const [tried, setTried] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const entry: RosterEntry = { name, players: splitPlayers(players), categories: categories.labels.length ? cats : undefined };
  const composition = compositionCheck(entry, categories);
  const check = checkRoster([entry], teams.filter((x) => x.id !== team?.id))[0];
  const show = tried !== null;
  const nameError = show && check.errors.includes("name") ? t.invalidName : undefined;
  const playersError = show && check.errors.includes("players") ? t.invalidPlayers : undefined;
  const ackError = show && check.duplicate && !ack ? m.ackRequired : undefined;
  useFocusFirstError(formRef, tried, !!(nameError || playersError || ackError || error));

  function submit(e: FormEvent) {
    e.preventDefault();
    setTried((n) => (n ?? 0) + 1);
    setError("");
    if (check.errors.length || (check.duplicate && !ack)) return;
    start(async () => {
      try {
        const result: TournamentResult = await saveTeamAction(tournamentId, revision, entry, team?.id);
        if (result.error) setError(result.error); else onSaved();
      } catch { setError(t.error); }
    });
  }

  return <form ref={formRef} noValidate onSubmit={submit} aria-label={team ? m.editTeam(team.name) : m.oneTitle} className="flex flex-col gap-3">
    <Input label={t.teamName} value={name} onChange={(e) => { setName(e.target.value); setAck(false); }} error={nameError} maxLength={200} />
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`team-players-${team?.id ?? "new"}`} className="text-footnote font-medium text-secondary">{t.players}</label>
      <textarea id={`team-players-${team?.id ?? "new"}`} value={players} onChange={(e) => { setPlayers(e.target.value); setAck(false); }} className={textAreaClass}
        aria-invalid={playersError ? true : undefined} aria-describedby={`team-players-${team?.id ?? "new"}-hint`} />
      <p id={`team-players-${team?.id ?? "new"}-hint`} className={cn("text-footnote", playersError ? "font-medium text-danger" : "text-muted")}>{playersError ?? t.playersHint}</p>
    </div>
    <PlayerCategoryFields idPrefix={`team-${team?.id ?? "new"}`} players={entry.players} categories={cats} labels={categories.labels} onChange={setCats} />
    {composition && entry.players.some((p) => p.trim()) && <CompositionChip check={composition} />}
    {check.duplicate && <>
      <Notice kind="warning">{t.duplicate}</Notice>
      <label className="flex min-h-11 items-start gap-3 text-footnote">
        <input type="checkbox" className="mt-1 size-5 shrink-0 accent-ink" checked={ack} onChange={(e) => setAck(e.target.checked)} aria-invalid={ackError ? true : undefined} />
        <span className="flex flex-col">{t.reviewed}{ackError && <span className="font-medium text-danger">{ackError}</span>}</span>
      </label>
    </>}
    {error && <Notice kind="error" data-form-error>{error}</Notice>}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" variant={team ? "outline" : "primary"} size="md" disabled={pending}>{pending ? common.saving : t.saveEntry}</Button>
      {onCancel && <Button variant="ghost" size="md" onClick={onCancel}>{t.cancel}</Button>}
    </div>
  </form>;
}
