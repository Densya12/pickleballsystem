"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { BackLink, BottomSheet, Button, FormFooter, Input, ListGroup, ListRow, Notice, PageShell, RowText, SaveButton, SavedToast, Section } from "@/components/ui";
import { ListIcon, UsersIcon } from "@/components/ui/icons";
import { useLocale, useT } from "@/lib/i18n/client";
import type { Json } from "@/lib/supabase/database.types";
import type { DeskState } from "@/lib/tournament/desk";
import { isError } from "@/lib/tournament/errors";
import {
  lineupWarnings,
  parseLineupPaste,
  placesFor,
  playersInSeveralGames,
  teamWarnings,
  type DeskLineups,
  type LineupGame,
  type LineupWarning,
  type LineupWarningKind,
  type PasteResult,
} from "@/lib/tournament/lineups";
import { useDesk, useDeskMessage } from "./DeskContext";
import { useLineupGames } from "./LineupView";
import { ruleText } from "./GameRulesList";

/*
 * Setup › Line-ups (who plays each game of a team match). The desk pastes every team's line-ups
 * (the main path: teams send their pairs before the event), fixes one team in the editor, checks the
 * warnings and locks them before play. Rules only warn; after the lock a change needs a reason.
 */

const WARNING_KINDS: LineupWarningKind[] = ["missing", "rule", "twice", "short"];
const textAreaClass = "min-h-48 w-full rounded-control border border-field bg-surface px-3.5 py-3 font-mono text-subhead text-ink focus-visible:outline-3 focus-visible:outline-focus disabled:opacity-60 aria-[invalid=true]:border-danger";

function useWhen() {
  const locale = useLocale();
  const format = new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", { dateStyle: "medium", timeStyle: "short" });
  return (iso: string) => format.format(new Date(iso));
}

/** Only for an event whose Setup › Scoring says who plays a game (or that has line-ups saved). */
export const lineupsOn = (state: DeskState | null, games: LineupGame[]) => !!state && (games.length > 0 || !!state.lineups);

/** "Locked Dec 20, 3:00 PM" / "Locked automatically…" / "Not locked". */
function useLockText() {
  const l = useT().lineups;
  const when = useWhen();
  return (lineups: DeskLineups | null | undefined) =>
    !lineups?.locked_at ? l.notLocked : lineups.auto ? l.lockedAuto(when(lineups.locked_at)) : l.lockedOn(when(lineups.locked_at));
}

/** The Setup row: "Line-ups · Not locked · 30 of 32 teams complete". */
export function LineupsRow() {
  const l = useT().lineups;
  const { state, archived } = useDesk();
  const games = useLineupGames(state);
  if (!state || !lineupsOn(state, games)) return null;
  const complete = state.teams.filter((team) => !teamWarnings(state.lineups?.teams[team.id], team.id, games).some((w) => w.kind === "missing")).length;
  const locked = !!state.lineups?.locked_at;
  return (
    <ListRow href={archived ? undefined : `/admin/tournaments/${state.id}/setup/lineups`} icon={<UsersIcon />} iconTone="ink" data-lineups-row={locked ? "locked" : "open"}>
      <RowText title={l.title} detail={`${locked ? l.locked : l.notLocked} · ${l.rowStatus(complete, state.teams.length)}`} detailTone={locked ? "muted" : "warn"} />
    </ListRow>
  );
}

/** "‹ Line-ups" sub-pages. */
function LineupsPage({ title, children }: { title: string; children: ReactNode }) {
  const t = useT();
  const { state } = useDesk();
  if (!state) return null;
  return (
    <PageShell title={title} top={<BackLink href={`/admin/tournaments/${state.id}/setup/lineups`} label={t.lineups.title} />}>
      {children}
    </PageShell>
  );
}

