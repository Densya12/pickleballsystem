"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Button, Notice, RadioGroup, SavedToast } from "@/components/ui";
import { CheckIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { bracketSize, differences, suggestSlots, validSlots, type AdvancementRules } from "@/lib/tournament/advancement/rules";
import { randomFirstRound, slotConflicts, type PairConflict } from "@/lib/tournament/advancement/knockout-draw";
import type { AdvancementState } from "@/lib/tournament/advancement/types";
import { poolLabel } from "@/lib/tournament/draw";
import { ReviewBlock } from "./parts";
import { useOptionalDesk } from "../_desk/DeskContext";
import { RulesForm, selectClass } from "./RulesForm";
import { useAdvancement } from "./useAdvancement";
import { useReview } from "./useReview";

export type KnockoutStep = 1 | 2 | 3;
const STEPS = ["rules", "seeds", "review"] as const;

/** The slots survive a reload of step 3 (this tab only); stale ones give way to a fresh suggestion. */
const storageKey = (id: string) => `t7-knockout-slots:${id}`;
const noSubscribe = () => () => {};
function readStored(id: string): string | null {
  try {
    return sessionStorage.getItem(storageKey(id));
  } catch {
    return null; // No storage (private mode): use the suggestion.
  }
}
function parseSlots(raw: string | null, state: AdvancementState): (string | null)[] | null {
  try {
    const slots = JSON.parse(raw ?? "null") as (string | null)[] | null;
    return slots && validSlots(slots, state.qualifiers) ? slots : null;
  } catch {
    return null;
  }
}

/**
 * T7 step 12 (D46, PD-11): confirming the knockout in three short steps,
 * Rules → Seeds → Review, each with its reason, what changes and Confirm
 * together at the bottom. The T4 preview, acknowledgment, stale check and
 * required reason are unchanged (useReview).
 * T8 batch 3 (RD-8 to RD-12): new rules start with "never two teams from the
 * same pool" on; Seeds can be filled from a bowl draw ("Enter a draw": Match N,
 * Team vs Team) or by "Draw for me" (random on this device, shown before
 * Review); conflicts show in words under each match, in both modes.
 */
export function KnockoutFlow({ initial, step, perPool = null }: { initial: AdvancementState; step: KnockoutStep; perPool?: number | null }) {
  const t = useT();
  const s = t.tournamentStandings;
  const d = t.advancement;
  const router = useRouter();
  const { state, setState } = useAdvancement(initial);
  const base = `/admin/tournaments/${state.id}`;
  // A new event's rules start with the same-pool check on (an existing event keeps its saved keys, or their absence).
  const [rules, setRules] = useState<AdvancementRules>(() => (!initial.rules_confirmed && initial.rules.avoid_same_pool === undefined ? { ...initial.rules, avoid_same_pool: true } : initial.rules));
  const [editing, setEditing] = useState(false);
  const [edited, setEdited] = useState(false);
  const stored = useSyncExternalStore(noSubscribe, () => readStored(initial.id), () => null);
  const [chosen, setChosen] = useState<(string | null)[] | null>(null);
  const slots = chosen ?? parseSlots(stored, state) ?? (state.qualification_issue ? [] : suggestSlots(state.qualifiers));
  function setSlots(next: (string | null)[]) {
    setChosen(next);
    try { sessionStorage.setItem(storageKey(state.id), JSON.stringify(next)); } catch { /* ignore */ }
  }
  const [picked, setPicked] = useState<number | null>(null);
  const [mode, setMode] = useState<"seeds" | "draw">("seeds");
  /** "Enter a draw": a team ID, "bye" or "" (not chosen yet) for each place, two per match. */
  const [rows, setRows] = useState<string[]>([]);
  const [appDrew, setAppDrew] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [toast, setToast] = useState<number | null>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const go = (next: KnockoutStep) => router.push(`${base}/standings/knockout?step=${next}`);
  // T8: "Copy event scoring" in the stage form; the per-game rules come from the desk's state.
  const desk = useOptionalDesk()?.state;
  const ev = state.event_scoring;
  const eventScoring = ev && ev.points !== null && ev.margin !== null && ev.games !== null
    ? { points: ev.points, margin: ev.margin, games: ev.games, format: ev.format === "rally" ? ("rally" as const) : ("side_out" as const), confirm_end: !!desk?.confirm_end, per_game: desk?.per_game ?? [] }
    : null;

  const review = useReview(state.id, (after, kind) => {
    setState(after);
    if (kind === "rules") { setRules(after.rules); setEdited(false); setEditing(false); setToast(Date.now()); go(2); }
    if (kind === "bracket") { try { sessionStorage.removeItem(storageKey(state.id)); } catch { /* ignore */ } router.push(`${base}/standings?done=knockout`); }
  });

  // Moving between steps starts the next one fresh (no preview carried over).
  const [seenStep, setSeenStep] = useState(step);
  if (seenStep !== step) {
    setSeenStep(step);
    review.reset();
  }

  const names = new Map(state.qualifiers.map((q) => [q.team, q]));
  const label = (team: string | null) => {
    const q = team ? names.get(team) : null;
    return q ? `${q.name} · ${t.tournament.pool(poolLabel(q.pool - 1))} #${q.position}` : d.bye;
  };
  const message = (raw: string) => Object.entries(d.errors).find(([key]) => raw.includes(key))?.[1] ?? d.error;
  const saved = state.rules;
  const conflictText = (c: PairConflict) => (c.kind === "same_pool" ? s.conflict.same_pool(poolLabel(c.pool - 1)) : s.conflict.same_position(c.position));
  const size = bracketSize(state.qualifiers.length);
  const rowsAsSlots = (r: string[]) => r.map((x) => (x === "bye" ? null : x));
  /** The problems of each first-round match, in words. */
  function problems(r: (string | null)[], entered: boolean): string[][] {
    const conflicts = slotConflicts(r, state.qualifiers, saved);
    return conflicts.map((list, i) => {
      const [a, b] = [r[2 * i], r[2 * i + 1]];
      const out = list.map(conflictText);
      if (entered) {
        for (const x of [a, b]) if (x && x !== "bye" && r.filter((y) => y === x).length > 1) out.push(s.conflict.twice(names.get(x)?.name ?? x));
        if (a === "bye" && b === "bye") out.push(s.conflict.twoByes);
      }
      return [...new Set(out)];
    });
  }
  const shownProblems = mode === "draw" ? problems(rows, true) : problems(slots, false);
  /** The slots to review, or what stops them, in words. */
  function checked(): { slots: (string | null)[] } | { error: string } {
    if (mode === "draw" && rows.some((x) => x === "")) return { error: s.incomplete };
    const next = mode === "draw" ? rowsAsSlots(rows) : slots;
    if (!validSlots(next, state.qualifiers)) return { error: s.invalidSlots };
    if (slotConflicts(next, state.qualifiers, saved).some((c) => c.length)) return { error: s.hasConflicts };
    return { slots: next };
  }
  function drawForMe() {
    setSlotError(null);
    const drawn = randomFirstRound(state.qualifiers, saved);
    if (!drawn) { setSlotError(s.noValidDraw); return; }
    setRows(drawn.map((x) => x ?? "bye"));
    setAppDrew(true);
  }

  if (state.bracket_confirmed) {
    return (
      <div className="flex flex-col gap-4">
        <Notice kind="success">{s.alreadyConfirmed}</Notice>
        <Button href={`${base}/standings`} size="lg" fullWidth>{s.seeBracket}</Button>
      </div>
    );
  }

  function tap(i: number) {
    setSlotError(null);
    if (picked === null) { setPicked(i); return; }
    if (picked !== i) {
      const next = [...slots];
      [next[picked], next[i]] = [next[i], next[picked]];
      setSlots(next);
    }
    setPicked(null);
  }

  const changes = differences(rules);
  return (
    <div className="flex flex-col gap-5 [overflow-wrap:anywhere]">
      <div className="flex flex-col gap-2">
        <p className="text-footnote font-medium text-secondary">{s.stepOf(step)}</p>
        <ol aria-label={s.stepsLabel} className="flex gap-2">
          {STEPS.map((key, i) => {
            const n = (i + 1) as KnockoutStep;
            return (
              <li key={key} aria-current={n === step ? "step" : undefined} className={cn("flex flex-1 items-center gap-1.5 rounded-full px-3 py-1.5 text-footnote font-medium", n === step ? "bg-primary text-on-primary" : n < step ? "bg-accent-soft text-on-accent-soft" : "bg-chip text-secondary")}>
                {n < step && <CheckIcon className="size-3.5" />}
                {s.steps[key]}
              </li>
            );
          })}
        </ol>
      </div>

      {step === 1 && <>
        <div className="flex flex-col gap-1 rounded-group bg-surface p-4">
          <p className="font-semibold">{s.presetLine(rules.preset)}</p>
          <p className="text-footnote text-muted">{d.version}: {rules.version}</p>
          <p className="text-footnote">{changes.length ? s.changed(changes.map((k) => ({ tiebreakers: d.ties, exceptions: d.exceptions, replacement: d.replacement, pairing: d.pairing, unequal: d.unequal, third_place: d.third, stages: d.stages, avoid_same_pool: d.avoidSamePool, different_positions: d.differentPositions, knockout_draw: d.laterRounds })[k as "stages"]).join(" · ")) : s.noChanges}</p>
          <a className="text-footnote underline underline-offset-2" href={rules.source} target="_blank" rel="noreferrer">{d.source}</a>
        </div>
        <Button variant="outline" size="md" className="self-start" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? s.hideRules : s.changeRules}</Button>
        {editing && <RulesForm rules={rules} locked={state.bracket_confirmed} event={eventScoring} perPool={perPool} onChange={(next) => { setRules(next); setEdited(true); review.reset(); }} />}
        {state.rules_confirmed && !edited ? <>
          <Notice kind="success">{s.rulesConfirmed}</Notice>
          <Button size="lg" fullWidth onClick={() => go(2)}>{s.continueSeeds}</Button>
        </> : (
          <ReviewBlock review={review} kind="rules" args={{ rules }} previewLabel={s.previewRules} confirmLabel={s.confirmRules} currentToken={state.token} sticky />
        )}
      </>}

      {step === 2 && <>
        {state.qualification_issue ? (
          <Notice kind="info">{message(state.qualification_issue)} {s.notReady}</Notice>
        ) : <>
          <RadioGroup<"seeds" | "draw">
            legend={s.seedMode}
            name="first-round-mode"
            look="segmented"
            value={mode}
            onValueChange={(v) => { setMode(v); setSlotError(null); setPicked(null); if (v === "draw" && rows.length !== size) setRows(Array<string>(size).fill("")); }}
            options={[{ value: "seeds", label: s.modes.seeds }, { value: "draw", label: s.modes.draw }]}
          />
          {mode === "seeds" ? <>
          <p className="text-footnote text-muted">{s.seedsHint}</p>
          <ol className="flex flex-col divide-y divide-hairline overflow-hidden rounded-group bg-surface">
            {state.qualifiers.map((q) => <li key={q.seed} className="px-4 py-2.5 text-footnote">{d.seed} {q.seed}: <span className="font-medium">{q.name}</span> · {t.tournament.pool(poolLabel(q.pool - 1))} #{q.position}</li>)}
          </ol>
          <section aria-label={s.firstRound} className="flex flex-col gap-3">
            <h2 className="text-title3">{s.firstRound}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {Array.from({ length: slots.length / 2 }, (_, pair) => (
                <div key={pair} className="flex flex-col gap-2 rounded-group bg-surface p-3">
                  {[pair * 2, pair * 2 + 1].map((i) => (
                    <button
                      key={i}
                      type="button"
                      aria-pressed={picked === i}
                      aria-label={s.slotWith(i + 1, label(slots[i]))}
                      onClick={() => tap(i)}
                      className={cn("touch-target flex min-h-11 flex-col items-start rounded-control border px-3 py-2 text-left focus-visible:outline-3 focus-visible:outline-focus", picked === i ? "border-2 border-ink bg-subtle" : "border-quiet")}
                    >
                      <span className="text-footnote text-muted">{s.slot(i + 1)}{picked === i ? ` · ${s.selected}` : ""}</span>
                      <span className="font-medium">{label(slots[i])}</span>
                    </button>
                  ))}
                  {shownProblems[pair]?.length > 0 && <p className="text-footnote font-medium text-danger">{shownProblems[pair].join(" · ")}</p>}
                </div>
              ))}
            </div>
          </section>

          </> : (
            <section aria-label={s.modes.draw} className="flex flex-col gap-3">
              <p className="text-footnote text-muted">{s.drawHint}</p>
              <ol className="flex flex-col gap-3">
                {Array.from({ length: rows.length / 2 }, (_, m) => (
                  <li key={m} className="flex flex-col gap-2 rounded-group bg-surface p-3" data-draw-match={m + 1}>
                    <p className="font-semibold">{s.matchN(m + 1)}</p>
                    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                      {(["a", "b"] as const).map((side, k) => {
                        const i = 2 * m + k;
                        const select = (
                          <select
                            key={side}
                            aria-label={s.teamIn(m + 1, side)}
                            className={selectClass}
                            value={rows[i]}
                            onChange={(e) => { const next = [...rows]; next[i] = e.target.value; setRows(next); setAppDrew(false); setSlotError(null); }}
                          >
                            <option value="">{s.chooseTeam}</option>
                            {state.qualifiers.map((q) => <option key={q.team} value={q.team}>{label(q.team)}</option>)}
                            {size > state.qualifiers.length && <option value="bye">{s.byeOption}</option>}
                          </select>
                        );
                        return k === 0 ? select : [<span key="vs" className="text-footnote text-muted">{s.vs}</span>, select];
                      })}
                    </div>
                    {shownProblems[m]?.length > 0 && <p className="text-footnote font-medium text-danger">{shownProblems[m].join(" · ")}</p>}
                  </li>
                ))}
              </ol>
              <Button variant="outline" size="md" className="self-start" onClick={drawForMe}>{s.drawForMe}</Button>
              {appDrew && <Notice kind="info">{s.appDrew}</Notice>}
            </section>
          )}
          {slotError && <Notice kind="error">{slotError}</Notice>}
          <Button size="lg" fullWidth onClick={() => { const c = checked(); if ("error" in c) { setSlotError(c.error); return; } if (mode === "draw") setSlots(c.slots); go(3); }}>{s.reviewBracket}</Button>
        </>}
        <Button variant="ghost" size="md" className="self-start" onClick={() => go(1)}>{s.backToRules}</Button>
      </>}

      {step === 3 && <>
        <section aria-label={s.firstRound} className="flex flex-col gap-2">
          <h2 className="text-title3">{s.firstRound}</h2>
          <ol className="flex flex-col divide-y divide-hairline overflow-hidden rounded-group bg-surface">
            {Array.from({ length: slots.length / 2 }, (_, pair) => <li key={pair} className="px-4 py-2.5 text-footnote">{label(slots[pair * 2])} vs {label(slots[pair * 2 + 1])}</li>)}
          </ol>
        </section>
        <div ref={reviewRef}>
          <ReviewBlock
            review={review}
            kind="bracket"
            args={{ slots }}
            previewLabel={s.previewBracket}
            confirmLabel={s.confirmKnockout}
            currentToken={state.token}
            sticky
            before={() => (!validSlots(slots, state.qualifiers) ? s.invalidSlots : slotConflicts(slots, state.qualifiers, state.rules).some((c) => c.length) ? s.hasConflicts : null)}
          />
        </div>
        <Button variant="ghost" size="md" className="self-start" onClick={() => go(2)}>{s.backToSeeds}</Button>
      </>}
      <SavedToast message={s.rulesDone} showKey={toast} aboveFooter />
    </div>
  );
}
