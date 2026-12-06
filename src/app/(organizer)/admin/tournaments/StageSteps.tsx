import { CheckIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import type { Dictionary } from "@/lib/i18n/dictionary";
import { STAGE_STEPS, type TournamentStage } from "@/lib/tournament/stage";

/**
 * T7 (D46): Teams → Draw → Pool play → Knockout → Results. Done steps get a
 * check, the current one is ink with "Now", later ones are muted; every step
 * has its word (never color alone), and screen readers hear "done" and the
 * current step (aria-current="step").
 */
export function StageSteps({ stage, t }: { stage: TournamentStage; t: Dictionary }) {
  const f = t.tournamentFlow;
  return (
    <ol aria-label={f.stage} className="grid grid-cols-5 gap-1" data-stage={stage.step}>
      {STAGE_STEPS.map((step) => {
        const done = stage.done.includes(step);
        const current = step === stage.step && !done;
        return (
          <li key={step} aria-current={current ? "step" : undefined} className="flex min-w-0 flex-col items-center gap-1.5 text-center">
            <span
              className={cn(
                "flex size-7 items-center justify-center rounded-full",
                done ? "bg-primary text-on-primary" : current ? "border-2 border-ink bg-surface" : "border border-field bg-surface",
              )}
            >
              {done ? <CheckIcon className="size-4" /> : current ? <span aria-hidden="true" className="size-2.5 rounded-full bg-ink" /> : null}
            </span>
            <span className={cn("text-footnote leading-tight [overflow-wrap:anywhere]", done || current ? "font-semibold text-ink" : "text-muted")}>
              {f.steps[step]}
              {done && <span className="sr-only">, {f.stepDone}</span>}
            </span>
            {current && <span className="text-footnote text-secondary">{f.stepNow}</span>}
          </li>
        );
      })}
    </ol>
  );
}