/** The warnings as counts: "3 games with no line-up". */
function WarningSummary({ warnings }: { warnings: LineupWarning[] }) {
  const l = useT().lineups;
  const counts = WARNING_KINDS.map((kind) => ({ kind, n: warnings.filter((w) => w.kind === kind).length })).filter((x) => x.n > 0);
  if (!counts.length) return <p className="text-subhead text-secondary">{l.lockNothing}</p>;
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5 text-subhead">
      {counts.map(({ kind, n }) => <li key={kind} data-warning={kind}>{l.warnings[kind](n)}</li>)}
    </ul>
  );
}

/** Setup › Line-ups: status, Paste, what to check, the teams, and Lock line-ups. */
export function LineupsPanel() {
  const t = useT();
  const l = t.lineups;
  const f = t.tournamentFlow;
  const message = useDeskMessage();
  const { state, archived, lineups: send, online } = useDesk();
  const games = useLineupGames(state);
  const lock = useLockText();
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  if (!state) return null;
  const base = `/admin/tournaments/${state.id}/setup/lineups`;
  const warnings = lineupWarnings(state.lineups, games, state.teams.map((x) => x.id));
  const locked = !!state.lineups?.locked_at;

  async function lockNow() {
    setPending(true);
    setError(null);
    const result = await send("lock", {});
    setPending(false);
    if (result.error && !isError(result.error, "lineups_locked")) { setError(result.error === "offline" ? f.networkError : message(result.error)); return; }
    setAsking(false);
    setDone(Date.now());
  }

  return (
    <PageShell
      title={l.title}
      top={<BackLink href={`/admin/tournaments/${state.id}/setup`} label={f.tabs.setup} />}
      footer={!locked && !archived ? <Button size="lg" fullWidth disabled={!online} onClick={() => { setError(null); setAsking(true); }}>{l.lock}</Button> : undefined}
    >
      <div className="flex flex-col gap-6">
        <Notice kind={locked ? "success" : "info"}>
          <p className="font-semibold" data-lineups-status={locked ? "locked" : "open"}>{lock(state.lineups)}</p>
          <p>{locked ? l.lockedHint : l.openHint}</p>
        </Notice>
        {games.length > 0 && (
          <p className="mx-1 text-footnote text-muted">
            {games.map((g) => `${l.gameLine(g.game, g.name)}: ${l.kindShort[g.kind]}${g.rule ? ` (${ruleText(g.rule, l)})` : ""}`).join(" · ")}
          </p>
        )}
        {!archived && (
          <ListGroup>
            <ListRow href={`${base}/paste`} icon={<ListIcon />} iconTone="ink">
              <RowText title={l.paste} detail={l.pasteHelp} />
            </ListRow>
          </ListGroup>
        )}
        <Section id="lineups-check" label={l.check}>
          <div className="rounded-group bg-surface px-4 py-3">
            {warnings.length ? <WarningSummary warnings={warnings} /> : <p className="text-subhead">{l.allGood}</p>}
          </div>
        </Section>
        <Section id="lineups-teams" label={l.teams}>
          <ListGroup>
            {state.teams.map((team) => {
              const own = warnings.filter((w) => w.team === team.id);
              const filled = games.filter((g) => (state.lineups?.teams[team.id]?.games?.[String(g.game)]?.p.length ?? 0) > 0).length;
              return (
                <ListRow key={team.id} href={archived ? undefined : `${base}/${team.id}`} data-lineup-team={team.name}>
                  <RowText title={team.name} detail={`${l.teamDetail(filled, games.length)}${own.length ? ` · ${l.warningCount(own.length)}` : ` · ${l.complete}`}`} detailTone={own.length ? "warn" : "muted"} />
                </ListRow>
              );
            })}
          </ListGroup>
        </Section>
      </div>
      <BottomSheet
        open={asking}
        onClose={() => setAsking(false)}
        title={l.lockTitle}
        footer={<div className="flex flex-col gap-2">
          {error && <Notice kind="error" data-form-error>{error}</Notice>}
          <Button size="md" fullWidth disabled={pending || !online} onClick={() => void lockNow()}>{l.lockConfirm}</Button>
          <Button variant="ghost" size="md" fullWidth onClick={() => setAsking(false)}>{l.cancel}</Button>
        </div>}
      >
        <div className="flex flex-col gap-3">
          <p className="text-subhead">{l.lockBody}</p>
          <p className="text-subhead font-semibold">{l.lockMissing}</p>
          <WarningSummary warnings={warnings} />
        </div>
      </BottomSheet>
      <SavedToast message={l.lockDone} showKey={done} />
    </PageShell>
  );
}

