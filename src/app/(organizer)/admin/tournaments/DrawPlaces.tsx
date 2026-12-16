"use client";

import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { poolLabel, roundRobin } from "@/lib/tournament/draw";
import { PoolFixtures } from "./DrawView";

export function DrawPlaces({ sizes, slots, label, active, selected, onPlace, presentation = false, highlighted }: {
  sizes: number[];
  slots: (string | null)[];
  label: (id: string, short?: boolean) => string;
  active: number | null;
  selected?: number | null;
  onPlace?: (index: number) => void;
  presentation?: boolean;
  highlighted?: number;
}) {
  const { tournament: t } = useT();
  const b = t.bowl;
  return <div className={cn("grid min-w-0 items-start",
    presentation ? cn("draw-projector-pools", "sm:grid-cols-2 lg:grid-cols-4") : "gap-3 sm:grid-cols-2 xl:grid-cols-4")}>
    {sizes.map((size, pool) => {
      const letter = poolLabel(pool);
      const start = sizes.slice(0, pool).reduce((total, count) => total + count, 0);
      const entries = slots.slice(start, start + size);
      const reviewing = selected !== undefined;
      const ids = entries.filter((id) => id !== null);
      const matches = reviewing ? roundRobin(ids, pool + 1) : [];
      return <section key={letter} aria-label={t.pool(letter)} className={cn("min-w-0 rounded-card",
        presentation ? cn("draw-projector-pool", "bg-on-hero/10 p-2 2xl:p-3") : "bg-surface p-3")}>
        <h3 className={cn("font-semibold", presentation ? "draw-projector-pool-title" : "text-headline")}>{t.pool(letter)}</h3>
        {reviewing && <p className="text-footnote text-secondary">{t.poolSummary(size, matches.length)}</p>}
        <ol className={cn("mt-2 grid gap-1", presentation && "draw-projector-slots")}>
          {entries.map((team, slot) => {
            const index = start + slot;
            const code = `${letter}${slot + 1}`;
            const isActive = active === index;
            const isHighlighted = highlighted === index;
            const pressed = reviewing ? selected === index : !team ? isActive : undefined;
            const classes = cn("flex min-w-0 items-center gap-2 rounded-control px-2 text-left",
              presentation ? cn("draw-projector-place", "py-0.5 text-footnote 2xl:text-body")
                : "min-h-11 py-1 text-subhead focus-visible:outline-3 focus-visible:outline-focus",
              isHighlighted ? "bg-accent text-on-accent" : isActive && presentation ? "outline-1 outline-on-hero/35" : isActive ? "bg-accent text-on-accent font-semibold" : pressed ? "bg-selected text-ink font-semibold" : null,
              onPlace && !isActive && !pressed && "bg-chip text-ink hover:bg-selected");
            const content = <>
              <span className="shrink-0 tabular-nums">{code}</span>
              <span title={presentation && team ? label(team) : undefined}
                className={cn("min-w-0 flex-1", presentation ? "truncate" : "[overflow-wrap:anywhere]",
                  team && "font-semibold", presentation && team && "draw-projector-team")}>
                {team ? label(team, true) : isActive ? b.next : b.empty}
              </span>
            </>;
            return <li key={code} data-draw-slot={code} data-active={isActive || undefined} data-highlighted={isHighlighted || undefined}>
              {onPlace ? <button type="button" className={cn("w-full", classes)} aria-pressed={pressed}
                aria-label={team ? reviewing ? b.reviewLabel(code, label(team)) : b.removeLabel(code, label(team))
                  : b.emptyLabel(code, isActive)}
                onClick={() => onPlace(index)}>{content}</button>
                : <div className={classes} aria-label={team ? b.reviewLabel(code, label(team)) : b.emptyLabel(code, isActive)}>{content}</div>}
            </li>;
          })}
        </ol>
        {reviewing && <PoolFixtures matches={matches} teamIds={ids} name={label} />}
      </section>;
    })}
  </div>;
}
