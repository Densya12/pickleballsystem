"use client";

import { useState } from "react";
import { BottomSheet, Button, Input, ListGroup, ListRow, RadioGroup, RowText, SectionLabel, Toggle } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { GameRule } from "@/lib/tournament/desk";
import type { LineupKind, LineupRule } from "@/lib/tournament/lineups";
import { DREAMBREAKER_LINEUP, DREAMBREAKER_RULE, GAME_NAME_MAX, gameCount, rulesOutside, wholeIn, withGameRule, type ScoringFormat } from "@/lib/tournament/settings";

/** The match-wide rules a game follows unless it has its own. */
export type GameRulesBase = { points: number; margin: number; needed: number; format: ScoringFormat; confirm_end: boolean };

/**
 * T8 (draft D47) "Games": one row per game the match can take, each with an
 * optional name, its own scoring, and "Game over?" (the scorer confirms the
 * end). Used by Setup › Scoring and the knockout stage override form. The rows
 * follow "games needed"; rules for games past the end stay listed with Remove
 * and block Save (the caller shows `error`).
 * Line-ups (Setup › Scoring only, `lineups`): who plays each game, and for a pair an advisory category
 * rule from the event's player categories. Off ("None") unless set.
 */
export function GameRulesList({ id, base, value, onChange, error, dreamBreaker = false, lineups }: { id: string; base: GameRulesBase; value: GameRule[]; onChange: (next: GameRule[]) => void; error?: string; dreamBreaker?: boolean; lineups?: { labels: string[] } }) {
  const t = useT();
  const g = t.tournamentFlow.gameRules;
  const l = t.lineups;
  const d = t.tournamentDesk;
  const [editing, setEditing] = useState<number | null>(null);
  const count = gameCount(base.needed);
  const games = Array.from({ length: count }, (_, i) => i + 1);
  const outside = rulesOutside(value, base.needed);
  const last = value.find((r) => r.game === count);

  function summary(rule: GameRule | undefined) {
    if (!rule) return g.sameAsOthers;
    const parts: string[] = [];
    if (rule.points !== undefined || rule.margin !== undefined || rule.format !== undefined) {
      parts.push(g.to(rule.points ?? base.points), t.tournamentFlow.winBy(rule.margin ?? base.margin), (rule.format ?? base.format) === "rally" ? d.rally : d.side_out);
    }
    if (rule.confirm_end === true) parts.push(g.askEnd);
    if (rule.confirm_end === false) parts.push(g.autoEnd);
    if (lineups && rule.lineup) parts.push(l.kindShort[rule.lineup] + (rule.rule ? ` · ${ruleText(rule.rule, l)}` : ""));
    return parts.length ? parts.join(" · ") : g.sameAsOthers;
  }
  const title = (n: number, rule?: GameRule) => (rule?.name ? `${g.game(n)} · ${rule.name}` : g.game(n));

  return (
    <section aria-labelledby={`${id}-label`} className="flex flex-col">
      <SectionLabel id={`${id}-label`}>{g.title}</SectionLabel>
      <p className="mx-1 mb-2 text-footnote text-muted">{g.hint}</p>
      <ListGroup>
        {games.map((n) => {
          const rule = value.find((r) => r.game === n);
          return (
            <ListRow key={n} onClick={() => setEditing(n)} chevron>
              <RowText title={title(n, rule)} detail={summary(rule)} />
            </ListRow>
          );
        })}
        {outside.map((rule) => (
          <ListRow key={`x${rule.game}`} trailing={<Button variant="danger" size="sm" onClick={() => onChange(value.filter((r) => r.game !== rule.game))}>{g.remove(rule.game)}</Button>}>
            <RowText title={title(rule.game, rule)} detail={g.outside} detailTone="warn" />
          </ListRow>
        ))}
      </ListGroup>
      {error && <p data-form-error tabIndex={-1} role="alert" className="mx-1 mt-2 text-footnote text-danger">{error}</p>}
      {count > 1 && !last?.name && (
        <Button variant="outline" size="sm" className="mt-3 self-start whitespace-normal" onClick={() => onChange(withGameRule(value, { ...last, game: count, name: g.decidingName }))}>
          {g.decidingShortcut(count)}
        </Button>
      )}
      {editing !== null && (
        <GameSheet
          key={editing}
          game={editing}
          dreamBreaker={dreamBreaker && editing === DREAMBREAKER_RULE.game}
          lineups={lineups}
          base={base}
          rule={value.find((r) => r.game === editing)}
          onClose={() => setEditing(null)}
          onDone={(rule) => { onChange(withGameRule(value, rule)); setEditing(null); }}
        />
      )}
    </section>
  );
}