/** The reason field shown once the line-ups are locked (a change is logged with it). */
function ReasonField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const l = useT().lineups;
  return <Input label={l.reason} hint={l.reasonHint} name="lineup-reason" value={value} maxLength={500} onChange={(e) => onChange(e.target.value)} error={error} />;
}

/** Paste for all teams: Team, Game, Players. Every row is checked first; nothing is saved while a row is wrong. */
export function LineupsPaste() {
  const t = useT();
  const l = t.lineups;
  const f = t.tournamentFlow;
  const message = useDeskMessage();
  const { state, lineups: send } = useDesk();
  const games = useLineupGames(state);
  const [text, setText] = useState("");
  const [result, setResult] = useState<PasteResult | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ text: string; key: number } | null>(null);
  const errorsRef = useRef<HTMLDivElement>(null);
  const teams = useMemo(() => (state ? state.teams.map((x) => ({ id: x.id, name: x.name, players: state.lineups?.teams[x.id]?.players ?? [] })) : []), [state]);
  if (!state) return null;
  const locked = !!state.lineups?.locked_at;
  const ready = result && !result.errors.length && result.rows.length > 0;

  // The warnings the saved line-ups would have, with these rows in place.
  const preview = ready ? lineupWarnings(withRows(state.lineups, result.rows), games, [...new Set(result.rows.map((r) => r.team))]).filter((w) => w.kind !== "missing") : [];

  function check() {
    const next = parseLineupPaste(text, teams, state!.per_game ?? [], state!.needed);
    setResult(next);
    setError(null);
    if (next.errors.length) requestAnimationFrame(() => errorsRef.current?.focus());
  }

  async function save() {
    if (!result || !ready) return;
    if (locked && !reason.trim()) { setReasonError(l.reasonRequired); return; }
    setReasonError(undefined);
    setPending(true);
    setError(null);
    const out = await send("save", { rows: result.rows.map((r) => ({ team: r.team, game: r.game, players: r.players })), ...(locked && { reason: reason.trim() }) } as unknown as Json);
    setPending(false);
    if (out.error) { setError(out.error === "offline" ? f.networkError : isError(out.error, "lineup_reason_required") ? l.reasonRequired : message(out.error)); return; }
    setSaved({ text: out.changed ? l.saved(out.changed) : l.nothingChanged, key: Date.now() });
    setResult(null);
    setText("");
    setReason("");
  }

  return (
    <LineupsPage title={l.paste}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="lineup-paste" className="text-footnote font-medium text-secondary">{l.pasteLabel}</label>
          <textarea id="lineup-paste" className={textAreaClass} value={text} spellCheck={false} aria-describedby="lineup-paste-hint" aria-invalid={result?.errors.length ? true : undefined}
            onChange={(e) => { setText(e.target.value); setResult(null); }} />
          <div id="lineup-paste-hint" className="flex flex-col gap-1 text-footnote text-muted">
            <p>{l.pasteHint}</p>
            <p>{l.pasteExample}</p>
            {games.some((g) => g.kind === "team") && <p>{l.pasteTeamHint}</p>}
          </div>
        </div>
        <Button variant="outline" size="md" className="self-start" disabled={!text.trim()} onClick={check}>{l.checkRows}</Button>
        {result && result.errors.length > 0 && (
          <div ref={errorsRef} tabIndex={-1} className="flex flex-col gap-2 outline-none" data-paste-errors>
            <Notice kind="error">{l.rowsErrors(result.errors.length)}</Notice>
            <ol className="flex flex-col divide-y divide-hairline overflow-hidden rounded-group bg-surface">
              {result.errors.map((e) => (
                <li key={`${e.line}-${e.code}`} className="flex flex-col gap-0.5 px-4 py-3 [overflow-wrap:anywhere]" data-paste-error={e.code}>
                  <p className="text-subhead font-semibold">{l.line(e.line)} · <span className="font-normal text-danger">{l.errors[e.code](e.detail)}</span></p>
                  <p className="font-mono text-footnote text-muted">{e.text}</p>
                </li>
              ))}
            </ol>
          </div>
        )}
        {ready && (
          <div className="flex flex-col gap-3">
            <Notice kind="success">{l.rowsReady(result.rows.length)}</Notice>
            {preview.length > 0 && <Notice kind="warning"><WarningSummary warnings={preview} /></Notice>}
            {locked && <ReasonField value={reason} onChange={(v) => { setReason(v); setReasonError(undefined); }} error={reasonError} />}
          </div>
        )}
      </div>
      {ready && <FormFooter error={error}><Button size="lg" fullWidth disabled={pending} onClick={() => void save()}>{pending ? t.common.saving : l.save(result.rows.length)}</Button></FormFooter>}
      <SavedToast message={saved?.text ?? ""} showKey={saved?.key} aboveFooter={!!ready} />
    </LineupsPage>
  );
}

