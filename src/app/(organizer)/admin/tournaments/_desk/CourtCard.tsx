"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { ActionMenu, Button, Card, IconButton, StatusChip } from "@/components/ui";
import { MoreIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { blocker, courtStatus, gameState, gamesWon, maxGames, shownScore } from "@/lib/tournament/courts";
import type { DeskMatch } from "@/lib/tournament/desk";
import { partialAttendanceLabel } from "./attendance-label";
import { useDesk } from "./DeskContext";
import { scorerInitials, useBlockerText, useCompactBlockerText, useCompactPlace, useNow, usePlace, useSpeak } from "./labels";

export function CourtCard({ court, match, suggestion, waiting, shortName, onChoose }: {
  court: number;
  match: DeskMatch | null;
  suggestion: DeskMatch | null;
  waiting: DeskMatch[];
  shortName: (name: string) => string;
  onChoose: () => void;
}) {
  const c = useT().tournamentCourts;
  const { state, items, busy, online, act, score, archived } = useDesk();
  const titleId = useId();
  const place = usePlace();
  const compactPlace = useCompactPlace();
  const reasonText = useBlockerText();
  const compactReason = useCompactBlockerText();
  const speak = useSpeak();
  const now = useNow();
  const [more, setMore] = useState(false);
  if (!state) return null;
  const kind = courtStatus(match);
  const scorer = state.assignments.find((s) => s.court === court);
  const base = `/admin/tournaments/${state.id}`;
  const chooseInFooter = !archived && !match && !suggestion;
  const hasMenu = Boolean(match || suggestion);
  const teams = match ?? suggestion;
  const attendance = teams ? partialAttendanceLabel(teams, c.attendance) : "";
  const shown = match?.status === "playing" ? shownScore(match, items) : null;
  const game = shown && match ? gameState(shown.games, match.scoring_rules) : null;
  const won = game && match && shown ? gamesWon(shown.games.slice(0, -1), match.scoring_rules) : null;
  const firstBlocked = waiting.find((m) => m.ineligible);
  const hold = firstBlocked ? blocker(state, firstBlocked, now) : null;
  const why = hold ? reasonText(hold) : waiting.length ? c.nothingCallable : c.noneLeft;
  const calledAt = match?.status === "called" && match.called_at ? Date.parse(match.called_at) : NaN;
  const calledMinutes = Number.isFinite(calledAt) ? Math.max(0, Math.floor((now - calledAt) / 60_000)) : null;

  let meta;
  if (game && match && won) {
    const name = game.name ? c.gameNamed(game.index, game.name) : c.gameOf(game.index, maxGames(match.scoring_rules));
    meta = `${name} · ${c.games(won.a, won.b)} · ${place(match)}`;
  } else if (match) {
    meta = place(match);
  } else if (suggestion) {
    meta = `${c.upNext} · ${place(suggestion)}`;
  }
  const scorerLabel = scorer ? c.scorer(scorer.email ?? c.scorerAccount) : c.scorer(c.scorerNone);
  const initials = scorer?.email ? scorerInitials(scorer.email) : "";
  const menu = match ? [
    { key: "match", label: c.openMatch, href: `${base}/matches/${match.id}` },
    ...(match.status === "called" ? [
      { key: "read", label: c.readAloud, onSelect: () => speak(match) },
      { key: "cancel", label: c.cancelCall, destructive: true, onSelect: () => { void act("cancel", { match: match.id }); } },
    ] : []),
  ] : suggestion ? [{ key: "choose", label: c.chooseAnotherMatch, onSelect: onChoose }] : [];

  return (
    <Card className="min-w-0 [overflow-wrap:anywhere] lg:p-3">
      <section aria-labelledby={titleId} className="flex h-full min-w-0 flex-col gap-3 lg:gap-2" data-court={court} data-state={kind}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 lg:min-h-11 lg:gap-x-1">
          <h2 id={titleId} className="mr-auto text-headline lg:whitespace-nowrap">{c.court(court)}</h2>
          <StatusChip kind={kind} look="dot" className="min-w-0 shrink lg:hidden" />
          <span className="hidden lg:contents">
            {calledMinutes !== null
              ? <span data-status={kind} aria-label={c.calledAgo(calledMinutes)} className={cn("inline-flex rounded-full px-2 py-1 text-footnote font-medium", calledMinutes >= 10 ? "bg-warn text-warn" : "bg-chip text-secondary")}>{c.compact.called(calledMinutes)}</span>
              : <StatusChip kind={kind} />}
          </span>
          {(hasMenu || scorer) && (
            <span className={hasMenu ? "contents" : "hidden lg:contents"}>
              <IconButton label={c.more(court)} look="chip" onClick={() => setMore(true)}>
                <MoreIcon className="size-5" />
              </IconButton>
            </span>
          )}
        </div>

        {teams ? (
          <>
          {!game && <div className="hidden min-w-0 lg:block">
            {suggestion && !match && <p className="text-footnote text-muted">{c.compact.next}</p>}
            <p className="relative truncate text-subhead font-semibold" title={c.vs(teams.name_a, teams.name_b)}>
              <span className="sr-only">{c.vs(teams.name_a, teams.name_b)}</span>
              <span aria-hidden="true">{c.vs(shortName(teams.name_a), shortName(teams.name_b))}</span>
            </p>
          </div>}
          <ul className={cn("flex flex-col gap-1", !game && "lg:hidden")} data-testid={game && match ? `court-score-${match.id}` : undefined}>
            {(["a", "b"] as const).map((side) => {
              const points = game?.current?.[side] ?? 0;
              const other = game?.current?.[side === "a" ? "b" : "a"] ?? 0;
              const name = side === "a" ? teams.name_a : teams.name_b;
              const short = game ? shortName(name) : name;
              return (
                <li key={side} className="flex items-baseline justify-between gap-2 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(2ch,auto)]">
                  <span title={name} className={cn("min-w-0 text-body lg:truncate lg:text-subhead", points > other && "font-semibold")}>
                    {short === name ? name : <>
                      <span className="lg:sr-only">{name}</span><span aria-hidden="true" className="hidden lg:inline">{short}</span>
                    </>}
                  </span>
                  {won && <span aria-label={c.compact.gamesWon(won[side])} data-games-won="" className="hidden text-footnote text-muted tabular-nums lg:block">{won[side]}</span>}
                  {game && <span data-current-points="" className={cn("shrink-0 text-display-score tabular-nums lg:text-right lg:text-title2", points < other && "text-muted", points > other && "lg:font-semibold")}>{points}</span>}
                </li>
              );
            })}
          </ul>
          </>
        ) : !archived && (
          <p title={hold ? why ?? undefined : undefined} className="text-body lg:truncate lg:text-subhead lg:text-secondary">
            {hold ? <>
              <span className="lg:sr-only">{why}</span>
              <span aria-hidden="true" className="hidden lg:inline">{compactReason(hold, shortName)}</span>
            </> : why}
          </p>
        )}

        {attendance && <p id={`${titleId}-attendance`} className={cn("text-footnote font-semibold text-warn", !match && "lg:sr-only")}>{attendance}</p>}

        {shown && shown.waiting > 0 && !shown.blocked && (
          <p className="text-footnote font-medium text-secondary">
            {shown.unsent.a + shown.unsent.b ? c.notSent(shown.unsent.a + shown.unsent.b) : c.changesNotSent(shown.waiting)}
          </p>
        )}

        <div className="mt-auto">
          <div className="hidden min-w-0 items-center justify-between gap-1 border-t border-hairline lg:flex">
            {teams && <p className="min-w-0 truncate text-footnote text-muted" title={meta}>
              {compactPlace(teams)}{game && ` · ${c.compact.game(game.index)}`}
            </p>}
            {scorer ? (
              <div className="group relative ml-auto shrink-0">
                <span className="flex size-11 items-center justify-center rounded-full focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus"
                  tabIndex={0} role="img" aria-label={c.scorer(initials || c.scorerAccount)} aria-describedby={`${titleId}-scorer`} data-court-scorer="">
                  <span aria-hidden="true" className="flex size-6 items-center justify-center rounded-full bg-chip text-footnote font-semibold text-secondary">{initials || "?"}</span>
                </span>
                <span id={`${titleId}-scorer`} role="tooltip" className="invisible absolute right-0 bottom-full z-20 w-max max-w-56 rounded-control bg-hero px-2 py-1 text-footnote text-on-hero shadow-float [overflow-wrap:anywhere] group-hover:visible group-focus-within:visible">{scorerLabel}</span>
              </div>
            ) : !archived && (
              <Link href={`${base}/setup/scorers`} aria-label={c.assignScorer(court)}
                className="ml-auto inline-flex min-h-11 shrink-0 items-center rounded-full focus-visible:outline-3 focus-visible:outline-focus">
                <span className="rounded-full bg-warn px-2 py-1 text-footnote font-semibold whitespace-nowrap text-warn">{c.compact.assign}</span>
              </Link>
            )}
          </div>
          {(meta || chooseInFooter) && (
            <div data-court-actions="" className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline pt-3 lg:border-0 lg:pt-0">
              {meta && <p className="min-w-[min(100%,7rem)] flex-1 text-footnote text-muted lg:hidden">
                {meta}
                {calledMinutes !== null && <> · <span className={cn(calledMinutes >= 10 && "font-semibold text-warn")}>{c.calledAgo(calledMinutes)}</span></>}
              </p>}
              {chooseInFooter && <Button variant="chip" size="sm" className="lg:min-h-11 lg:w-full lg:border lg:border-field lg:bg-surface lg:hover:bg-subtle" onClick={onChoose}>{c.chooseMatch}</Button>}
              {suggestion && kind === "free" && (
                <Button variant="lime" size="sm" className="lg:min-h-11 lg:w-full" aria-label={c.callTo(court)} aria-describedby={attendance ? `${titleId}-attendance` : undefined} disabled={busy || !online} onClick={() => void act("call", { match: suggestion.id, court })}><span>{c.call}{attendance && <span className="block text-footnote">{attendance}</span>}</span></Button>
              )}
              {match?.status === "called" && (
                <Button variant="lime" size="sm" className="lg:min-h-11 lg:w-full" aria-label={c.startMatch} disabled={items.some((i) => i.args.match === match.id)} onClick={() => score(match, "start")}>{c.start}</Button>
              )}
              {match?.status === "playing" && (
                <Button variant="lime" size="sm" className="lg:min-h-11 lg:w-full" href={`/tournaments/${state.id}?court=${court}`} aria-label={c.scoreCourt(court)}>{c.score}</Button>
              )}
            </div>
          )}
          <p className={cn("text-footnote text-muted lg:hidden", (meta || chooseInFooter) && "pt-3")}>
            {scorerLabel}
            {!archived && !scorer && <> · <Link href={`${base}/setup/scorers`} className="font-medium text-ink underline underline-offset-2" aria-label={c.assignScorer(court)}>{c.assign}</Link></>}
          </p>
        </div>
      </section>

      {(hasMenu || scorer) && <ActionMenu open={more} onClose={() => setMore(false)} title={c.court(court)}
        subtitle={match ? c.vs(match.name_a, match.name_b) : undefined}
        details={(scorer || suggestion) && <div className="hidden text-subhead text-secondary [overflow-wrap:anywhere] lg:block">
          {!match && suggestion && <p>{c.vs(suggestion.name_a, suggestion.name_b)}</p>}
          {scorer && <p>{scorerLabel}</p>}
        </div>}
        actions={menu} />}
    </Card>
  );
}
