"use client";

import { useRef, useState, type ReactNode } from "react";
import { BackLink, Button, Card, FormFooter, Input, PageShell, RadioGroup, SaveButton, SavedToast, Stepper, Toggle } from "@/components/ui";
import { useFocusFirstError } from "@/lib/forms/useFocusFirstError";
import { useT } from "@/lib/i18n/client";
import {
  MAX_REST_MINUTES,
  REST_PRESETS,
  SCORING_PRESETS,
  cleanGameRules,
  presetOf,
  rulesOutside,
  restChoiceOf,
  wholeIn,
  type RestChoice,
  type ScoringFormat,
  type ScoringPreset,
} from "@/lib/tournament/settings";
import { useDesk, useEventCategoryLabels } from "./DeskContext";
import { GameRulesList } from "./GameRulesList";
import { useSettingsSave } from "./useSettingsSave";

/** A Setup sub-page: "‹ Setup", its title, a form with Save at the bottom (no tab bar under a sticky Save). */
export function SetupPage({ title, children }: { title: string; children: ReactNode }) {
  const t = useT();
  const { state } = useDesk();
  if (!state) return null;
  return (
    <PageShell title={title} top={<BackLink href={`/admin/tournaments/${state.id}/setup`} label={t.tournamentFlow.tabs.setup} />}>
      {children}
    </PageShell>
  );
}

/** Save, the error above it (with Reload when another screen changed the settings), and the toast. */
function SettingsFooter({ flow, toast }: { flow: ReturnType<typeof useSettingsSave>; toast: string }) {
  const f = useT().tournamentFlow;
  return <>
    <FormFooter error={flow.error}>
      {flow.stale && <Button type="button" variant="outline" size="md" onClick={flow.reload}>{f.reload}</Button>}
      <SaveButton pending={flow.pending} savedKey={flow.savedKey} />
    </FormFooter>
    <SavedToast message={toast} showKey={flow.savedKey} aboveFooter />
  </>;
}

const PRESET_KEYS = Object.keys(SCORING_PRESETS) as (keyof typeof SCORING_PRESETS)[];

/**
 * Setup › Scoring rules (PD-4): presets and Custom; rally or side-out under More options; "Organizers confirmed" still required to start play.
 * T8 (draft D47): the "Games" list (names, a game's own scoring, "Game over?") and "Game over?" for every game under More options.
 */
export function ScoringForm() {
  const t = useT();
  const f = t.tournamentFlow;
  const d = t.tournamentDesk;
  const flow = useSettingsSave();
  const { base } = flow;
  const categoryLabels = useEventCategoryLabels();
  const formRef = useRef<HTMLFormElement>(null);
  const [preset, setPreset] = useState<ScoringPreset>(() => presetOf(base));
  const [points, setPoints] = useState(String(base.points));
  const [margin, setMargin] = useState(String(base.margin));
  const [needed, setNeeded] = useState(String(base.needed));
  const [format, setFormat] = useState<ScoringFormat>(base.format);
  const [confirmed, setConfirmed] = useState(base.confirmed);
  const [everyGame, setEveryGame] = useState(base.confirm_end);
  const [perGame, setPerGame] = useState(base.per_game);
  const [errors, setErrors] = useState<{ points?: string; margin?: string; needed?: string; games?: string }>({});
  // The rows follow the games needed as typed (the saved value while the field is not a valid number).
  const shown = preset === "custom"
    ? { points: wholeIn(points, 1, 99) ?? base.points, margin: wholeIn(margin, 1, 10) ?? base.margin, needed: wholeIn(needed, 1, 5) ?? base.needed }
    : SCORING_PRESETS[preset];
  const [attempt, setAttempt] = useState(0);
  useFocusFirstError(formRef, attempt, Object.keys(errors).length > 0);

  function submit() {
    setAttempt((n) => n + 1);
    let rules: { points: number; margin: number; needed: number };
    if (preset === "custom") {
      const p = wholeIn(points, 1, 99), m = wholeIn(margin, 1, 10), n = wholeIn(needed, 1, 5);
      const next = { ...(p === null && { points: f.pointsInvalid }), ...(m === null && { margin: f.marginInvalid }), ...(n === null && { needed: f.neededInvalid }) };
      setErrors(next);
      if (p === null || m === null || n === null) { flow.clearError(); return; }
      rules = { points: p, margin: m, needed: n };
    } else {
      setErrors({});
      rules = SCORING_PRESETS[preset];
    }
    if (rulesOutside(perGame, rules.needed).length) {
      setErrors((e) => ({ ...e, games: t.tournamentFlow.gameRules.outsideError }));
      flow.clearError();
      return;
    }
    void flow.save({ ...rules, format, confirmed, confirm_end: everyGame, per_game: cleanGameRules(perGame) });
  }

  return (
    <SetupPage title={f.setupRows.scoring}>
      <form key={flow.formKey} ref={formRef} noValidate className="flex flex-col gap-6" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <RadioGroup<ScoringPreset>
          legend={f.scoringLegend}
          name="preset"
          value={preset}
          onValueChange={setPreset}
          options={[
            ...PRESET_KEYS.map((key) => ({ value: key, label: f.presets[key], description: f.presetWinBy })),
            { value: "custom" as const, label: f.presets.custom, description: f.customHint },
          ]}
        />
        {preset === "custom" && (
          <div className="grid gap-4 rounded-group bg-surface p-4 sm:grid-cols-3">
            <Input label={f.points} name="points" inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value)} error={errors.points} />
            <Input label={f.margin} name="margin" inputMode="numeric" value={margin} onChange={(e) => setMargin(e.target.value)} error={errors.margin} />
            <Input label={f.needed} name="needed" inputMode="numeric" value={needed} onChange={(e) => setNeeded(e.target.value)} error={errors.needed} />
          </div>
        )}
        <GameRulesList
          id="game-rules"
          dreamBreaker
          lineups={{ labels: categoryLabels }}
          base={{ ...shown, format, confirm_end: everyGame }}
          value={perGame}
          onChange={(next) => { setPerGame(next); setErrors((e) => ({ ...e, games: undefined })); }}
          error={errors.games}
        />
        <details className="rounded-card bg-surface px-4 py-2" open={base.format === "rally" || base.confirm_end || undefined}>
          <summary className="min-h-11 cursor-pointer content-center font-semibold">{f.moreOptions}</summary>
          <RadioGroup<ScoringFormat>
            className="pt-2 pb-3"
            legend={d.format}
            name="format"
            look="segmented"
            value={format}
            onValueChange={setFormat}
            options={[{ value: "side_out", label: d.side_out }, { value: "rally", label: d.rally }]}
          />
          <Toggle className="pb-3" label={f.gameRules.everyGame} description={f.gameRules.everyGameHint} checked={everyGame} onCheckedChange={setEveryGame} />
        </details>
        <label className="flex items-start gap-3 rounded-group bg-surface p-4">
          <input type="checkbox" className="mt-1 size-5 shrink-0 accent-ink" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <span className="flex flex-col">
            <span className="font-medium">{f.rulesConfirmed}</span>
            <span className="text-footnote text-muted">{f.rulesConfirmedHint}</span>
          </span>
        </label>
        <p className="text-footnote text-muted">{f.rulesSnapshot}</p>
        <SettingsFooter flow={flow} toast={f.scoringSaved} />
      </form>
    </SetupPage>
  );
}

