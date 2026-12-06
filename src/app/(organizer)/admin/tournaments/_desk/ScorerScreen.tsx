"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BackLink, BottomSheet, Button, Notice, PageShell } from "@/components/ui";
import { UndoIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { courtNumbers, gameState, gamesWon, matchOnCourt, maxGames, shownScore, suggestions } from "@/lib/tournament/courts";
import { gameRules, type DeskMatch, type DeskState } from "@/lib/tournament/desk";
import { useTournamentDesk } from "@/lib/tournament/useTournamentDesk";
import { SyncChip } from "./SyncChip";
import { usePlace } from "./labels";

type Flow = ReturnType<typeof useTournamentDesk>;

/** The courts this person scores: every court for a platform admin, else their own (D45). */
export function scorerCourts(state: DeskState): number[] {
  return state.admin ? courtNumbers(state) : [...new Set(state.assignments.map((a) => a.court))].sort((a, b) => a - b);
}

/**
 * T7 step 11 (D46, PD-5 to PD-8): the scorer's screen. One court; a court
 * switcher only with more than one. Two big score buttons (one tap = +1),
 * Undo last point (this device), Fix score for −1. Points not sent yet are
 * drawn differently and counted (PD-6). After a game, a big "Start game N",
 * never automatic (PD-7). The last game opens "Send final result" (PD-8).
 * Landscape puts the two buttons side by side.
 */
export function ScorerScreen({ initial, userId, court: wanted }: { initial: DeskState; userId: string; court?: number }) {
  const t = useT();
  const c = t.tournamentCourts;
  const d = t.tournamentDesk;
  const router = useRouter();
  const flow = useTournamentDesk(initial, userId);
  const { state } = flow;
  const courts = state ? scorerCourts(state) : [];
  const [picked, setPicked] = useState<number | null>(wanted && courts.includes(wanted) ? wanted : null);
  const back = state?.admin
    ? <BackLink href={`/admin/tournaments/${state.id}/desk`} label={t.tournamentFlow.tabs.courts} />
    : <BackLink href="/tournaments" label={c.myTournaments} />;

  if (!state) {
    return <PageShell title={d.scorer} top={<BackLink href="/tournaments" label={c.myTournaments} />}><Notice kind="error">{d.unavailable}</Notice></PageShell>;
  }
  const court = picked ?? courts.find((n) => matchOnCourt(state, n)) ?? courts[0] ?? null;
  const top = <>{back}<SyncChip online={flow.online} items={flow.items} /></>;
  if (court === null) {
    return <PageShell title={state.name} top={top}><p>{c.noCourts}</p></PageShell>;
  }
  const match = matchOnCourt(state, court);
  const next = state.admin && !match ? suggestions(state).get(court) : undefined;

  return (
    <PageShell title={c.court(court)} subtitle={state.name} top={top}>
      <div className="flex flex-col gap-4">
        {courts.length > 1 && (
          <div role="group" aria-label={c.courtPicker} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {courts.map((n) => (
              <Button
                key={n}
                size="sm"
                variant={n === court ? "primary" : "outline"}
                aria-pressed={n === court}
                onClick={() => { setPicked(n); router.replace(`?court=${n}`, { scroll: false }); }}
              >
                {c.court(n)}{matchOnCourt(state, n) ? ` · ${c.status[matchOnCourt(state, n)!.status === "called" ? "called" : "playing"]}` : ""}
              </Button>
            ))}
          </div>
        )}
        {!match ? (
          <div className="flex flex-col gap-2 rounded-group bg-surface p-4">
            <p className="text-headline font-semibold">{c.waitingCall(court)}</p>
            {next && <p className="text-muted">{c.suggestedNext(next.name_a, next.name_b)}</p>}
          </div>
        ) : (
          <ScorePad key={match.id} match={match} flow={flow} />
        )}
      </div>
    </PageShell>
  );
}

function ScorePad({ match: m, flow }: { match: DeskMatch; flow: Flow }) {
  const t = useT();
  const c = t.tournamentCourts;
  const place = usePlace();
  const [taps, setTaps] = useState<{ game: number; side: "a" | "b" }[]>([]);
  const [fixing, setFixing] = useState(false);
  const [finalOpen, setFinalOpen] = useState(false);
  /** T8: the score at which the scorer said "Keep playing" (the sheet asks again once the score changes). */
  const [keptAt, setKeptAt] = useState<string | null>(null);
  const shown = shownScore(m, flow.items);
  const rules = m.scoring_rules;
  const { current, gameWon, matchWon, index, reached, ended, confirmEnd, name: gameName } = gameState(shown.games, rules);
  const own = rules ? gameRules(rules, index) : null;
  const won = gamesWon(shown.games, rules);
  const before = gamesWon(shown.games.slice(0, -1), rules);
  const blocked = shown.blocked > 0;
  const unsent = shown.unsent.a + shown.unsent.b;
  const sending = shown.waiting > 0 && !blocked;
  const name = (side: "a" | "b") => (side === "a" ? m.name_a : m.name_b);
  const mine = taps.filter((x) => x.game === index);
  // T8 "Game over?": asked when a confirm-end game reaches a winning score, again after each new score.
  const scoreKey = current ? `${index}:${current.a}-${current.b}` : null;
  const asking = !!reached && !blocked && keptAt !== scoreKey;

  const header = (
    <p className="text-footnote font-medium text-secondary">
      {place(m)}
      {m.status === "playing" && <>
        {" · "}{c.gameOf(index, maxGames(rules))}
        {gameName && <> · {gameName}</>}
        {own && rules && own.points !== rules.points && <> · {c.gameTo(own.points)}</>}
        {" · "}{c.games(before.a, before.b)}
      </>}
    </p>
  );

  if (m.status === "called") {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <p className="text-title3 font-semibold [overflow-wrap:anywhere]">{c.vs(m.name_a, m.name_b)}</p>
        <p className="text-muted">{c.calledWaiting}</p>
        <Button size="lg" fullWidth disabled={blocked || sending} onClick={() => flow.score(m, "start")}>{c.startMatch}</Button>
      </div>
    );
  }

  function add(side: "a" | "b") {
    flow.score(m, "point", { side, delta: 1 });
    setTaps((x) => [...x.filter((tap) => tap.game === index), { game: index, side }]);
  }
  function undo() {
    const last = mine.at(-1);
    if (!last) return;
    flow.score(m, "point", { side: last.side, delta: -1 });
    setTaps(mine.slice(0, -1));
  }

  return (
    <div className="flex flex-col gap-4">
      {header}
      {blocked && (
        <Notice kind="error">
          <p>{c.conflict(Math.max(1, shown.waiting))}</p>
          <Button size="md" variant="outline" className="mt-2 whitespace-normal" onClick={() => { flow.discard(m.id); setTaps([]); }}>{c.showSaved}</Button>
        </Notice>
      )}

      <div className="flex flex-col gap-3 landscape:flex-row">
        {(["a", "b"] as const).map((side) => {
          const score = current?.[side] ?? 0;
          const pending = shown.unsent[side] > 0;
          return (
            <button
              key={side}
              type="button"
              aria-label={c.addPoint(name(side), score)}
              data-unsent={pending || undefined}
              disabled={!!gameWon || blocked}
              onClick={() => add(side)}
              className={cn(
                "flex min-h-[136px] flex-1 flex-col items-center justify-center gap-1 rounded-[20px] bg-surface px-4 py-4 text-ink transition-transform select-none",
                "active:scale-[0.98] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:active:scale-100 landscape:min-h-[55dvh]",
                pending ? "border-2 border-dashed border-ink" : "border border-quiet",
                gameWon && gameWon !== side && "opacity-60",
              )}
            >
              <span className="text-headline font-semibold [overflow-wrap:anywhere]">{name(side)}</span>
              <span
                className={cn(
                  "text-display-number font-semibold tabular-nums",
                  // PD-6: an unsent number is drawn in outline, not only labelled.
                  pending && "text-transparent [-webkit-text-stroke:2px_var(--text-color-ink)]",
                )}
              >
                {score}
              </span>
              <span className="text-footnote text-muted">{c.tapToAdd}</span>
            </button>
          );
        })}
      </div>

      {(unsent > 0 || sending) && (
        <p role="status" className="text-footnote font-medium text-secondary">{unsent ? c.notSent(unsent) : c.changesNotSent(shown.waiting)}</p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="md" disabled={!mine.length || blocked || ended} onClick={undo}>
          <UndoIcon className="size-4" />{c.undo}
        </Button>
        <Button variant="ghost" size="md" aria-expanded={fixing} onClick={() => setFixing(!fixing)}>{fixing ? c.doneFixing : c.fixScore}</Button>
      </div>
      {fixing && (
        <div className="grid grid-cols-2 gap-2">
          {(["a", "b"] as const).map((side) => (
            <Button key={side} variant="outline" size="md" className="whitespace-normal" aria-label={c.minusPoint(name(side))} disabled={blocked || ended || (current?.[side] ?? 0) === 0} onClick={() => flow.score(m, "point", { side, delta: -1 })}>
              −1 · {name(side)}
            </Button>
          ))}
        </div>
      )}

      {confirmEnd && !ended && !matchWon && (
        reached && !asking
          ? <Button variant="outline" size="md" className="self-start" disabled={blocked} onClick={() => setKeptAt(null)}>{c.gameOverTitle}</Button>
          : <p className="text-footnote text-muted">{c.confirmHint}</p>
      )}
      {gameWon && !matchWon && current && (
        <div className="flex flex-col gap-3">
          <Notice kind="success">{c.gameWon(index, name(gameWon), current.a, current.b)}</Notice>
          {sending && <p className="text-footnote text-secondary">{c.sendingFirst}</p>}
          <Button size="lg" fullWidth disabled={blocked || sending} onClick={() => { flow.score(m, "next"); setTaps([]); }}>{c.startGame(index + 1)}</Button>
          {ended && <Button variant="ghost" size="md" disabled={blocked} onClick={() => { setKeptAt(scoreKey); flow.score(m, "reopen_game"); }}>{c.reopen}</Button>}
        </div>
      )}
      {matchWon && (
        <div className="flex flex-col gap-3">
          <Notice kind="success">{c.matchWon(name(matchWon), won[matchWon], won[matchWon === "a" ? "b" : "a"])}</Notice>
          {sending && <p className="text-footnote text-secondary">{c.sendingFirst}</p>}
          <Button size="lg" fullWidth disabled={blocked || sending} onClick={() => setFinalOpen(true)}>{c.sendFinal}</Button>
          {ended && <Button variant="ghost" size="md" disabled={blocked} onClick={() => { setKeptAt(scoreKey); flow.score(m, "reopen_game"); }}>{c.reopen}</Button>}
        </div>
      )}

      <BottomSheet
        open={asking}
        onClose={() => setKeptAt(scoreKey)}
        title={c.gameOverTitle}
        subtitle={reached && current ? c.gameOverLine(current.a, current.b, name(reached), index) : undefined}
      >
        <p className="text-footnote text-muted">{c.gameOverBody}</p>
        <Button size="lg" fullWidth onClick={() => { setKeptAt(null); flow.score(m, "end_game"); }}>{c.gameOver}</Button>
        <Button variant="outline" size="md" onClick={() => setKeptAt(scoreKey)}>{c.keepPlaying}</Button>
      </BottomSheet>

      <BottomSheet open={finalOpen} onClose={() => setFinalOpen(false)} title={c.finalTitle} subtitle={matchWon ? c.winner(name(matchWon)) : undefined}>
        <ul className="flex flex-col gap-1 rounded-group bg-surface px-4 py-3 tabular-nums">
          {shown.games.map((g, i) => <li key={i}>{c.gameLine(i + 1, g.a, g.b)}{rules && gameRules(rules, i + 1).name && <span className="text-muted"> · {gameRules(rules, i + 1).name}</span>}</li>)}
        </ul>
        <p className="text-footnote text-muted">{c.finalBody}</p>
        <Button size="lg" fullWidth onClick={() => { setFinalOpen(false); flow.score(m, "finalize"); }}>{c.sendFinal}</Button>
        <Button variant="ghost" size="md" onClick={() => setFinalOpen(false)}>{c.notYet}</Button>
      </BottomSheet>
    </div>
  );
}
