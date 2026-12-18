"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { BackLink, Button, FormFooter, Input, Notice, PageShell, SaveButton, SavedToast, Section, Stepper } from "@/components/ui";
import { useFocusFirstError } from "@/lib/forms/useFocusFirstError";
import { useLocale, useT } from "@/lib/i18n/client";
import { shownScore, validResult } from "@/lib/tournament/courts";
import { gameRules, type DeskMatch, type Game, type Rules } from "@/lib/tournament/desk";
import { ReviewBlock } from "../_standings/parts";
import { useReview } from "../_standings/useReview";
import { useDesk } from "./DeskContext";
import { SyncChip } from "./SyncChip";
import { useActor, usePlace } from "./labels";
import { MatchLineups, useLineupGames } from "./LineupView";

/**
 * T7 step 9: one match (from a court's ⋯ or a result). Its score by game,
 * Cancel call before play, Fix result with number steppers (T3 directly, or
 * through the T4 preview once the knockout exists) and its score history.
 */
export function MatchScreen({ matchId }: { matchId: string }) {
  const t = useT();
  const c = t.tournamentCourts;
  const d = t.tournamentDesk;
  const locale = useLocale();
  const { state, online, items, busy, act, discard, archived, watchAudit } = useDesk();
  // Batch C: the desk's polls include the score log (this match's history) only while this page is open.
  useEffect(() => watchAudit(), [watchAudit]);
  const place = usePlace();
  const actor = useActor();
  const [cancelled, setCancelled] = useState<number | null>(null);
  const lineupGames = useLineupGames(state);
  if (!state) return null;
  const m = state.fixtures.find((x) => x.id === matchId);
  const back = <><BackLink href={`/admin/tournaments/${state.id}/desk`} label={t.tournamentFlow.tabs.courts} /><SyncChip online={online} items={items} /></>;
  if (!m) {
    return <PageShell title={c.openMatch} top={back}><Notice kind="error">{c.notFound}</Notice></PageShell>;
  }
  const shown = shownScore(m, items);
  const when = new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", { timeStyle: "short" });
  const history = state.audit.filter((a) => a.fixture_id === m.id);
  const fixable = m.status === "finished" && !m.administrative_kind;

  return (
    <PageShell title={c.vs(m.name_a, m.name_b)} subtitle={`${place(m)} · ${c.status[m.status]}${m.court_number ? ` · ${c.court(m.court_number)}` : ""}`} top={back} width="readable">
      <div className="flex flex-col gap-6 [overflow-wrap:anywhere]">
        {archived && <Notice kind="info">{t.tournament.management.readOnly}</Notice>}
        <Section id="match-score" label={c.scoreTitle}>
          <div className="flex flex-col gap-1 rounded-group bg-surface px-4 py-3">
            {shown.games.length ? shown.games.map((g, i) => <p key={i} data-testid={`score-${m.id}-${i}`} className="tabular-nums">{c.gameLine(i + 1, g.a, g.b)}{named(m.scoring_rules, i + 1)}</p>) : <p className="text-muted">{c.noGames}</p>}
            {m.winner && <p className="font-semibold">{c.winner(m.winner === m.team_a ? m.name_a : m.name_b)}</p>}
            {m.administrative_kind && <p>{t.advancement.administrative}: {t.advancement[m.administrative_kind]} · {t.advancement.awarded}: {(m.administrative_scores ?? []).map((g) => `${g.a}–${g.b}`).join(" · ")}</p>}
          </div>
          {shown.blocked > 0 && (
            <Notice kind="error" className="mt-3">
              <p>{d.conflict}</p>
              <Button size="md" variant="outline" className="mt-2 whitespace-normal" onClick={() => discard(m.id)}>{d.discard}</Button>
            </Notice>
          )}
        </Section>

        {lineupGames.length > 0 && (
          <Section id="match-lineups" label={t.lineups.title}>
            <MatchLineups state={state} match={m} games={lineupGames} />
            <Button href={`/admin/tournaments/${state.id}/matches/${m.id}/print`} variant="outline" size="md" className="mt-3 self-start">{t.lineups.print}</Button>
          </Section>
        )}

        {!archived && m.status === "called" && (
          <Button variant="danger-outline" size="md" disabled={busy || !online} onClick={() => void act("cancel", { match: m.id }).then((error) => { if (!error) setCancelled(Date.now()); })}>
            {c.cancelCall}
          </Button>
        )}

        {!archived && fixable && (state.advancement_confirmed ? <KnockoutFix match={m} /> : <DirectFix match={m} />)}

        <Section id="match-history" label={c.history}>
          <p className="mb-2 text-footnote text-muted">{c.historyHint}</p>
          {history.length ? (
            <ol className="divide-y divide-hairline overflow-hidden rounded-group bg-surface">
              {history.map((a) => (
                <li key={a.request_id} className="flex flex-col gap-0.5 px-4 py-3 text-footnote">
                  <p className="font-medium">{c.historyLine(d.actions[a.payload.kind as keyof typeof d.actions] ?? a.payload.kind, actor(a.actor))}</p>
                  <p className="text-muted">{when.format(new Date(a.created_at))} · {(a.before_value?.games ?? []).map((g) => `${g.a}–${g.b}`).join(" · ") || "—"} → {(a.after_value?.games ?? []).map((g) => `${g.a}–${g.b}`).join(" · ") || "—"}</p>
                </li>
              ))}
            </ol>
          ) : <p className="text-muted">{c.historyEmpty}</p>}
        </Section>
      </div>
      <SavedToast message={c.cancelDone} showKey={cancelled} />
    </PageShell>
  );
}