/** Setup › Rest between matches (PD-3): minutes with presets, still saved in seconds. */
export function RestForm() {
  const f = useT().tournamentFlow;
  const flow = useSettingsSave();
  const formRef = useRef<HTMLFormElement>(null);
  const initial = restChoiceOf(flow.base.rest);
  const [choice, setChoice] = useState<RestChoice>(initial.choice);
  const [minutes, setMinutes] = useState(initial.choice === "other" ? initial.minutes : "");
  const [error, setError] = useState<string | undefined>();
  const [attempt, setAttempt] = useState(0);
  useFocusFirstError(formRef, attempt, !!error);

  function submit() {
    setAttempt((n) => n + 1);
    const value = choice === "other" ? wholeIn(minutes, 0, MAX_REST_MINUTES) : Number(choice);
    if (value === null) { setError(f.minutesInvalid); flow.clearError(); return; }
    setError(undefined);
    void flow.save({ rest: value * 60 });
  }

  return (
    <SetupPage title={f.setupRows.rest}>
      <form key={flow.formKey} ref={formRef} noValidate className="flex flex-col gap-6" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Card className="flex flex-col gap-4">
          <RadioGroup<RestChoice>
            legend={f.setupRows.rest}
            legendHidden
            hint={f.restHint}
            name="rest"
            look="chips"
            value={choice}
            onValueChange={setChoice}
            options={[...REST_PRESETS.map((m) => ({ value: m, label: m === "0" ? f.noRest : f.minutes(Number(m)) })), { value: "other" as const, label: f.restOther }]}
          />
          {choice === "other" && <Input label={f.restMinutes} name="minutes" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} error={error} />}
        </Card>
        <SettingsFooter flow={flow} toast={f.restSaved} />
      </form>
    </SetupPage>
  );
}

/** Setup › Number of courts. */
export function CourtsForm() {
  const t = useT();
  const f = t.tournamentFlow;
  const flow = useSettingsSave();
  return (
    <SetupPage title={f.setupRows.courts}>
      <form key={flow.formKey} className="flex flex-col gap-6" onSubmit={(e) => { e.preventDefault(); void flow.save({ courts: Number(new FormData(e.currentTarget).get("courts")) }); }}>
        <Card className="flex flex-col gap-3">
          <Stepper label={t.tournamentDesk.courts} name="courts" min={1} max={64} defaultValue={flow.base.courts} decrementLabel={f.fewerCourts} incrementLabel={f.moreCourts} formatValue={f.courtsCount} />
          <p className="text-footnote text-muted">{f.courtsHint}</p>
        </Card>
        <SettingsFooter flow={flow} toast={f.courtsSaved} />
      </form>
    </SetupPage>
  );
}
