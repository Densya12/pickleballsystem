"use client";

import { useId, useState, type ReactNode } from "react";
import { Button, Input, ListGroup, RadioGroup, Section, Toggle } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { PRESET, TIEBREAKERS, avoidsSamePool, differentPositions, type AdvancementRules, type StageScoring } from "@/lib/tournament/advancement/rules";
import type { GameRule } from "@/lib/tournament/desk";
import { cleanGameRules, rulesOutside, wholeIn } from "@/lib/tournament/settings";
import { GameRulesList } from "../_desk/GameRulesList";

/** The native select look (Seeds › Enter a draw uses it too). */
export const selectClass = "min-h-11 w-full min-w-0 rounded-control border border-field bg-surface px-3 text-body text-ink focus-visible:outline-3 focus-visible:outline-focus disabled:opacity-60";

export function SelectField({ label, value, onChange, children, disabled = false }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-footnote font-medium text-secondary">{label}</label>
      <select id={id} disabled={disabled} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>
    </div>
  );
}

/** Both the opening draw and a later-round draw label each native picker by match and side. */
export function PairFields({ match, pair, onChange, children }: {
  match: number;
  pair: readonly [string, string];
  onChange: (side: 0 | 1, value: string) => void;
  children: ReactNode;
}) {
  const s = useT().tournamentStandings;
  return (
    <div className="@container">
      <div className="grid min-w-0 grid-cols-1 items-center gap-2 @min-[27em]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        {([0, 1] as const).map((side) => (
          <div key={side} className="contents">
            {side === 1 && <span className="text-center text-footnote text-muted">{s.vs}</span>}
            <select aria-label={s.teamIn(match, side === 0 ? "a" : "b")} className={selectClass} value={pair[side]}
              onChange={(e) => onChange(side, e.target.value)}>
              <option value="">{s.chooseTeam}</option>
              {children}
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The knockout rules (T4): tiebreak order (T8: up to 7, each once), how exceptions count,
 * replacements, pairing, third place and scoring by stage. Behind "Change
 * rules" in step 1; the pairing and third place lock once the bracket exists.
 * T8 (draft D47): a stage's scoring also takes "Game over?" for every game and
 * each game's own rules, and "Copy event scoring" starts from the event's.
 * T8 batch 3 (RD-8 to RD-12): the first round's pairing options and "Later
 * rounds: Fixed bracket / Draw each round", locked with the bracket like the
 * pairing. "Pool winners play runners-up" only shows with 2 per pool.
 */
export function RulesForm({ rules, locked, onChange, event = null, perPool = null }: { rules: AdvancementRules; locked: boolean; onChange: (rules: AdvancementRules) => void; event?: StageScoring | null; perPool?: number | null }) {
  const t = useT();
  const d = t.advancement;
  const g = t.tournamentFlow.gameRules;
  const [stage, setStage] = useState("final");
  const [points, setPoints] = useState("11");
  const [margin, setMargin] = useState("2");
  const [games, setGames] = useState("2");
  const [format, setFormat] = useState<"side_out" | "rally">("side_out");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [perGame, setPerGame] = useState<GameRule[]>([]);
  const [gamesError, setGamesError] = useState<string | undefined>();
  const needed = wholeIn(games, 1, 5) ?? 1;
  const id = useId();

  function copyEvent() {
    if (!event) return;
    setPoints(String(event.points));
    setMargin(String(event.margin));
    setGames(String(event.games));
    setFormat(event.format);
    setConfirmEnd(!!event.confirm_end);
    setPerGame(event.per_game ?? []);
    setGamesError(undefined);
  }

  function addStage() {
    if (rulesOutside(perGame, needed).length) { setGamesError(g.outsideError); return; }
    setGamesError(undefined);
    const own = cleanGameRules(perGame);
    const scoring: StageScoring = { points: Number(points), margin: Number(margin), games: Number(games), format, ...(confirmEnd && { confirm_end: true }), ...(own.length && { per_game: own }) };
    onChange({ ...rules, stages: { ...rules.stages, [stage]: scoring } });
  }

  return (
    <div className="flex min-w-0 flex-col gap-5 [overflow-wrap:anywhere]">
      <Section id={`${id}-ties`} label={d.ties} footer={`${d.subset} ${d.tieHint}`}>
        <ListGroup>
          {/* T8 batch 2: up to 7 slots, one per tiebreaker; a key chosen in another slot isn't offered again. */}
          {TIEBREAKERS.map((_, i) => (
            <li key={i} className="px-4 py-2.5"><SelectField label={`${d.ties} ${i + 1}`} value={rules.tiebreakers[i] ?? ""} onChange={(v) => {
              const next = [...rules.tiebreakers];
              if (v) next[i] = v as (typeof TIEBREAKERS)[number]; else next.splice(i, 1);
              onChange({ ...rules, tiebreakers: next.filter(Boolean) });
            }}>
              <option value="">{d.unused}</option>
              {TIEBREAKERS.filter((k) => k === rules.tiebreakers[i] || !rules.tiebreakers.includes(k)).map((k) => <option key={k} value={k}>{d.criteria[k]}</option>)}
            </SelectField></li>
          ))}
          <li className="px-4 py-2.5"><Button variant="chip" size="md" onClick={() => onChange(structuredClone(PRESET))}>{d.reset}</Button></li>
        </ListGroup>
      </Section>
      <Section id={`${id}-exceptions`} label={d.exceptions}>
        <ListGroup>
          <li className="px-4 py-3"><SelectField label={d.exceptions} value={rules.exceptions} onChange={(v) => onChange({ ...rules, exceptions: v as AdvancementRules["exceptions"] })}>
            {(["exclude_entry", "retain_results"] as const).map((v) => <option key={v} value={v}>{d[v]}</option>)}
          </SelectField></li>
          <li className="px-4 py-3"><SelectField label={d.replacement} value={rules.replacement} onChange={(v) => onChange({ ...rules, replacement: v as AdvancementRules["replacement"] })}>
            {(["next_eligible", "director"] as const).map((v) => <option key={v} value={v}>{d[v]}</option>)}
          </SelectField></li>
        </ListGroup>
      </Section>
      <Section id={`${id}-pairing`} label={d.pairing} footer={`${d.lockedShape} ${d.unequal}`}>
        <ListGroup>
          <li className="px-4 py-3"><SelectField disabled={locked} label={d.pairing} value={rules.pairing} onChange={(v) => onChange({ ...rules, pairing: v as AdvancementRules["pairing"] })}>
            {(["cross_pool", "manual"] as const).map((v) => <option key={v} value={v}>{d[v]}</option>)}
          </SelectField></li>
          <li className="px-4 py-3"><label className="flex min-h-11 items-center gap-3 has-[:disabled]:opacity-60">
            <input type="checkbox" className="size-5 accent-ink" disabled={locked} checked={rules.third_place} onChange={(e) => onChange({ ...rules, third_place: e.target.checked })} />
            {d.third}
          </label></li>
          <li className="px-4 py-3"><Toggle label={d.avoidSamePool} description={d.avoidSamePoolHint} disabled={locked} checked={avoidsSamePool(rules)} onCheckedChange={(on) => onChange({ ...rules, avoid_same_pool: on })} /></li>
          {(perPool === 2 || rules.different_positions) && (
            <li className="px-4 py-3"><Toggle label={d.differentPositions} description={d.differentPositionsHint} disabled={locked} checked={differentPositions(rules)} onCheckedChange={(on) => onChange({ ...rules, different_positions: on })} /></li>
          )}
          <li className="px-4 py-3"><RadioGroup<"fixed" | "each_round">
            legend={d.laterRounds}
            hint={d.laterHint}
            name="knockout-draw"
            look="segmented"
            disabled={locked}
            value={rules.knockout_draw ?? "fixed"}
            onValueChange={(v) => onChange({ ...rules, knockout_draw: v })}
            options={[{ value: "fixed", label: d.fixed }, { value: "each_round", label: d.each_round }]}
          /></li>
        </ListGroup>
      </Section>
      <details className="rounded-group bg-surface px-4 py-2">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold">{d.stages}</summary>
        <div className="flex flex-col gap-3 pt-2">
          <p className="text-footnote text-muted">{d.snapshot}</p>
          {event && <Button variant="outline" size="md" className="self-start" onClick={copyEvent}>{d.copyEvent}</Button>}
          <SelectField label={d.stage} value={stage} onChange={setStage}>{Object.entries(d.labels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</SelectField>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input type="number" inputMode="numeric" min={1} max={99} label={d.points} value={points} onChange={(e) => setPoints(e.target.value)} />
            <Input type="number" inputMode="numeric" min={1} max={10} label={d.margin} value={margin} onChange={(e) => setMargin(e.target.value)} />
            <Input type="number" inputMode="numeric" min={1} max={5} label={d.games} value={games} onChange={(e) => setGames(e.target.value)} />
          </div>
          <SelectField label={d.format} value={format} onChange={(s) => setFormat(s as "rally" | "side_out")}>
            <option value="side_out">{d.side_out}</option>
            <option value="rally">{d.rally}</option>
          </SelectField>
          <Toggle label={g.everyGame} description={g.everyGameHint} checked={confirmEnd} onCheckedChange={setConfirmEnd} />
          <GameRulesList
            id="stage-game-rules"
            base={{ points: wholeIn(points, 1, 99) ?? 11, margin: wholeIn(margin, 1, 10) ?? 2, needed, format, confirm_end: confirmEnd }}
            value={perGame}
            onChange={(next) => { setPerGame(next); setGamesError(undefined); }}
            error={gamesError}
          />
          <Button variant="outline" size="md" className="self-start" onClick={addStage}>{d.addStage}</Button>
          {Object.entries(rules.stages).map(([k, r]) => (
            <div key={k} className="flex flex-wrap items-center justify-between gap-2 text-footnote">
              <span>
                {d.labels[k as keyof typeof d.labels]}: {r.points} · {r.margin} · {r.games} · {d[r.format]}
                {r.confirm_end && <> · {g.askEnd}</>}
                {r.per_game?.filter((x) => x.name).map((x) => <span key={x.game}> · {g.game(x.game)}: {x.name}</span>)}
              </span>
              <Button variant="danger" size="sm" onClick={() => { const next = { ...rules.stages }; delete next[k]; onChange({ ...rules, stages: next }); }}>{d.removeStage}</Button>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
