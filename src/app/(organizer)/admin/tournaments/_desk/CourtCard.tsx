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
import { useBlockerText, useNow, usePlace, useSpeak } from "./labels";

export function CourtCard({ court, match, suggestion, waiting, onChoose }: {
  court: number;
  match: DeskMatch | null;
  suggestion: DeskMatch | null;
  waiting: DeskMatch[];
  onChoose: () => void;
}) {
  const c = useT().tournamentCourts;
  const { state, items, busy, online, act, score, archived } = useDesk();
  const titleId = useId();
  const place = usePlace();
  const reasonText = useBlockerText();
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
  const firstBlocked = waiting.find((m) => m.ineligible);
  const why = firstBlocked ? reasonText(blocker(state, firstBlocked, now)) : waiting.length ? c.nothingCallable : c.noneLeft;
  const calledAt = match?.status === "called" && match.called_at ? Date.parse(match.called_at) : NaN;
  const calledMinutes = Number.isFinite(calledAt) ? Math.max(0, Math.floor((now - calledAt) / 60_000)) : null;

  let meta;
  if (game && match && shown) {
    const won = gamesWon(shown.games.slice(0, -1), match.scoring_rules);
    const name = game.name ? c.gameNamed(game.index, game.name) : c.gameOf(game.index, maxGames(match.scoring_rules));
    meta = `${name} · ${c.games(won.a, won.b)} · ${place(match)}`;
  } else if (match) {
    meta = place(match);
  } else if (suggestion) {
    meta = `${c.upNext} · ${place(suggestion)}`;
  }

  return (
    <Card className="min-w-0 [overflow-wrap:anywhere]">
      <section aria-labelledby={titleId} className="flex h-full min-w-0 flex-col gap-3" data-court={court} data-state={kind}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 id={titleId} className="mr-auto text-headline">{c.court(court)}</h2>
          <StatusChip kind={kind} look="dot" className="min-w-0 shrink" />
          {hasMenu && (
            <IconButton label={c.more(court)} look="chip" onClick={() => setMore(true)}>
              <MoreIcon className="size-5" />
            </IconButton>
          )}
        </div>

        {teams ? (
          <ul className="flex flex-col gap-1" data-testid={game && match ? `court-score-${match.id}` : undefined}>
            {(["a", "b"] as const).map((side) => {
              const points = game?.current?.[side] ?? 0;
              const other = game?.current?.[side === "a" ? "b" : "a"] ?? 0;
              return (
                <li key={side} className="flex items-baseline justify-between gap-2">
                  <span className={cn("min-w-0 text-body", points > other && "font-semibold")}>{side === "a" ? teams.name_a : teams.name_b}</span>
                  {game && <span className={cn("shrink-0 text-display-score tabular-nums", points < other && "text-muted")}>{points}</span>}
                </li>
              );
            })}
          </ul>
        ) : !archived && <p className="text-body">{why}</p>}

        {attendance && <p id={`${titleId}-attendance`} className="text-footnote font-semibold text-warn">{attendance}</p>}

        {shown && shown.waiting > 0 && !shown.blocked && (
          <p className="text-footnote font-medium text-secondary">
            {shown.unsent.a + shown.unsent.b ? c.notSent(shown.unsent.a + shown.unsent.b) : c.changesNotSent(shown.waiting)}
          </p>
        )}

        <div className="mt-auto">
          {(meta || chooseInFooter) && (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline pt-3">
              {meta && <p className="min-w-[min(100%,7rem)] flex-1 text-footnote text-muted">
                {meta}
                {calledMinutes !== null && <> · <span className={cn(calledMinutes >= 10 && "font-semibold text-warn")}>{c.calledAgo(calledMinutes)}</span></>}
              </p>}
              {chooseInFooter && <Button variant="chip" size="sm" onClick={onChoose}>{c.chooseMatch}</Button>}
              {suggestion && kind === "free" && (
                <Button variant="lime" size="sm" aria-label={c.callTo(court)} aria-describedby={attendance ? `${titleId}-attendance` : undefined} disabled={busy || !online} onClick={() => void act("call", { match: suggestion.id, court })}><span>{c.call}{attendance && <span className="block text-footnote">{attendance}</span>}</span></Button>
              )}
              {match?.status === "called" && (
                <Button variant="lime" size="sm" aria-label={c.startMatch} disabled={items.some((i) => i.args.match === match.id)} onClick={() => score(match, "start")}>{c.start}</Button>
              )}
              {match?.status === "playing" && (
                <Button variant="lime" size="sm" href={`/tournaments/${state.id}?court=${court}`} aria-label={c.scoreCourt(court)}>{c.score}</Button>
              )}
            </div>
          )}
          <p className={cn("text-footnote text-muted", (meta || chooseInFooter) && "pt-3")}>
            {c.scorer(scorer ? scorer.email ?? c.scorerAccount : c.scorerNone)}
            {!archived && !scorer && <> · <Link href={`${base}/setup/scorers`} className="font-medium text-ink underline underline-offset-2" aria-label={c.assignScorer(court)}>{c.assign}</Link></>}
          </p>
        </div>
      </section>

      {match ? (
        <ActionMenu open={more} onClose={() => setMore(false)} title={c.court(court)} subtitle={c.vs(match.name_a, match.name_b)} actions={[
          { key: "match", label: c.openMatch, href: `${base}/matches/${match.id}` },
          ...(match.status === "called" ? [
            { key: "read", label: c.readAloud, onSelect: () => speak(match) },
            { key: "cancel", label: c.cancelCall, destructive: true, onSelect: () => { void act("cancel", { match: match.id }); } },
          ] : []),
        ]} />
      ) : suggestion && (
        <ActionMenu open={more} onClose={() => setMore(false)} title={c.court(court)} actions={[
          { key: "choose", label: c.chooseAnotherMatch, onSelect: onChoose },
        ]} />
      )}
    </Card>
  );
}
