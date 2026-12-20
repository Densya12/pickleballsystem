"use client";

import { partialAttendanceLabel } from "./attendance-label";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BackLink, BottomSheet, Button, Notice, PageShell } from "@/components/ui";
import { UndoIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { courtNumbers, gameState, gamesWon, matchOnCourt, maxGames, pendingFor, shownScore, suggestions } from "@/lib/tournament/courts";
import { gameRules, type DeskMatch, type DeskState } from "@/lib/tournament/desk";
import { poolLabel } from "@/lib/tournament/draw";
import { useTournamentDesk } from "@/lib/tournament/useTournamentDesk";
import { SyncChip } from "./SyncChip";
import { GameLineup, MatchLineups, useLineupGames } from "./LineupView";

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
  const picker = useRef<HTMLDivElement>(null);
  const shownCourt = state ? picked ?? courts.find((n) => matchOnCourt(state, n)) ?? courts[0] ?? null : null;
  // The court row scrolls sideways on a phone: bring the selected court into view (on load, and when
  // the court changes). Smooth only without prefers-reduced-motion; "nearest" never scrolls the page.
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    picker.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.scrollIntoView?.({ inline: "nearest", block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [shownCourt]);
  const back = state?.admin
    ? <BackLink href={`/admin/tournaments/${state.id}/desk`} label={t.tournamentFlow.tabs.courts} />
    : <BackLink href="/tournaments" label={c.myCourts} />;

  if (!state) {
    return <PageShell title={d.scorer} top={<BackLink href="/tournaments" label={c.myCourts} />}><Notice kind="error">{d.unavailable}</Notice></PageShell>;
  }
  const court = shownCourt;
  const top = <>{back}<SyncChip online={flow.online} items={flow.items} className="min-w-0 shrink! [overflow-wrap:anywhere]" /></>;
  if (court === null) {
    return <PageShell title={state.name} top={top}><p>{c.noCourts}</p></PageShell>;
  }
  const match = matchOnCourt(state, court);
  const attendance = match ? partialAttendanceLabel(match, c.attendance) : "";
  const next = state.admin && !match ? suggestions(state).get(court) : undefined;

  const place = match?.stage && match.stage !== "pool"
    ? t.advancement.labels[match.stage]
    : match ? t.tournament.pool(poolLabel(match.pool_number - 1)) : null;
  const shown = match ? shownScore(match, flow.items) : null;
  const progress = match && shown && match.status === "playing" ? scoreSubtitle(match, shown.games, c) : [];
  const subtitle = [place, ...progress].filter(Boolean).join(" · ") || state.name;
  return (
    <PageShell title={c.court(court)} subtitle={subtitle} top={top}>
      <div className="flex flex-col gap-4">
        {courts.length > 1 && (
          <div ref={picker} role="group" aria-label={c.courtPicker} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {courts.map((n) => (
              <Button
                key={n}
                size="sm"
                variant={n === court ? "primary" : "outline"}
                className="shrink-0 whitespace-nowrap"
                aria-pressed={n === court}
                onClick={() => { setPicked(n); router.replace(`?court=${n}`, { scroll: false }); }}
              >
                {/* One line per court (never "C/o/u/r/t"): the row scrolls sideways instead of squeezing. */}
                <span className="[overflow-wrap:normal]">
                  {c.court(n)}{matchOnCourt(state, n) ? ` · ${c.status[matchOnCourt(state, n)!.status === "called" ? "called" : "playing"]}` : ""}
                </span>
              </Button>
            ))}
          </div>
        )}
        {attendance && <Notice kind="warning">{attendance}</Notice>}
        {match && shown ? (
          <ScorePad key={match.id} match={match} flow={flow} shown={shown} />
        ) : (
          <div className="flex flex-col gap-2 rounded-group bg-surface p-4">
            <p className="text-headline font-semibold">{c.waitingCall(court)}</p>
            {next && <p className="text-muted">{c.suggestedNext(next.name_a, next.name_b)}</p>}
          </div>
        )}
      </div>
    </PageShell>
  );
}

function scoreSubtitle(match: DeskMatch, games: ReturnType<typeof shownScore>["games"], c: ReturnType<typeof useT>["tournamentCourts"]) {
  const rules = match.scoring_rules;
  const { index, name } = gameState(games, rules);
  const points = rules ? gameRules(rules, index).points : null;
  const won = gamesWon(games, rules);
  const target = points !== null && (name || points !== rules?.points) ? c.gameTo(points) : null;
  return [c.gameOf(index, maxGames(rules)), name, target, c.gamesTally(won.a, won.b)];
}

function ScorePad({ match: m, flow, shown }: { match: DeskMatch; flow: Flow; shown: ReturnType<typeof shownScore> }) {
  const t = useT();
  const c = t.tournamentCourts;
  const toolbar = useRef<HTMLDivElement>(null);
  const toolbarSpace = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = toolbar.current;
    const space = toolbarSpace.current;
    if (!bar || !space) return;
    // Keep the bottom item reachable when the phone toolbar wraps at larger text sizes.
    const measure = () => { space.style.height = `${bar.getBoundingClientRect().height}px`; };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(bar);
    return () => observer?.disconnect();
  }, [m.status]);
  const [taps, setTaps] = useState<{ game: number; side: "a" | "b" }[]>([]);
  const [fixing, setFixing] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  const [finalOpen, setFinalOpen] = useState(false);
  /** T8: the score at which the scorer said "Keep playing" (the sheet asks again once the score changes). */
  const [keptAt, setKeptAt] = useState<string | null>(null);
  const rules = m.scoring_rules;
  const { current, gameWon, matchWon, index, reached, ended, confirmEnd } = gameState(shown.games, rules);
  const won = gamesWon(shown.games, rules);
  const blocked = shown.blocked > 0;
  const unsent = shown.unsent.a + shown.unsent.b;
  const sending = shown.waiting > 0 && !blocked;
  const sendingFirst = flow.online && sending;
  const finalQueued = !blocked && pendingFor(flow.items, m.id).some((item) => item.args.kind === "finalize");
  const name = (side: "a" | "b") => (side === "a" ? m.name_a : m.name_b);
  const mine = taps.filter((x) => x.game === index);
  // T8 "Game over?": asked when a confirm-end game reaches a winning score, again after each new score.
  const scoreKey = current ? `${index}:${current.a}-${current.b}` : null;
  const asking = !!reached && !blocked && keptAt !== scoreKey;
  const result = matchWon ? c.matchWon(name(matchWon), won[matchWon], won[matchWon === "a" ? "b" : "a"])
    : gameWon && current ? c.gameWon(index, name(gameWon), current.a, current.b) : null;
  // Line-ups: who plays this game (and the next one in "Start game N"), and every game under "All games".
  const lineupGames = useLineupGames(flow.state);
  const lineupFor = (game: number) => {
    const g = lineupGames.find((x) => x.game === game);
    return g && flow.state ? <GameLineup state={flow.state} match={m} game={g} current className="rounded-group bg-surface px-4 py-3" /> : null;
  };
  const allLineups = lineupGames.length > 0 && flow.state && (
    <details className="rounded-group bg-surface px-4 py-2" data-all-lineups>
      <summary className="min-h-11 cursor-pointer content-center font-semibold">{t.lineups.allGames}</summary>
      <div className="-mx-4 pb-2"><MatchLineups state={flow.state} match={m} games={lineupGames} /></div>
    </details>
  );

  if (m.status === "called") {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-title3 font-semibold [overflow-wrap:anywhere]">{c.vs(m.name_a, m.name_b)}</p>
        <p className="text-muted">{c.status.called}</p>
        {lineupFor(1)}
        <Button size="lg" fullWidth disabled={blocked || sending} onClick={() => flow.score(m, "start")}>{c.startMatch}</Button>
        {allLineups}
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
      {blocked && (
        <Notice kind="error">
          <p>{c.conflict(Math.max(1, shown.waiting))}</p>
          <Button size="md" variant="outline" className="mt-2 whitespace-normal" onClick={() => { flow.discard(m.id); setTaps([]); }}>{c.showSaved}</Button>
        </Notice>
      )}

      {!matchWon && lineupFor(gameWon ? index + 1 : index)}
      <div className="flex flex-col gap-3 sm:landscape:flex-row">
        {(["a", "b"] as const).map((side) => {
          const score = current?.[side] ?? 0;
          const pending = shown.unsent[side] > 0;
          const leading = score > (current?.[side === "a" ? "b" : "a"] ?? 0);
          return (
            <button
              key={side}
              type="button"
              aria-label={c.addPoint(name(side), score)}
              data-leading={leading || undefined}
              data-unsent={pending || undefined}
              disabled={!!gameWon || blocked || finalQueued}
              onClick={() => add(side)}
              className={cn(
                "@container flex min-h-[clamp(11rem,32dvh,19rem)] w-full min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-sheet border-2 px-4 py-5 select-none",
                result && "min-h-24 py-2",
                "motion-safe:transition-transform motion-safe:active:scale-[0.98] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:active:scale-100",
                leading ? "bg-accent text-on-accent" : "bg-surface text-ink",
                pending ? "border-dashed border-current" : "border-transparent",
              )}
            >
              <span className="w-full text-title3 font-semibold [overflow-wrap:anywhere]">{name(side)}</span>
              <span
                className={cn(result ? "text-display-score" : "text-display-scorer", "font-bold tabular-nums")}
                // The 128px role scales with text size, with room for multi-digit scores on narrow screens.
                style={{ ...(result ? {} : { fontSize: `min(var(--text-display-scorer), ${140 / String(score).length}cqi)` }), ...(pending && { WebkitTextFillColor: "transparent", WebkitTextStroke: "2px currentColor" }) }}
              >
                {score}
              </span>
              {!result && <span className={cn("text-footnote", !leading && "text-secondary")}>{c.tapToAdd}</span>}
            </button>
          );
        })}
      </div>

      {(unsent > 0 || sending) && (
        <p role="status" className="text-footnote font-medium text-secondary">{unsent ? c.notSent(unsent) : c.changesNotSent(shown.waiting)}</p>
      )}

      {result && <Notice kind="success">{result}</Notice>}
      {confirmEnd && !ended && !matchWon && !reached && <p className="text-footnote text-muted">{c.confirmHint}</p>}
      {allLineups}

      <div ref={toolbarSpace} aria-hidden className="h-16 lg:hidden" />
      <div ref={toolbar} data-scorer-actions className="fixed inset-x-4 bottom-0 z-10 mx-auto flex flex-col gap-2 rounded-group border border-hairline bg-page px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:max-w-[688px] lg:static lg:mx-0 lg:max-w-none">
        {result && !finalQueued && <div className="flex flex-wrap items-center gap-2">
          {sendingFirst && <p className="w-full text-footnote text-secondary">{c.sendingFirst}</p>}
          <Button size="md" className="flex-1" disabled={blocked || sendingFirst}
            onClick={() => matchWon ? setFinalOpen(true) : setStartOpen(true)}>
            {matchWon ? c.sendFinal : c.startGame(index + 1)}
          </Button>
          {ended && <Button variant="chip" size="md" disabled={blocked}
            onClick={() => { setKeptAt(scoreKey); flow.score(m, "reopen_game"); }}>{c.reopen}</Button>}
        </div>}
        {reached && !asking && !blocked && <Button variant="outline" size="md" onClick={() => setKeptAt(null)}>{c.gameOverTitle}</Button>}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="chip" size="md" aria-label={c.undo} disabled={!mine.length || blocked || ended || finalQueued} onClick={undo}>
            <UndoIcon className="size-4 shrink-0" />{c.undoShort}
          </Button>
          <Button variant="chip" size="md" aria-expanded={fixing} disabled={finalQueued}
            onClick={() => setFixing(!fixing)}>{fixing ? c.doneFixing : c.fixScore}</Button>
        </div>
        {fixing && !finalQueued && <div className="grid grid-cols-2 gap-2">
          {(["a", "b"] as const).map((side) => (
            <Button key={side} variant="outline" size="md" aria-label={c.minusPoint(name(side))}
              disabled={blocked || ended || (current?.[side] ?? 0) === 0}
              onClick={() => flow.score(m, "point", { side, delta: -1 })}>−1 · {name(side)}</Button>
          ))}
        </div>}
      </div>

      <BottomSheet
        open={asking}
        onClose={() => setKeptAt(scoreKey)}
        title={c.gameOverTitle}
        subtitle={reached && current ? c.gameOverLine(current.a, current.b, name(reached), index) : undefined}
        footer={<div className="flex flex-wrap gap-2">
          <Button size="md" className="flex-1" onClick={() => { setKeptAt(null); flow.score(m, "end_game"); }}>{c.gameOver}</Button>
          <Button variant="outline" size="md" onClick={() => setKeptAt(scoreKey)}>{c.keepPlaying}</Button>
        </div>}
      >
        <p className="text-footnote text-muted">{c.gameOverBody}</p>
      </BottomSheet>

      <BottomSheet
        open={startOpen && !!gameWon && !matchWon && !blocked}
        onClose={() => setStartOpen(false)}
        title={c.startGame(index + 1)}
        subtitle={gameWon && current ? c.gameWon(index, name(gameWon), current.a, current.b) : undefined}
        footer={<Button size="md" fullWidth disabled={sendingFirst}
          onClick={() => { setStartOpen(false); flow.score(m, "next"); setTaps([]); }}>{c.startGame(index + 1)}</Button>}
      >{null}</BottomSheet>

      <BottomSheet open={finalOpen && !!matchWon && !blocked} onClose={() => setFinalOpen(false)} title={c.finalTitle} subtitle={matchWon ? c.winner(name(matchWon)) : undefined}
        footer={<div className="grid grid-cols-1 gap-2">
          <Button size="md" fullWidth disabled={sendingFirst || finalQueued} onClick={() => { setFinalOpen(false); flow.score(m, "finalize"); }}>{c.sendFinal}</Button>
          <Button variant="ghost" size="md" fullWidth onClick={() => setFinalOpen(false)}>{c.notYet}</Button>
        </div>}>
        <ul className="flex flex-col gap-1 rounded-group bg-surface px-4 py-3 tabular-nums">
          {shown.games.map((g, i) => <li key={i}>{c.gameLine(i + 1, g.a, g.b)}{rules && gameRules(rules, i + 1).name && <span className="text-muted"> · {gameRules(rules, i + 1).name}</span>}</li>)}
        </ul>
        <p className="text-footnote text-muted">{c.finalBody}</p>
      </BottomSheet>
    </div>
  );
}