/** "Both Intermediate", "1 Intermediate + 1 Beginner". */
export function ruleText(rule: LineupRule, l: { ruleBoth: (c: string) => string; ruleMixed: (a: string, b: string) => string }) {
  return rule.kind === "both" ? l.ruleBoth(rule.category) : l.ruleMixed(rule.categories[0], rule.categories[1]);
}

type RuleChoice = "any" | "both" | "mixed";

function GameSheet({ game, base, rule, onClose, onDone, dreamBreaker, lineups }: { game: number; dreamBreaker: boolean; base: GameRulesBase; rule?: GameRule; onClose: () => void; onDone: (rule: GameRule) => void; lineups?: { labels: string[] } }) {
  const t = useT();
  const l = t.lineups;
  const g = t.tournamentFlow.gameRules;
  const f = t.tournamentFlow;
  const d = t.tournamentDesk;
  const [name, setName] = useState(rule?.name ?? "");
  const [own, setOwn] = useState(rule?.points !== undefined || rule?.margin !== undefined || rule?.format !== undefined);
  const [points, setPoints] = useState(String(rule?.points ?? base.points));
  const [margin, setMargin] = useState(String(rule?.margin ?? base.margin));
  const [format, setFormat] = useState<ScoringFormat>(rule?.format === "rally" || (rule?.format === undefined && base.format === "rally") ? "rally" : "side_out");
  const [confirm, setConfirm] = useState(rule?.confirm_end ?? base.confirm_end);
  const [presetApplied, setPresetApplied] = useState(false);
  const [who, setWho] = useState<LineupKind | "none">(rule?.lineup ?? "none");
  const labels = lineups?.labels ?? [];
  const [ruleKind, setRuleKind] = useState<RuleChoice>(rule?.rule?.kind ?? "any");
  const [ruleA, setRuleA] = useState(rule?.rule ? (rule.rule.kind === "both" ? rule.rule.category : rule.rule.categories[0]) : "");
  const [ruleB, setRuleB] = useState(rule?.rule?.kind === "mixed" ? rule.rule.categories[1] : "");
  const [errors, setErrors] = useState<{ name?: string; points?: string; margin?: string; rule?: string }>({});

  function done() {
    const trimmed = name.trim();
    const p = own ? wholeIn(points, 1, 99) : null;
    const m = own ? wholeIn(margin, 1, 10) : null;
    const next = {
      ...(trimmed.length > GAME_NAME_MAX && { name: g.nameInvalid }),
      ...(own && p === null && { points: f.pointsInvalid }),
      ...(own && m === null && { margin: f.marginInvalid }),
      ...(lineups && who === "pair" && ruleKind !== "any" && (!labels.includes(ruleA) || (ruleKind === "mixed" && !labels.includes(ruleB))) && { rule: l.ruleChoose }),
      ...(lineups && who === "pair" && ruleKind === "mixed" && ruleA && ruleA === ruleB && { rule: l.ruleSame }),
    };
    setErrors(next);
    if (Object.keys(next).length) return;
    // Without the line-up controls (the knockout stage override), a game keeps what it had.
    const lineup: Pick<GameRule, "lineup" | "rule"> = !lineups
      ? { ...(rule?.lineup && { lineup: rule.lineup }), ...(rule?.rule && { rule: rule.rule }) }
      : who === "none" ? {}
        : { lineup: who, ...(who === "pair" && ruleKind === "both" && { rule: { kind: "both" as const, category: ruleA } }), ...(who === "pair" && ruleKind === "mixed" && { rule: { kind: "mixed" as const, categories: [ruleA, ruleB] as [string, string] } }) };
    onDone({
      game,
      ...(trimmed && { name: trimmed }),
      ...(own && { points: p!, margin: m!, format }),
      ...((confirm !== base.confirm_end || rule?.confirm_end !== undefined || presetApplied) && { confirm_end: confirm }),
      ...lineup,
    });
  }

  return (
    <BottomSheet open onClose={onClose} title={g.game(game)} subtitle={g.sheetNote}>
      <div className="flex flex-col gap-4 px-1">
        {dreamBreaker && <div className="flex flex-col items-start gap-1">
          <Button variant="outline" size="md" onClick={() => {
            const preset = DREAMBREAKER_RULE;
            setName(preset.name);
            setOwn(true);
            setPoints(String(preset.points));
            setMargin(String(preset.margin));
            setFormat(preset.format);
            setConfirm(preset.confirm_end);
            if (lineups) setWho(DREAMBREAKER_LINEUP);
            setPresetApplied(true);
            setErrors({});
          }}>{g.dreamBreaker}</Button>
          <p className="text-footnote text-secondary">{g.dreamBreakerHint}</p>
        </div>}
        <Input label={g.name} hint={g.nameHint} name={`game-${game}-name`} value={name} maxLength={GAME_NAME_MAX + 10} onChange={(e) => { setName(e.target.value); setErrors((x) => ({ ...x, name: undefined })); }} error={errors.name} />
        <Toggle label={g.ownScoring} description={g.ownScoringHint} checked={own} onCheckedChange={setOwn} />
        {own && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4">
              <Input label={f.points} name={`game-${game}-points`} inputMode="numeric" value={points} onChange={(e) => { setPoints(e.target.value); setErrors((x) => ({ ...x, points: undefined })); }} error={errors.points} />
              <Input label={f.margin} name={`game-${game}-margin`} inputMode="numeric" value={margin} onChange={(e) => { setMargin(e.target.value); setErrors((x) => ({ ...x, margin: undefined })); }} error={errors.margin} />
            </div>
            <RadioGroup<ScoringFormat>
              legend={d.format}
              name={`game-${game}-format`}
              look="segmented"
              value={format}
              onValueChange={setFormat}
              options={[{ value: "side_out", label: d.side_out }, { value: "rally", label: d.rally }]}
            />
          </div>
        )}
        <Toggle label={g.confirmEnd} description={g.confirmEndHint} checked={confirm} onCheckedChange={setConfirm} />
        {lineups && (
          <div className="flex flex-col gap-4">
            <RadioGroup<LineupKind | "none">
              legend={l.who}
              hint={l.whoHint}
              name={`game-${game}-lineup`}
              value={who}
              onValueChange={setWho}
              options={(["none", "pair", "single", "team"] as const).map((value) => ({ value, label: l.kinds[value] }))}
            />
            {who === "pair" && (labels.length === 0 ? <p className="text-footnote text-secondary">{l.noCategories}</p> : (
              <div className="flex flex-col gap-4">
                <RadioGroup<RuleChoice>
                  legend={l.rule}
                  hint={l.ruleHint}
                  name={`game-${game}-rule`}
                  value={ruleKind}
                  onValueChange={(v) => { setRuleKind(v); setErrors((x) => ({ ...x, rule: undefined })); }}
                  options={(["any", "both", "mixed"] as const).map((value) => ({ value, label: l.ruleKinds[value] }))}
                />
                {ruleKind !== "any" && (
                  <RadioGroup<string>
                    legend={ruleKind === "both" ? l.ruleCategory : l.ruleFirst}
                    name={`game-${game}-rule-a`}
                    look="chips"
                    value={ruleA}
                    onValueChange={(v) => { setRuleA(v); setErrors((x) => ({ ...x, rule: undefined })); }}
                    options={labels.map((value) => ({ value, label: value }))}
                  />
                )}
                {ruleKind === "mixed" && (
                  <RadioGroup<string>
                    legend={l.ruleSecond}
                    name={`game-${game}-rule-b`}
                    look="chips"
                    value={ruleB}
                    error={errors.rule}
                    onValueChange={(v) => { setRuleB(v); setErrors((x) => ({ ...x, rule: undefined })); }}
                    options={labels.map((value) => ({ value, label: value }))}
                  />
                )}
                {errors.rule && ruleKind === "both" && <p role="alert" data-form-error tabIndex={-1} className="text-footnote text-danger">{errors.rule}</p>}
              </div>
            ))}
          </div>
        )}
        <Button fullWidth onClick={done}>{g.done}</Button>
        {rule && <Button variant="ghost" size="md" onClick={() => onDone({ game })}>{g.reset}</Button>}
      </div>
    </BottomSheet>
  );
}
