"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Notice } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { randomPairs, roundDraw } from "@/lib/tournament/advancement/knockout-draw";
import type { AdvancementState } from "@/lib/tournament/advancement/types";
import { namesOf, ReviewBlock } from "./parts";
import { selectClass } from "./RulesForm";
import { useAdvancement } from "./useAdvancement";
import { useReview } from "./useReview";

/**
 * T8 batch 3 (draft D47, RD-10 to RD-12): drawing a later round of a "Draw
 * each round" knockout. The winners of the round before, then the draw: the
 * pairs as they come out of the bowl (physical), or "Draw for me" (random on
 * this device with crypto.getRandomValues, shown here before Review). Review
 * (reason, Preview, Confirm) saves the pairs and the method (`round_draw`);
 * a redraw is possible until a match of the round is called.
 */
export function RoundDrawFlow({ initial }: { initial: AdvancementState }) {
  const t = useT();
  const s = t.tournamentStandings;
  const d = t.advancement;
  const router = useRouter();
  const { state, setState } = useAdvancement(initial);
  const base = `/admin/tournaments/${state.id}`;
  const draw = roundDraw(state);
  const [rows, setRows] = useState<string[]>(() => draw?.current?.flat() ?? Array<string>(draw?.entries.length ?? 0).fill(""));
  const [appDrew, setAppDrew] = useState<string[] | null>(null);
  const review = useReview(state.id, (after) => { setState(after); router.push(`${base}/standings?done=draw`); });

  if (!draw || draw.mode === "waiting") {
    return (
      <div className="flex flex-col gap-4">
        <Notice kind="info">{draw ? s.drawWaiting(d.roundsPlural[draw.previous] ?? "") : s.nothingToDraw}</Notice>
        <Button href={`${base}/standings`} size="lg" fullWidth>{t.tournamentFlow.tabs.standings}</Button>
      </div>
    );
  }

  const names = namesOf(state);
  const round = d.roundsPlural[draw.stage] ?? draw.stage;
  const previous = d.roundsPlural[draw.previous] ?? draw.previous;
  const teamOf = (node: string) => { const e = draw.entries.find((x) => x.node === node); return (e?.team && names.get(e.team)) || "—"; };
  const label = (node: string) => `${teamOf(node)} · ${d.winnerOf} ${d.labels[draw.previous as keyof typeof d.labels]} ${draw.entries.findIndex((e) => e.node === node) + 1}`;
  const pairs: [string, string][] = Array.from({ length: rows.length / 2 }, (_, m) => [rows[2 * m], rows[2 * m + 1]]);
  const method = appDrew && appDrew.join() === rows.join() ? "app" : "physical";
  const problem = (m: number) => pairs[m].filter((x) => x && rows.filter((y) => y === x).length > 1).map((x) => s.conflict.twice(teamOf(x)));

  return (
    <div className="flex flex-col gap-5 [overflow-wrap:anywhere]">
      <h2 className="text-title1">{draw.mode === "redraw" ? s.redrawRound(round) : s.drawRound(round)}</h2>
      {draw.mode === "redraw" && <p className="text-footnote text-muted">{s.redrawHint}</p>}
      <section aria-label={s.winnersOf(previous)} className="flex flex-col gap-2">
        <h3 className="font-semibold">{s.winnersOf(previous)}</h3>
        <ol className="flex flex-col divide-y divide-hairline overflow-hidden rounded-group bg-surface">
          {draw.entries.map((e) => <li key={e.node} className="px-4 py-2.5 text-footnote">{label(e.node)}</li>)}
        </ol>
      </section>
      <section aria-label={s.enterDraw} className="flex flex-col gap-3">
        <h3 className="font-semibold">{s.enterDraw}</h3>
        <p className="text-footnote text-muted">{s.enterDrawHint}</p>
        <ol className="flex flex-col gap-3">
          {pairs.map((_, m) => (
            <li key={m} className="flex flex-col gap-2 rounded-group bg-surface p-3" data-draw-match={m + 1}>
              <p className="font-semibold">{s.matchN(m + 1)} · {d.labels[draw.stage as keyof typeof d.labels]} {m + 1}</p>
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                {(["a", "b"] as const).map((side, k) => {
                  const i = 2 * m + k;
                  const select = (
                    <select
                      key={side}
                      aria-label={s.teamIn(m + 1, side)}
                      className={selectClass}
                      value={rows[i]}
                      onChange={(e) => { const next = [...rows]; next[i] = e.target.value; setRows(next); review.reset(); }}
                    >
                      <option value="">{s.chooseTeam}</option>
                      {draw.entries.map((e) => <option key={e.node} value={e.node}>{label(e.node)}</option>)}
                    </select>
                  );
                  return k === 0 ? select : [<span key="vs" className="text-footnote text-muted">{s.vs}</span>, select];
                })}
              </div>
              {problem(m).length > 0 && <p className="text-footnote font-medium text-danger">{[...new Set(problem(m))].join(" · ")}</p>}
            </li>
          ))}
        </ol>
        <Button variant="outline" size="md" className="self-start" onClick={() => { const next = randomPairs(draw.entries.map((e) => e.node)).flat(); setRows(next); setAppDrew(next); review.reset(); }}>{s.drawForMe}</Button>
        {method === "app" && <Notice kind="info">{s.appDrew}</Notice>}
      </section>
      <ReviewBlock
        review={review}
        kind="round_draw"
        args={{ round: draw.round, pairs, method }}
        previewLabel={s.previewDraw}
        confirmLabel={s.confirmDraw}
        currentToken={state.token}
        sticky
        before={() => (rows.some((x) => !x) ? s.incompleteRound : new Set(rows).size !== rows.length ? s.hasConflicts : null)}
      />
    </div>
  );
}
