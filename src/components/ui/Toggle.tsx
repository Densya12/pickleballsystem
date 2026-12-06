"use client";

import { useId, type ChangeEvent } from "react";
import { cn } from "@/lib/cn";

/** The switch itself (also for rows that lay out their own label, e.g. Arrivals). iOS size, 51×31 (v22). */
export const switchClassName = cn(
  "relative h-[31px] w-[51px] shrink-0 cursor-pointer appearance-none rounded-full bg-switch-off transition-colors",
  // Off: a field-colored outline (border-field, 1.4.11); on: the green track says it.
  "shadow-[inset_0_0_0_1px_var(--border-color-field)] checked:shadow-none",
  "checked:bg-live focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed",
  "before:absolute before:top-[2px] before:left-[2px] before:size-[27px] before:rounded-full before:bg-white before:shadow-sm before:transition-transform before:content-['']",
  "checked:before:translate-x-5",
);

export type ToggleProps = {
  label: string;
  /** One-line explanation (secondary text). */
  description?: string;
  name?: string;
  defaultChecked?: boolean;
  /** Controlled use. */
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
};

/**
 * A switch row: a native checkbox with role="switch" (sends "on" when
 * checked in a form). The whole row is the tap target; the knob's position
 * shows the state, not color alone.
 */
export function Toggle({ label, description, name, defaultChecked, checked, onCheckedChange, disabled, className }: ToggleProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = description ? `${id}-description` : undefined;
  const control =
    checked !== undefined
      ? { checked, onChange: (e: ChangeEvent<HTMLInputElement>) => onCheckedChange?.(e.target.checked) }
      : { defaultChecked, onChange: (e: ChangeEvent<HTMLInputElement>) => onCheckedChange?.(e.target.checked) };

  return (
    <label
      className={cn(
        "flex min-h-13 cursor-pointer items-center justify-between gap-3 py-2.5",
        "has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60",
        className,
      )}
    >
      <span className="flex min-w-0 flex-col">
        <span id={labelId} className="text-body text-ink">
          {label}
        </span>
        {description && (
          <span id={descriptionId} className="text-subhead text-muted">
            {description}
          </span>
        )}
      </span>
      <input
        type="checkbox"
        role="switch"
        name={name}
        disabled={disabled}
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        {...control}
        className={switchClassName}
      />
    </label>
  );
}