/** The line-ups with these pasted rows in place (for the warnings preview). */
function withRows(lineups: DeskLineups | null | undefined, rows: PasteResult["rows"]): DeskLineups | null {
  if (!lineups) return null;
  const teams = structuredClone(lineups.teams);
  for (const r of rows) {
    const team = teams[r.team];
    if (!team) continue;
    team.games = { ...team.games, [String(r.game)]: { p: r.players, c: false } };
  }
  return { ...lineups, teams };
}

/** One team: tap players into each game's places, in playing order. */
export function LineupTeamEditor({ teamId }: { teamId: string }) {
  const t = useT();
  const l = t.lineups;
  const f = t.tournamentFlow;
  const message = useDeskMessage();
  const { state, lineups: send } = useDesk();
  const games = useLineupGames(state);
  const entry = state?.lineups?.teams[teamId];
  const saved = (game: number) => entry?.games?.[String(game)]?.p ?? [];
  const [draft, setDraft] = useState<Record<number, number[]>>(() => Object.fromEntries(games.map((g) => [g.game, saved(g.game)])));
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<number | null>(null);
  if (!state) return null;
  const team = state.teams.find((x) => x.id === teamId);
  if (!team || !entry) return <LineupsPage title={l.title}><Notice kind="error">{t.tournamentDesk.errors.tournament_team_not_found}</Notice></LineupsPage>;
  const players = entry.players;
  const locked = !!state.lineups?.locked_at;
  const changed = games.filter((g) => JSON.stringify(draft[g.game] ?? []) !== JSON.stringify(saved(g.game)));
  const shown = { ...entry, games: Object.fromEntries(games.map((g) => [String(g.game), { p: draft[g.game] ?? [], c: false }])) };
  const warnings = teamWarnings(shown, teamId, games);
  const several = playersInSeveralGames(shown, games);

  function tap(game: LineupGame, position: number) {
    setDraft((d) => {
      const now = d[game.game] ?? [];
      if (now.includes(position)) return { ...d, [game.game]: now.filter((p) => p !== position) };
      const room = placesFor(game.kind, players.length);
      if (game.kind === "single") return { ...d, [game.game]: [position] };
      return now.length >= room ? d : { ...d, [game.game]: [...now, position] };
    });
  }

  async function save() {
    if (!changed.length) return;
    if (locked && !reason.trim()) { setReasonError(l.reasonRequired); return; }
    setReasonError(undefined);
    setPending(true);
    setError(null);
    const out = await send("save", { rows: changed.map((g) => ({ team: teamId, game: g.game, players: draft[g.game] ?? [] })), ...(locked && { reason: reason.trim() }) } as unknown as Json);
    setPending(false);
    if (out.error) { setError(out.error === "offline" ? f.networkError : isError(out.error, "lineup_reason_required") ? l.reasonRequired : message(out.error)); return; }
    setReason("");
    setSavedKey(Date.now());
  }

  return (
    <LineupsPage title={team.name}>
      <form id="lineup-team-form" noValidate className="flex flex-col gap-6" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {locked && <Notice kind="warning">{l.lockedHint}</Notice>}
        <p className="mx-1 text-footnote text-muted">{l.tapHint}</p>
        {games.map((g) => {
          const placed = draft[g.game] ?? [];
          const room = placesFor(g.kind, players.length);
          const own = warnings.filter((w) => w.game === g.game);
          return (
            <Section key={g.game} id={`lineup-game-${g.game}`} label={`${l.gameLine(g.game, g.name)} · ${l.kindShort[g.kind]}${g.rule ? ` · ${ruleText(g.rule, l)}` : ""}`}>
              <div className="flex flex-col gap-3 rounded-group bg-surface px-4 py-3" data-editor-game={g.game}>
                <div>
                  <p className="mb-1.5 text-footnote font-medium text-secondary">{l.places}</p>
                  <ol className="flex flex-wrap gap-2">
                    {Array.from({ length: room }, (_, i) => placed[i]).map((p, i) => (
                      <li key={i}>
                        {p ? (
                          <Button variant="primary" size="sm" className="whitespace-normal" aria-label={`${i + 1} ${players[p - 1]}`} onClick={() => tap(g, p)}>
                            <span className="tabular-nums">{i + 1}</span> {players[p - 1]}
                          </Button>
                        ) : <span className="inline-flex min-h-9 items-center rounded-button border border-dashed border-field px-3 text-subhead text-muted"><span className="tabular-nums">{i + 1}</span>&nbsp;{l.emptyPlace}</span>}
                      </li>
                    ))}
                  </ol>
                </div>
                <div role="group" aria-label={`${l.roster} · ${l.gameLine(g.game, g.name)}`} className="flex flex-wrap gap-2">
                  {players.map((name, i) => {
                    const on = placed.includes(i + 1);
                    const category = entry.categories?.[i];
                    return (
                      <Button key={i} variant={on ? "chip" : "outline"} size="sm" aria-pressed={on} className="whitespace-normal" disabled={!on && g.kind !== "single" && placed.length >= room} onClick={() => tap(g, i + 1)}>
                        {name}{category ? <span className="text-footnote font-normal text-secondary"> · {category}</span> : null}
                      </Button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-2">
                  {g.kind === "team" && <Button variant="outline" size="sm" onClick={() => setDraft((d) => ({ ...d, [g.game]: players.map((_, i) => i + 1) }))}>{l.wholeTeam}</Button>}
                  {placed.length > 0 && <Button variant="ghost" size="sm" onClick={() => setDraft((d) => ({ ...d, [g.game]: [] }))}>{l.clear}</Button>}
                </div>
                {own.length > 0 && <p className="text-footnote text-warn" data-game-warning>{own.map((w) => l.warningLine[w.kind]).join(" · ")}</p>}
                {state.lineups?.teams[teamId]?.games?.[String(g.game)]?.c && <p className="text-footnote text-secondary">{l.changedAfterLock}</p>}
              </div>
            </Section>
          );
        })}
        {several.length > 0 && <p className="mx-1 text-footnote text-secondary" data-several-games>{l.severalGames(several.map((p) => players[p - 1]).join(", "))}</p>}
        {locked && <ReasonField value={reason} onChange={(v) => { setReason(v); setReasonError(undefined); }} error={reasonError} />}
        <FormFooter error={error}><SaveButton pending={pending} savedKey={savedKey} /></FormFooter>
      </form>
      <SavedToast message={l.teamSaved} showKey={savedKey} aboveFooter />
    </LineupsPage>
  );
}
