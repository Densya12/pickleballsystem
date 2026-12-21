"use client";

import { useId, useRef } from "react";
import { cn } from "@/lib/cn";

/** `count` (section G) follows the label in a quieter weight, e.g. "Active 2"; it is part of the tab's name. */
export type SegmentOption<V extends string> = { value: V; label: string; count?: number; disabled?: boolean };
export type SegmentedTabsProps<V extends string> = {
  label: string;
  value: V;
  options: readonly SegmentOption<V>[];
  onValueChange: (value: V) => void;
  /** Optional ID of the view controlled by these tabs. */
  panelId?: string;
  scrollable?: boolean;
  className?: string;
};

/** D48: views/filters are tabs; form settings remain native RadioGroup controls. */
export function SegmentedTabs<V extends string>({ label, value, options, onValueChange, panelId, scrollable, className }: SegmentedTabsProps<V>) {
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  // Batch C (P2-2): a label never breaks inside a word. Each tab is at least as wide as its longest word
  // (normal wrapping, content-based width), and when even that doesn't fit (360 px at 200 % text) whole
  // tabs wrap to a second row. 26 px is the capsule's radius at its 52 px height.
  return <div role="tablist" aria-label={label} className={cn("flex w-fit max-w-full min-w-0 flex-wrap gap-1 rounded-[26px] bg-chip p-1", scrollable && "flex-nowrap overflow-x-auto", className)}>
    {options.map((option, i) => <button
      key={option.value} ref={(node) => { refs.current[i] = node; }}
      id={`${id}-${option.value}`} type="button" role="tab" aria-selected={value === option.value}
      aria-controls={panelId} tabIndex={value === option.value ? 0 : -1} disabled={option.disabled}
      onClick={() => onValueChange(option.value)}
      onKeyDown={(event) => {
        const vertical = getComputedStyle(event.currentTarget.parentElement!).flexDirection === "column";
        const previous = vertical ? "ArrowUp" : "ArrowLeft";
        const following = vertical ? "ArrowDown" : "ArrowRight";
        if (![previous, following, "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const enabled = options.map((o, n) => o.disabled ? -1 : n).filter((n) => n >= 0);
        const at = enabled.indexOf(i);
        const next = event.key === "Home" ? enabled[0] : event.key === "End" ? enabled.at(-1) : enabled[(at + (event.key === following ? 1 : -1) + enabled.length) % enabled.length];
        if (next === undefined) return;
        refs.current[next]?.focus();
        onValueChange(options[next].value);
      }}
      className={cn(
        "touch-target min-h-11 flex-auto rounded-full px-3 py-1 text-center text-subhead font-medium [overflow-wrap:normal] break-normal hyphens-none focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:opacity-50",
        scrollable && "shrink-0 flex-none whitespace-nowrap",
        value === option.value ? "bg-segment text-ink shadow-chip" : "text-secondary",
      )}
    >{option.label}{option.count !== undefined && <>{" "}<span className="ml-0.5 font-normal tabular-nums">{option.count}</span></>}</button>)}
  </div>;
}
