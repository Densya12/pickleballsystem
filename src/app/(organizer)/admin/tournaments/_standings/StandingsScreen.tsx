"use client";

import { useState } from "react";
import { Button, ListGroup, ListRow, RowText, SavedToast, Section } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { roundDraw } from "@/lib/tournament/advancement/knockout-draw";
import { poolsOnlyResult, type AdvancementState } from "@/lib/tournament/advancement/types";
import { poolLabel } from "@/lib/tournament/draw";
import { tournamentStage } from "@/lib/tournament/stage";
import { useDesk } from "../_desk/DeskContext";
import { BracketView, namesOf, PoolTable } from "./parts";
import { useAdvancement } from "./useAdvancement";

/**
 * T7 step 12 (D46): Desk › Standings. A stage card that says what's next
 * (with Confirm knockout once pool play is done), pool chips A–H, a compact
 * table per pool, the bracket once it exists, and a quiet row to
 * withdrawals, retirements, forfeits and tie orders.
 * T8 batch 3: with "Draw each round", once a round is decided the card says
 * "Quarterfinals done. Draw the semifinals." with the draw as its button, and
 * offers "Redraw the semifinals" until one of their matches is called.
 */
export function StandingsScreen({ initial, done, poolsOnly }: { initial: AdvancementState; done?: string; poolsOnly?: boolean }) {
  const t = useT();
  const s = t.tournamentStandings;
  const f = t.tournamentFlow;
  const { state } = useAdvancement(initial);
  const { state: desk, archived } = useDesk();
  const [pool, setPool] = useState<number | null>(null);
  // A confirmed knockout (?done=knockout) says so once.
  const toastKey = done ? done : null;
  const base = `/admin/tournaments/${state.id}`;

  const stage = tournamentStage({
    status: "drawn",
    teamCount: state.pools.reduce((n, p) => n + p.rows.length, 0),
    rulesConfirmed: desk?.confirmed ?? true,
    advancementConfirmed: state.bracket_confirmed,
    fixtures: state.matches,
    poolResult: poolsOnlyResult(state, !!poolsOnly),
  });
  const draw = stage.next.kind === "knockout" ? roundDraw(state) : null;
  const plural = (k: string) => t.advancement.roundsPlural[k] ?? k;
  const next = stage.next;
  const text = (() => {
    if (draw?.mode === "ready") return s.stage.drawReady(plural(draw.previous), plural(draw.stage));
    switch (next.kind) {
      case "set_rules": return s.stage.rules;
      case "pool_play": return s.stage.pool(next.done, next.total);
      case "confirm_knockout": return s.stage.poolDone;
      case "knockout": return s.stage.knockout(next.round ? t.advancement.labels[next.round] : f.steps.knockout);
      // Advancement matches carry team IDs, not names: name the champion from the standings (after any forfeit).
      case "champion": return s.stage.champion((state.champion && namesOf(state).get(state.champion)) || next.name);
      case "pool_results": return f.nextText.pool_results;
      case "review": return s.stage.review;
      default: return null;
    }
  })();
  const action =
    draw?.mode === "ready" ? { href: `${base}/standings/draw`, label: s.drawRound(plural(draw.stage)) }
    : next.kind === "set_rules" ? { href: `${base}/setup/scoring`, label: s.setRules }
      : next.kind === "confirm_knockout" ? { href: `${base}/standings/knockout?step=1`, label: s.confirmKnockout }
        : next.kind === "review" ? { href: `${base}/standings/exceptions#review-matches`, label: s.reviewChanges }
          : null;
  const shown = state.pools.filter((p) => pool === null || p.number === pool);

  return (
    <div className="flex flex-col gap-6">
      {!archived && text && (
        <div className="flex flex-col gap-3 rounded-group bg-surface p-4" data-stage={draw?.mode === "ready" ? "draw_round" : next.kind}>
          {poolsOnly && stage.step === "results" && <p className="text-footnote font-semibold text-secondary">{f.chip.results}</p>}
          <p className="text-headline font-semibold [overflow-wrap:anywhere]">{text}</p>
          {action && <Button href={action.href} size="lg" fullWidth>{action.label}</Button>}
          {draw?.mode === "redraw" && <Button href={`${base}/standings/draw`} variant="outline" size="md" className="self-start">{s.redrawRound(plural(draw.stage))}</Button>}
        </div>
      )}

      <Section id="pools" label={s.pools}>
        {state.pools.length > 1 && (
          <div role="group" aria-label={s.pools} className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
            {[null, ...state.pools.map((p) => p.number)].map((n) => (
              <button
                key={n ?? "all"}
                type="button"
                aria-pressed={pool === n}
                onClick={() => setPool(n)}
                className={cn("touch-target min-h-9 shrink-0 rounded-full px-4 text-footnote font-medium focus-visible:outline-3 focus-visible:outline-focus", pool === n ? "bg-primary text-on-primary" : "bg-surface text-ink")}
              >
                {n === null ? s.allPools : t.tournament.pool(poolLabel(n - 1))}
              </button>
            ))}
          </div>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          {shown.map((p) => <PoolTable key={p.id} pool={p} state={state} />)}
        </div>
      </Section>

      {!poolsOnly && <Section id="bracket" label={s.bracket}>
        <BracketView state={state} label={s.bracketRounds} />
      </Section>}

      {!archived && <ListGroup>
        <ListRow href={`${base}/standings/exceptions`}>
          <RowText title={s.exceptionsRow} detail={s.exceptionsDetail} />
        </ListRow>
      </ListGroup>}
      <SavedToast message={done === "knockout" ? s.knockoutDone : done === "draw" ? s.drawDone : s.saved} showKey={toastKey} aboveTabBar />
    </div>
  );
}
