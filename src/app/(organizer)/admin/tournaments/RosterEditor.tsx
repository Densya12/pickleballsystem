"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Notice, SavedToast, Section } from "@/components/ui";
import { useFocusFirstError } from "@/lib/forms/useFocusFirstError";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { checkRoster, parseRoster, type RosterEntry, type RosterTeam } from "@/lib/tournament/roster";
import type { UploadRow } from "@/lib/tournament/upload/types";
import { importRosterAction, removeTeamAction, saveTeamAction, type TournamentResult } from "./actions";
import { RosterPreview } from "./RosterPreview";
import { UploadRoster } from "./UploadRoster";

const textAreaClass = "min-h-28 w-full rounded-control border border-field bg-surface px-3.5 py-3 text-body text-ink focus-visible:outline-3 focus-visible:outline-focus disabled:opacity-60 aria-[invalid=true]:border-danger";
const splitPlayers = (s: string) => s.split(/\r?\n/).map((p) => p.trim());
type Way = "upload" | "paste" | "one";

/**
 * T7 step 13 (D46): the draft's Teams. The saved list first, then Add teams:
 * Upload a list (the main way), Paste a list, or Add one team. The editor is
 * re-mounted on every saved revision, so the "saved" toast lives one level up.
 */
export function TeamsScreen({ tournamentId, revision, teams }: { tournamentId: string; revision: number; teams: RosterTeam[] }) {
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  return <>
    <RosterEditor key={revision} tournamentId={tournamentId} revision={revision} teams={teams} onSaved={(text) => setToast({ text, key: Date.now() })} />
    {/* A new preview can open while the toast is still up: keep it clear of the sticky "Save N teams" footer. */}
    <SavedToast message={toast?.text ?? ""} showKey={toast?.key ?? null} aboveFooter />
  </>;
}

function RosterEditor({ tournamentId, revision, teams, onSaved }: { tournamentId: string; revision: number; teams: RosterTeam[]; onSaved: (text: string) => void }) {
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

  return <div className="flex flex-col gap-8">
    {error && <Notice kind="error">{error}</Notice>}
    {error === t.stale && <Button variant="outline" onClick={() => router.refresh()}>{t.reload}</Button>}
    <Section id="roster" label={`${t.roster} · ${t.count(teams.length)}`}>
      <p className="mb-3 text-footnote text-muted">{t.rosterHint}</p>
      {!teams.length ? <p className="text-muted">{t.rosterEmpty}</p> : (
        <ul className="divide-y divide-hairline overflow-hidden rounded-group bg-surface">
          {teams.map((team, i) => <li key={team.id} aria-label={team.name} className="flex flex-col gap-2 px-4 py-3">
            {editing === team.id ? (
              <TeamForm tournamentId={tournamentId} revision={revision} teams={teams} team={team} onCancel={() => setEditing(null)} onSaved={() => onSaved(m.teamSaved)} />
            ) : <>
              <div className="flex items-start gap-3">
                <div className="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
                  <span className="font-medium">{team.name}</span>
                  <span className="text-footnote text-muted">{team.players.join(" · ")}</span>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button variant="ghost" size="sm" aria-label={m.editTeam(team.name)} disabled={pending} onClick={() => setEditing(team.id)}>{t.edit}</Button>
                  <Button variant="ghost" size="sm" className="text-danger" disabled={pending} onClick={() => setRemoving(team.id)}>{t.remove}</Button>
                </div>
              </div>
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

    {full ? <Notice kind="info">{t.limit}</Notice> : (
      <Section id="add-teams" label={m.addTitle}>
        <div role="group" aria-label={m.addTitle} className="mb-4 flex flex-wrap gap-1 self-start rounded-full bg-chip p-1">
          {(["upload", "paste", "one"] as const).map((key) => (
            <button key={key} type="button" aria-pressed={way === key} onClick={() => setWay(key)}
              className={cn("touch-target min-h-9 rounded-full px-3.5 text-footnote font-medium focus-visible:outline-3 focus-visible:outline-focus", way === key ? "bg-surface text-ink shadow-sm" : "text-secondary")}>
              {m.ways[key]}
            </button>
          ))}
        </div>
        {way === "upload" && <UploadRoster tournamentId={tournamentId} revision={revision} teams={teams} onSaved={(n) => onSaved(m.savedTeams(n))} />}
        {way === "paste" && <PastePanel tournamentId={tournamentId} revision={revision} teams={teams} onSaved={(n) => onSaved(m.savedTeams(n))} />}
        {way === "one" && <div className="rounded-group bg-surface p-4"><TeamForm tournamentId={tournamentId} revision={revision} teams={teams} onSaved={() => onSaved(m.teamSaved)} /></div>}
      </Section>
    )}
  </div>;
}

/** Paste a list: one team per line, "Team | Player | Player". Same preview as an upload. */
function PastePanel({ tournamentId, revision, teams, onSaved }: { tournamentId: string; revision: number; teams: RosterTeam[]; onSaved: (n: number) => void }) {
  const { tournament: t } = useT();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<{ rows: UploadRow[]; key: number } | null>(null);
  const lines = text.trim().split(/\r?\n/);
  return <div className="flex flex-col gap-4">
    <div className="flex flex-col gap-1.5">
      <label htmlFor="paste-roster-text" className="text-footnote font-medium text-secondary">{t.paste}</label>
      <textarea id="paste-roster-text" className={textAreaClass} value={text} aria-describedby="paste-hint" onChange={(e) => { setText(e.target.value); setPreview(null); }} />
      <p id="paste-hint" className="text-footnote text-muted">{t.pasteHint}</p>
    </div>
    <Button variant="outline" size="md" className="self-start" onClick={() => setPreview({ key: Date.now(), rows: parseRoster(text).map((entry, i) => ({ entry, source: { row: i + 1 }, original: lines[i] ?? "", issues: [], reviewed: false })) })}>{t.preview}</Button>
    {preview && (
      <RosterPreview key={preview.key} initial={preview.rows} existing={teams}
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
function TeamForm({ tournamentId, revision, teams, team, onCancel, onSaved }: {
  tournamentId: string; revision: number; teams: RosterTeam[]; team?: RosterTeam; onCancel?: () => void; onSaved: () => void;
}) {
  const { tournament: t, tournamentTeams: m, common } = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(team?.name ?? "");
  const [players, setPlayers] = useState(team?.players.join("\n") ?? "");
  const [ack, setAck] = useState(false);
  const [tried, setTried] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const entry: RosterEntry = { name, players: splitPlayers(players) };
  const check = checkRoster([entry], teams.filter((x) => x.id !== team?.id))[0];
  const show = tried !== null;
  const nameError = show && check.errors.includes("name") ? t.invalidName : undefined;
  const playersError = show && check.errors.includes("players") ? t.invalidPlayers : undefined;
  const ackError = show && check.duplicate && !ack ? m.ackRequired : undefined;
  useFocusFirstError(formRef, tried, !!(nameError || playersError || ackError || error));

  function submit(e: FormEvent) {
    e.preventDefault();
    setTried(Date.now());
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
