"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button, ListGroup, ListRow, RowText, SavedToast, SegmentedTabs } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { ChevronDownUpIcon } from "@/components/ui/icons";
import { knockoutClear, needsDecision, poolMatchesLeft } from "@/lib/tournament/advancement/decisions";
import { roundDraw } from "@/lib/tournament/advancement/knockout-draw";
import { poolsOnlyResult, type AdvancementState } from "@/lib/tournament/advancement/types";
import { poolLabel } from "@/lib/tournament/draw";
import { tournamentStage } from "@/lib/tournament/stage";
import { DeskFrame } from "../_desk/DeskFrame";
import { useDesk } from "../_desk/DeskContext";
import { DecisionList } from "./DecisionList";
import { BracketView, namesOf, PoolTable } from "./parts";
import { useAdvancement } from "./useAdvancement";

const subscribeHash = (change: () => void) => {
  window.addEventListener("hashchange", change);
  return () => window.removeEventListener("hashchange", change);
};
const noSubscribe = () => () => {};

export function StandingsScreen({ initial, done, poolsOnly, perPool }: { initial: AdvancementState; done?: string; poolsOnly?: boolean; perPool?: number }) {
  const t = useT();
  const s = t.tournamentStandings;
  const f = t.tournamentFlow;
  const { state } = useAdvancement(initial);
  const { state: desk, archived } = useDesk();
  const [pool, setPool] = useState(initial.pools[0]?.number);
  const [view, setView] = useState<"pools" | "knockout">();
  // The native picker can change before React can retain its selection.
  const pickerReady = useSyncExternalStore(noSubscribe, () => true, () => false);
  const hasBracketAnchor = useSyncExternalStore(subscribeHash, () => window.location.hash === "#bracket", () => false);
  const selected = poolsOnly ? "pools" : view ?? (hasBracketAnchor || done === "knockout" || done === "draw" ? "knockout" : "pools");
  useEffect(() => {
    if (hasBracketAnchor && selected === "knockout") document.getElementById("bracket")?.scrollIntoView();
  }, [hasBracketAnchor, selected]);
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
  // T1 (TUX-05): what needs the director across every pool; the matches left join it near the end of pool play.
  const left = poolMatchesLeft(state);
  const all = archived ? [] : needsDecision(state, { left: left > 0 && left <= 3 });
  // Confirm knockout only when nothing needs a decision (the server would refuse it in step 2). The
  // knockout rules alone don't count: Confirm knockout starts with them, so they aren't listed twice.
  const clear = knockoutClear(all);
  const decisions = next.kind === "confirm_knockout" && clear ? [] : all;
  const text = (() => {
    if (draw?.mode === "ready") return s.stage.drawReady(plural(draw.previous), plural(draw.stage));
    switch (next.kind) {
      case "set_rules": return s.stage.rules;
      case "pool_play": return s.stage.pool(next.done, next.total);
      case "confirm_knockout": return clear ? s.stage.poolDone : s.decideFirst;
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
      : next.kind === "confirm_knockout" && clear ? { href: `${base}/standings/knockout?step=1`, label: s.confirmKnockout }
        : next.kind === "review" ? { href: `${base}/standings/exceptions#review-matches`, label: s.reviewChanges }
          : draw?.mode === "redraw" ? { href: `${base}/standings/draw`, label: s.redrawRound(plural(draw.stage)) }
            : null;
  const shown = state.pools.find((p) => p.number === pool) ?? state.pools[0];
  const matches = state.matches.filter((match) => shown && match.pool_id === shown.id);
  const stageLabel = stage.step === "knockout" && !state.bracket_confirmed ? f.chip.pool : f.chip[stage.step];
  const subtitle = `${stageLabel} · ${s.poolCount(state.pools.length)}`;
  const status = stage.step === "results" ? "finished" : next.kind === "set_rules" ? "ready" : "live";

  return (
    <DeskFrame tab="standings" subtitle={subtitle} standingsStatus={status}>
      <div className="flex min-w-0 flex-col gap-5">
        {!poolsOnly && (
          <SegmentedTabs label={f.tabs.standings} value={selected} onValueChange={setView} className="w-full sm:w-fit"
            options={[{ value: "pools", label: s.pools }, { value: "knockout", label: f.steps.knockout }]} />
        )}

        {!archived && text && (action || stage.step === "results") && (
          <section className="flex min-w-0 flex-col gap-3 rounded-hero bg-hero p-5 text-on-hero [overflow-wrap:anywhere]"
            data-stage={draw?.mode === "ready" ? "draw_round" : next.kind}>
            {stage.step === "results" && <p className="text-footnote font-semibold text-on-dark-muted">{f.chip.results}</p>}
            <h2 className="text-title2">{text}</h2>
            {action && <Button href={action.href} variant="lime" size="lg" fullWidth className="sm:w-auto sm:self-start">{action.label}</Button>}
          </section>
        )}
        {!archived && text && !action && stage.step !== "results" && (
          <p className="text-subhead text-secondary [overflow-wrap:anywhere]" data-stage={next.kind}>{text}</p>
        )}

        <DecisionList items={decisions} base={base} />

        {selected === "pools" && shown && (
          <section aria-label={s.pools} className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
              <label className="relative inline-flex max-w-full items-center">
                <select aria-label={s.poolPicker} disabled={!pickerReady} value={shown.number} onChange={(e) => setPool(Number(e.target.value))}
                  className="min-h-11 max-w-full appearance-none rounded-control bg-transparent pr-7 text-title3 text-ink focus-visible:outline-3 focus-visible:outline-focus">
                  {state.pools.map((p) => <option key={p.id} value={p.number}>{t.tournament.pool(poolLabel(p.number - 1))}</option>)}
                </select>
                <ChevronDownUpIcon className="pointer-events-none absolute right-1 size-4 text-tint" />
              </label>
              <p className="text-subhead text-muted">{s.playedOf(matches.filter((match) => match.status === "finished").length, matches.length)}</p>
            </div>
            <PoolTable key={shown.id} pool={shown} state={state} perPool={perPool} showTitle={false} />
          </section>
        )}

        {selected === "knockout" && (
          <section id="bracket" aria-label={s.bracket} className="min-w-0 scroll-mt-20">
            <BracketView state={state} label={s.bracketRounds} />
          </section>
        )}

        {!archived && <ListGroup>
          <ListRow href={`${base}/standings/exceptions`}>
            <RowText title={s.exceptionsRow} detail={s.exceptionsDetail} />
          </ListRow>
        </ListGroup>}
        <SavedToast message={done === "knockout" ? s.knockoutDone : done === "draw" ? s.drawDone : s.saved} showKey={toastKey} aboveTabBar />
      </div>
    </DeskFrame>
  );
}
