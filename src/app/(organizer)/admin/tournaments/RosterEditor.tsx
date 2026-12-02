"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Notice, Section } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { checkRoster, parseRoster, type RosterEntry, type RosterTeam } from "@/lib/tournament/roster";
import { importRosterAction, removeTeamAction, saveTeamAction, type TournamentResult } from "./actions";

import { UploadRoster } from "./UploadRoster";

const textAreaClass = "min-h-28 w-full rounded-control border border-field bg-surface px-3.5 py-3 text-body text-ink focus-visible:outline-3 focus-visible:outline-focus disabled:opacity-60";
function PlayerField({ value, onChange, label, hint, error, id }: { value: string; onChange: (s: string) => void; label: string; hint: string; error?: string; id: string }) {
  return <div className="flex flex-col gap-1.5">
    <label htmlFor={id} className="text-sm font-medium text-secondary">{label}</label>
    <textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} className={textAreaClass} aria-invalid={!!error} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`} />
    <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p>
    {error && <p id={`${id}-error`} className="text-sm text-danger">{error}</p>}
  </div>;
}
const splitPlayers = (s: string) => s.split(/\r?\n/).map((p) => p.trim());

export function RosterEditor({ tournamentId, revision, teams }: { tournamentId: string; revision: number; teams: RosterTeam[] }) {
  const { tournament: t } = useT();
  const router = useRouter();
  const [editing, setEditing] = useState<RosterTeam | "new" | null>(null);
  const [name, setName] = useState("");
  const [players, setPlayers] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const [paste, setPaste] = useState("");
  const [preview, setPreview] = useState<RosterEntry[] | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [editReviewed, setEditReviewed] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const checked = checkRoster(preview ?? [], teams);
  const tooMany = preview !== null && (!preview.length || preview.length + teams.length > 64);
  const invalid = tooMany || checked.some((r) => r.errors.length);
  const duplicates = checked.some((r) => r.duplicate);
  const editCheck = checkRoster([{ name, players: splitPlayers(players) }], teams.filter((r) => typeof editing !== "object" || !editing || r.id !== editing.id))[0];
  const savedChecks = checkRoster(teams);

  function run(task: () => Promise<TournamentResult>) {
    setError("");
    start(async () => {
      try {
        const result = await task();
        if (result.error) setError(result.error);
      } catch { setError(t.error); }
    });
  }
  function begin(entry: RosterTeam | "new") {
    setEditing(entry); setName(entry === "new" ? "" : entry.name); setPlayers(entry === "new" ? "" : entry.players.join("\n")); setEditReviewed(false); setError("");
  }
  function updatePreview(index: number, entry: RosterEntry) {
    setPreview((rows) => rows!.map((row, i) => i === index ? entry : row)); setReviewed(false);
  }
  const warning = (duplicate: boolean): ReactNode => duplicate ? <Notice kind="warning">{t.duplicate}</Notice> : null;
  const acknowledgement = (editingEntry = false) => <label className="flex items-start gap-3 text-sm"><input className="mt-1 size-5 shrink-0 accent-ink" type="checkbox" checked={editingEntry ? editReviewed : reviewed} onChange={(e) => editingEntry ? setEditReviewed(e.target.checked) : setReviewed(e.target.checked)} />{t.reviewed}</label>;

  return <div className="flex flex-col gap-6">
    {error && <Notice kind="error">{error}</Notice>}
    {error === t.stale && <Button variant="outline" onClick={() => router.refresh()}>{t.reload}</Button>}
    <Section id="roster" label={`${t.roster} · ${t.count(teams.length)}`}>
      <p className="mb-3 text-sm text-muted">{t.rosterHint}</p>
      <fieldset disabled={pending} className="flex min-w-0 flex-col gap-3">
        {!teams.length && <p className="text-muted">{t.rosterEmpty}</p>}
        <ul className="divide-y divide-hairline">
          {teams.map((team, i) => <li key={team.id} aria-label={team.name} className="flex flex-col gap-2 py-3">
            <span className="font-medium [overflow-wrap:anywhere]">{team.name}</span>
            <p className="text-sm text-muted [overflow-wrap:anywhere]">{team.players.join(" · ")}</p>
            {warning(savedChecks[i].duplicate)}
            <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => begin(team)}>{t.edit}</Button><Button variant="danger" size="sm" onClick={() => setRemoving(team.id)}>{t.remove}</Button></div>
            {removing === team.id && <div className="flex flex-col gap-2"><p>{t.removeQuestion(team.name)}</p><div className="flex gap-2"><Button variant="danger-outline" onClick={() => run(() => removeTeamAction(tournamentId, revision, team.id))}>{t.confirmRemove}</Button><Button variant="ghost" onClick={() => setRemoving(null)}>{t.cancel}</Button></div></div>}
          </li>)}
        </ul>
        {editing === null ? <Button variant="outline" disabled={teams.length >= 64} onClick={() => begin("new")}>{t.add}</Button> : <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); run(() => saveTeamAction(tournamentId, revision, { name, players: splitPlayers(players) }, editing === "new" ? undefined : editing.id)); }}>
          <Input label={t.teamName} value={name} onChange={(e) => { setName(e.target.value); setEditReviewed(false); }} error={editCheck.errors.includes("name") ? t.invalidName : undefined} />
          <PlayerField id="entry-players" label={t.players} hint={t.playersHint} value={players} onChange={(s) => { setPlayers(s); setEditReviewed(false); }} error={editCheck.errors.includes("players") ? t.invalidPlayers : undefined} />
          {warning(editCheck.duplicate)}
          {editCheck.duplicate && acknowledgement(true)}
          <div className="flex flex-wrap gap-2"><Button type="submit" variant="outline" disabled={!!editCheck.errors.length || (editCheck.duplicate && !editReviewed)}>{pending ? t.saving : t.saveEntry}</Button><Button variant="ghost" onClick={() => setEditing(null)}>{t.cancel}</Button></div>
        </form>}
      </fieldset>
    </Section>
    <UploadRoster tournamentId={tournamentId} revision={revision} teams={teams} />
    <Section id="paste-roster" label={t.pasteTitle}>
      <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
        <label htmlFor="paste-roster-text" className="text-sm font-medium text-secondary">{t.paste}</label>
        <textarea id="paste-roster-text" className={textAreaClass} value={paste} aria-describedby="paste-hint" onChange={(e) => { setPaste(e.target.value); setPreview(null); setReviewed(false); }} />
        <p id="paste-hint" className="text-xs text-muted">{t.pasteHint}</p>
        <Button variant="outline" onClick={() => { setPreview(parseRoster(paste)); setReviewed(false); setError(""); }}>{t.preview}</Button>
        {preview !== null && <section aria-label={t.previewTitle} className="flex flex-col gap-4">
          <h3 className="font-semibold">{t.previewTitle}</h3><p className="text-sm text-muted">{t.importHint}</p>
          {tooMany && <Notice kind="error">{t.limit}</Notice>}
          {invalid && <Notice kind="error">{t.importInvalid}</Notice>}
          {checked.map((row, i) => <div key={i} className="flex flex-col gap-3 border-b border-hairline pb-4" role="group" aria-label={t.row(i + 1)}>
            <h4 className="text-sm font-semibold">{t.row(i + 1)}</h4>
            <Input label={t.teamName} value={row.entry.name} onChange={(e) => updatePreview(i, { ...row.entry, name: e.target.value })} error={row.errors.includes("name") ? t.invalidName : undefined} />
            <PlayerField id={`preview-players-${i}`} label={t.players} hint={t.playersHint} value={row.entry.players.join("\n")} onChange={(s) => updatePreview(i, { ...row.entry, players: splitPlayers(s) })} error={row.errors.includes("players") ? t.invalidPlayers : undefined} />
            {warning(row.duplicate)}
          </div>)}
          {duplicates && acknowledgement()}
          <Button variant="primary" size="lg" disabled={invalid || (duplicates && !reviewed)} onClick={() => run(() => importRosterAction(tournamentId, revision, preview))}>{pending ? t.saving : t.import}</Button>
        </section>}
      </fieldset>
    </Section>
  </div>;
}