/** T8: " · Deciding game" after a game line, when the game has a name. */
function named(rules: Rules | null, game: number) {
  const name = rules ? gameRules(rules, game).name : undefined;
  return name ? <span className="text-muted"> · {name}</span> : null;
}

/**
 * Number steppers per game, with a game added or removed at the end. T8: each
 * game shows its name, its own target when it differs, and whether it may end
 * past the target ("Game over?" games); validResult checks each game by its own rules.
 */
function GameSteppers({ match, games, onChange }: { match: DeskMatch; games: Game[]; onChange: (games: Game[]) => void }) {
  const c = useT().tournamentCourts;
  const rules = match.scoring_rules;
  const most = rules ? rules.games * 2 - 1 : 5;
  return (
    <div className="flex flex-col gap-4">
      {games.map((g, i) => (
        <fieldset key={`${games.length}-${i}`} className="flex min-w-0 flex-col gap-3 rounded-group bg-surface p-4">
          <legend className="sr-only">{c.gameN(i + 1)}{rules && gameRules(rules, i + 1).name ? ` · ${gameRules(rules, i + 1).name}` : ""}</legend>
          <div aria-hidden="true">
            <p className="font-semibold">{c.gameN(i + 1)}{named(rules, i + 1)}</p>
            {rules && <GameTarget rules={rules} game={i + 1} />}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["a", "b"] as const).map((side) => {
              const name = side === "a" ? match.name_a : match.name_b;
              return (
                <Stepper
                  key={side}
                  label={name}
                  name={`game-${i}-${side}`}
                  min={0}
                  max={99}
                  defaultValue={g[side]}
                  decrementLabel={c.fewerPoints(name, i + 1)}
                  incrementLabel={c.morePoints(name, i + 1)}
                  onValueChange={(value) => onChange(games.map((x, j) => (j === i ? { ...x, [side]: value } : x)))}
                />
              );
            })}
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        {games.length < most && <Button variant="outline" size="sm" onClick={() => onChange([...games, { a: 0, b: 0 }])}>{c.addGame}</Button>}
        {games.length > 1 && <Button variant="ghost" size="sm" onClick={() => onChange(games.slice(0, -1))}>{c.removeGame}</Button>}
      </div>
    </div>
  );
}

function GameTarget({ rules, game }: { rules: Rules; game: number }) {
  const c = useT().tournamentCourts;
  const own = gameRules(rules, game);
  const parts = [own.points !== rules.points && c.gameTo(own.points), own.confirm_end && c.pastTarget].filter(Boolean);
  return parts.length ? <p className="text-footnote text-muted">{parts.join(" · ")}</p> : null;
}

/** Before the knockout: the T3 correction, sent like any score action (and kept on this device when offline). */
function DirectFix({ match }: { match: DeskMatch }) {
  const t = useT();
  const c = t.tournamentCourts;
  const { score, items } = useDesk();
  const formRef = useRef<HTMLFormElement>(null);
  const [games, setGames] = useState<Game[]>(match.games);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ reason?: string; form?: string; key: number } | null>(null);
  const [sent, setSent] = useState<number | null>(null);
  const waiting = items.some((i) => i.args.match === match.id);
  useFocusFirstError(formRef, errors?.key, !!(errors?.reason || errors?.form));

  function submit(e: FormEvent) {
    e.preventDefault();
    const next = { key: Date.now(), reason: reason.trim() ? undefined : c.reasonRequired, form: validResult(games, match.scoring_rules) ? undefined : c.invalidResult };
    if (next.reason || next.form) { setErrors(next); return; }
    setErrors(null);
    score(match, "correct", { games, reason: reason.trim() });
    setReason("");
    setSent(Date.now());
  }

  return (
    <Section id="fix-result" label={c.fixTitle}>
      <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-footnote text-muted">{c.fixHint}</p>
        <GameSteppers match={match} games={games} onChange={(g) => { setGames(g); setErrors(null); }} />
        <Input label={c.reason} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} error={errors?.reason} />
        {waiting && <p role="status" className="text-footnote text-secondary">{c.fixWaiting}</p>}
        <FormFooter error={errors?.form}>
          <SaveButton pending={false} savedKey={sent} label={c.saveFix} />
        </FormFooter>
      </form>
      <SavedToast message={c.fixSent} showKey={sent} aboveFooter />
    </Section>
  );
}

/** Once the knockout exists, a fix goes through the T4 preview (standings, qualifiers and bracket may move). */
function KnockoutFix({ match }: { match: DeskMatch }) {
  const t = useT();
  const c = t.tournamentCourts;
  const { state, refresh } = useDesk();
  const [games, setGames] = useState<Game[]>(match.games);
  const [request, setRequest] = useState(() => crypto.randomUUID());
  const [done, setDone] = useState<number | null>(null);
  const review = useReview(state!.id, () => { setRequest(crypto.randomUUID()); setDone(Date.now()); void refresh(); });
  const args = { match: match.id, score_revision: match.score_revision, score_request: request, games };
  return (
    <Section id="fix-result" label={c.fixTitle}>
      <div className="flex flex-col gap-4">
        <p className="text-footnote text-muted">{c.fixHint} {c.fixKnockout}</p>
        <GameSteppers match={match} games={games} onChange={(g) => { setGames(g); review.reset(); }} />
        <ReviewBlock
          review={review}
          kind="correct"
          args={args}
          previewLabel={c.previewFix}
          confirmLabel={c.saveFix}
          sticky
          before={() => (validResult(games, match.scoring_rules) ? null : c.invalidResult)}
        />
      </div>
      <SavedToast message={c.fixSent} showKey={done} aboveFooter />
    </Section>
  );
}
