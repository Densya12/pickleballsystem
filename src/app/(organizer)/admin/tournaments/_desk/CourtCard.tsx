"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { BottomSheet, Button, Card, IconButton, ListGroup, ListRow, RowText } from "@/components/ui";
import { MoreIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { blocker, callOrder, gameState, gamesWon, maxGames, shownScore } from "@/lib/tournament/courts";
import type { DeskMatch } from "@/lib/tournament/desk";
import { useDesk } from "./DeskContext";
import { useBlockerText, useNow, usePlace, useSpeak } from "./labels";

const STATE_CHIP = {
  free: "bg-chip text-secondary",
  called: "bg-warn text-warn",
  playing: "bg-accent-soft text-on-accent-soft",
} as const;

/**
 * T7 step 9 (D46, PD-2): one court on the Courts tab, by its state.
 * Free: its suggested match and "Call to Court N", or why nothing can be
 * called, by team name. Called: the teams, how long ago, Read aloud and
 * Start. Playing: the score, the game, and Score (the scorer screen).
 */
export function CourtCard({ court, match, suggestion, onChoose }: {
  court: number;
  match: DeskMatch | null;
  suggestion: DeskMatch | null;
  onChoose: () => void;
}) {
  const t = useT();
  const c = t.tournamentCourts;
  const { state, items, busy, online, act, score } = useDesk();
  const titleId = useId();
  const place = usePlace();
  const reasonText = useBlockerText();
  const speak = useSpeak();
  const now = useNow();
  const [more, setMore] = useState(false);
  if (!state) return null;
  const kind = match ? (match.status === "called" ? "called" : "playing") : "free";
  const scorer = state.assignments.find((s) => s.court === court);
  const disabled = busy || !online;
  const base = `/admin/tournaments/${state.id}`;

  // Nothing to suggest here: the first match that has to wait says why, by name. If the only
  // callable ones share a team with another court's suggestion, there is nothing to call yet.
  const waiting = !match && !suggestion ? callOrder(state) : [];
  const firstBlocked = waiting.find((m) => m.ineligible) ?? null;
  const why = firstBlocked ? reasonText(blocker(state, firstBlocked, now)) : waiting.length ? c.nothingCallable : null;

  return (
    <Card className="flex min-w-0 flex-col gap-3 [overflow-wrap:anywhere]">
      <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-3" data-court={court} data-state={kind}>
        <div className="flex items-center justify-between gap-2">
          <h2 id={titleId} className="text-title3">{c.court(court)}</h2>
          <span className={cn("inline-flex shrink-0 items-center rounded-full px-2.5 py-[3px] text-footnote font-medium", STATE_CHIP[kind])}>{c.status[kind]}</span>
        </div>

        {/* PD-9: the scorer by email, never a user ID. */}
        <p className="text-footnote text-muted">
          {c.scorer(scorer ? scorer.email ?? c.scorerAccount : c.scorerNone)}
          {!scorer && <> · <Link href={`${base}/setup/scorers`} className="font-medium text-ink underline underline-offset-2" aria-label={c.assignScorer(court)}>{c.assign}</Link></>}
        </p>

        {kind === "free" && (suggestion ? (
          <div className="flex flex-col gap-1">
            <p className="text-footnote font-medium text-secondary">{c.upNext}</p>
            <p className="font-semibold">{c.vs(suggestion.name_a, suggestion.name_b)}</p>
            <p className="text-footnote text-muted">{place(suggestion)}</p>
          </div>
        ) : (
          <p className="text-body">{why ?? c.noneLeft}</p>
        ))}

        {match && <MatchLines match={match} now={now} />}

        <div className="flex flex-wrap items-center gap-2">
          {kind === "free" && suggestion && (
            <Button variant="lime" size="md" className="whitespace-normal" disabled={disabled} onClick={() => void act("call", { match: suggestion.id, court })}>
              {c.callTo(court)}
            </Button>
          )}
          {kind === "free" && callOrder(state).length > 0 && (
            <Button variant="ghost" size="md" className="whitespace-normal" onClick={onChoose}>{c.chooseAnother}</Button>
          )}
          {match?.status === "called" && <>
            <Button variant="outline" size="md" onClick={() => speak(match)}>{c.readAloud}</Button>
            <Button variant="outline" size="md" disabled={!!items.some((i) => i.args.match === match.id)} onClick={() => score(match, "start")}>{c.startMatch}</Button>
          </>}
          {match?.status === "playing" && (
            <Button variant="outline" size="md" href={`/tournaments/${state.id}?court=${court}`} aria-label={c.scoreCourt(court)}>{c.score}</Button>
          )}
          {match && (
            <IconButton label={c.more(court)} look="outline" className="ml-auto" onClick={() => setMore(true)}>
              <MoreIcon className="size-5" />
            </IconButton>
          )}
        </div>
      </section>

      {match && (
        <BottomSheet open={more} onClose={() => setMore(false)} title={c.court(court)} subtitle={c.vs(match.name_a, match.name_b)}>
          <ListGroup>
            <ListRow href={`${base}/matches/${match.id}`}><RowText title={c.openMatch} /></ListRow>
            {match.status === "called" && (
              <ListRow onClick={() => { setMore(false); void act("cancel", { match: match.id }); }}>
                <span className="font-medium text-danger">{c.cancelCall}</span>
              </ListRow>
            )}
          </ListGroup>
          <Button variant="ghost" size="md" onClick={() => setMore(false)}>{c.close}</Button>
        </BottomSheet>
      )}
    </Card>
  );
}

/** A called or playing match: the teams, the score of the current game, "Game 2 of 3 · games 1–0". */
function MatchLines({ match, now }: { match: DeskMatch; now: number }) {
  const t = useT();
  const c = t.tournamentCourts;
  const { items } = useDesk();
  const place = usePlace();
  if (match.status === "called") {
    const min = match.called_at ? Math.floor((now - Date.parse(match.called_at)) / 60_000) : 0;
    return (
      <div className="flex flex-col gap-1">
        <p className="font-semibold">{c.vs(match.name_a, match.name_b)}</p>
        <p className="text-footnote text-muted">{place(match)} · {c.calledAgo(min)}</p>
      </div>
    );
  }
  const shown = shownScore(match, items);
  const { current, index, name: gameName } = gameState(shown.games, match.scoring_rules);
  const won = gamesWon(shown.games.slice(0, -1), match.scoring_rules);
  return (
    <div className="flex flex-col gap-2">
      <dl className="flex flex-col gap-1" data-testid={`court-score-${match.id}`}>
        {(["a", "b"] as const).map((side) => (
          <div key={side} className="flex items-baseline justify-between gap-3">
            <dt className="min-w-0 font-semibold">{side === "a" ? match.name_a : match.name_b}</dt>
            <dd className="text-display-score font-semibold tabular-nums">{current?.[side] ?? 0}</dd>
          </div>
        ))}
      </dl>
      <p className="text-footnote text-muted">{place(match)} · {c.gameOf(index, maxGames(match.scoring_rules))}{gameName && <> · {gameName}</>} · {c.games(won.a, won.b)}</p>
      {shown.waiting > 0 && !shown.blocked && <p className="text-footnote font-medium text-secondary">{shown.unsent.a + shown.unsent.b ? c.notSent(shown.unsent.a + shown.unsent.b) : c.changesNotSent(shown.waiting)}</p>}
    </div>
  );
}
