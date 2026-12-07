"use client";

import { useEffect, useId, useState } from "react";
import { Button, Input, ListGroup, ListRow, Notice, RowText, SaveButton, SavedToast, Section, SkeletonLine } from "@/components/ui";
import { ArchiveIcon } from "@/components/ui/icons";
import { useLocale, useT } from "@/lib/i18n/client";
import { createClient } from "@/lib/supabase/client";
import type { DeskState } from "@/lib/tournament/desk";
import { restChoiceOf } from "@/lib/tournament/settings";
import { TournamentActionSheet, type ManageEvent } from "../TournamentActions";
import { useDesk, useDeskMessage } from "./DeskContext";
import { DeskFrame } from "./DeskFrame";
import { SetupPage } from "./SetupForms";

/** "Best of 3 to 11 · win by 2 · Side-out" */
function useRulesText() {
  const t = useT();
  const f = t.tournamentFlow;
  return (s: DeskState) => {
    if (s.points === null || s.margin === null || s.needed === null) return f.notSet;
    return `${f.rulesGames(s.needed, s.points)} · ${f.winBy(s.margin)} · ${s.format === "rally" ? t.tournamentDesk.rally : t.tournamentDesk.side_out}`;
  };
}

/** Setup tab: rows showing the current value, each opening a short form (PD-1, PD-14). */
export function SetupPanel() {
  const t = useT();
  const f = t.tournamentFlow;
  const { state, management, archived } = useDesk();
  const [archive, setArchive] = useState<ManageEvent | null>(null);
  const m = t.tournament.management;
  const rules = useRulesText();
  const [published, setPublished] = useState<boolean | null>(null);
  const id = state?.id;
  useEffect(() => {
    if (!id) return;
    let live = true;
    void createClient().rpc("admin_get_tournament_publication", { p_id: id }).then(({ data }) => {
      if (live && data) setPublished((data as { enabled: boolean }).enabled);
    });
    return () => { live = false; };
  }, [id]);
  if (!state) return <DeskFrame tab="setup">{null}</DeskFrame>;
  const base = `/admin/tournaments/${state.id}`;
  const courts = state.court_count ?? 0;
  const rest = restChoiceOf(state.rest);
  const restText = state.rest === 0 ? f.noRest : state.rest % 60 === 0 ? f.minutes(Number(rest.minutes)) : f.seconds(state.rest);
  return (
    <DeskFrame tab="setup">
      <div className="flex flex-col gap-6">
        <ListGroup>
          <ListRow href={archived ? undefined : `${base}/setup/scoring`} trailing={<span className={state.confirmed ? "text-footnote text-muted" : "text-footnote font-medium text-warn"}>{state.confirmed ? f.confirmed : f.notConfirmed}</span>}>
            <RowText title={f.setupRows.scoring} detail={rules(state)} />
          </ListRow>
          <ListRow href={archived ? undefined : `${base}/setup/rest`}><RowText title={f.setupRows.rest} detail={restText} /></ListRow>
          <ListRow href={archived ? undefined : `${base}/setup/courts`}><RowText title={f.setupRows.courts} detail={state.court_count ? f.courtsCount(courts) : f.notSet} /></ListRow>
          <ListRow href={archived ? undefined : `${base}/setup/scorers`}><RowText title={f.setupRows.scorers} detail={f.scorersValue(state.assignments.length, courts)} /></ListRow>
          <ListRow href={`${base}/board`}>
            <RowText title={f.setupRows.board} detail={published === null ? <SkeletonLine width={96} /> : published ? f.published : f.notPublished} />
          </ListRow>
          <ListRow href={`${base}/details`}><RowText title={f.setupRows.details} detail={state.name} /></ListRow>
          <ListRow href={`${base}/setup/log`}><RowText title={f.setupRows.log} detail={f.setupRows.logValue} /></ListRow>
        </ListGroup>
        {/* PD-14: moved here from the top of the desk. */}
        <Section id="rules-to-decide" label={f.setupRows.toDecide}>
          <Notice kind="info">{t.tournamentDesk.unresolved}</Notice>
        </Section>
        {management && !archived && (
          <div>
            <ListGroup>
              <ListRow icon={<ArchiveIcon />} iconTone="danger" onClick={() => setArchive({ ...management, revision: state.revision })}>
                <span className="text-body text-danger [overflow-wrap:anywhere]">{m.archiveTitle}</span>
              </ListRow>
            </ListGroup>
            <p className="mx-4 mt-1.5 text-footnote text-muted">{m.archiveFooter}</p>
          </div>
        )}
        {archive && <TournamentActionSheet event={archive} kind="archive" onClose={() => setArchive(null)} />}
      </div>
    </DeskFrame>
  );
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** One court's scorer: the email (PD-9), Change, Remove; or Assign. Each row has its own court (T7-04). */
function ScorerRow({ court, email, assigned, onSaved }: { court: number; email: string | null | undefined; assigned: boolean; onSaved: (text: string) => void }) {
  const f = useT().tournamentFlow;
  const message = useDeskMessage();
  const { desk, online } = useDesk();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inputId = useId();

  async function run(nextEmail: string, done: string) {
    setError(null);
    setPending(true);
    const failure = await desk("assign", { court, email: nextEmail });
    setPending(false);
    if (failure) { setError(failure === "offline" ? f.networkError : message(failure)); return false; }
    onSaved(done);
    return true;
  }

  return (
    <li className="flex flex-col gap-3 px-4 py-3" aria-label={f.court(court)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium">{f.court(court)}</span>
          <span className="text-footnote text-muted [overflow-wrap:anywhere]">{assigned ? email ?? f.scorerAccount : f.noScorer}</span>
        </span>
        {!editing && <>
          <Button size="sm" variant="outline" onClick={() => { setEditing(true); setValue(""); setFieldError(undefined); setError(null); }}>
            {assigned ? f.change : f.assign}
          </Button>
          {assigned && <Button size="sm" variant="danger" disabled={pending || !online} onClick={() => void run("", f.scorerRemoved(court))}>{f.remove}</Button>}
        </>}
      </div>
      {editing && (
        <form noValidate className="flex flex-col gap-3" onSubmit={(e) => {
          e.preventDefault();
          const next = value.trim();
          if (!EMAIL.test(next)) { setFieldError(f.emailInvalid); document.getElementById(inputId)?.focus(); return; }
          setFieldError(undefined);
          void run(next, f.scorerSaved(court)).then((ok) => { if (ok) setEditing(false); });
        }}>
          <Input id={inputId} autoFocus label={f.scorerEmail} type="email" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} error={fieldError} />
          {error && <Notice kind="error" data-form-error>{error}</Notice>}
          <div className="flex flex-wrap gap-2">
            <SaveButton pending={pending} label={f.saveScorer} size="md" fullWidth={false} />
            <Button variant="ghost" size="md" onClick={() => setEditing(false)}>{f.cancel}</Button>
          </div>
        </form>
      )}
      {!editing && error && <Notice kind="error">{error}</Notice>}
    </li>
  );
}

/** Setup › Scorers. */
export function ScorersPanel() {
  const f = useT().tournamentFlow;
  const { state } = useDesk();
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  if (!state) return null;
  const courts = Array.from({ length: state.court_count ?? 0 }, (_, i) => i + 1);
  return (
    <SetupPage title={f.setupRows.scorers}>
      <div className="flex flex-col gap-4">
        <p className="text-footnote text-muted">{f.scorersHint}</p>
        {courts.length ? (
          <ul className="divide-y divide-hairline overflow-hidden rounded-group bg-surface">
            {courts.map((court) => {
              const a = state.assignments.find((s) => s.court === court);
              return <ScorerRow key={court} court={court} assigned={!!a} email={a?.email} onSaved={(text) => setToast({ text, key: Date.now() })} />;
            })}
          </ul>
        ) : <p className="text-muted">{f.notSet}</p>}
        <Button href={`/tournaments/${state.id}`} variant="outline" size="md">{f.openScorer}</Button>
      </div>
      <SavedToast message={toast?.text ?? ""} showKey={toast?.key} />
    </SetupPage>
  );
}

/** Setup › Score log (the T3 audit, latest 100). */
export function ScoreLog() {
  const t = useT();
  const f = t.tournamentFlow;
  const d = t.tournamentDesk;
  const locale = useLocale();
  const { state, userId } = useDesk();
  if (!state) return null;
  const when = new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", { dateStyle: "medium", timeStyle: "short" });
  const who = (actor: string | null) => (actor === userId ? f.logYou : state.assignments.find((s) => s.user === actor)?.email ?? f.logDesk);
  const games = (g: { a: number; b: number }[]) => g.map((x, i) => `${d.game} ${i + 1}: ${x.a}–${x.b}`).join(" · ") || "—";
  return (
    <SetupPage title={f.setupRows.log}>
      {state.audit.length ? (
        <ol className="divide-y divide-hairline overflow-hidden rounded-group bg-surface">
          {state.audit.map((a) => {
            const match = state.fixtures.find((m) => m.id === a.fixture_id);
            return (
              <li key={a.request_id} className="flex flex-col gap-0.5 px-4 py-3 text-footnote [overflow-wrap:anywhere]">
                <p className="font-medium text-ink">{d.actions[a.payload.kind as keyof typeof d.actions] ?? a.payload.kind}{match ? ` · ${match.name_a} vs ${match.name_b}` : ""}</p>
                <p className="text-muted">{when.format(new Date(a.created_at))} · {who(a.actor)}</p>
                <p>{d.before}: {games(a.before_value.games)} → {d.after}: {games(a.after_value.games)}</p>
              </li>
            );
          })}
        </ol>
      ) : <p className="text-muted">{f.logEmpty}</p>}
    </SetupPage>
  );
}
