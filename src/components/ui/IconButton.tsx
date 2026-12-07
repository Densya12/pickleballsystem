import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

type Look = "surface" | "outline" | "glass" | "chip";

type Common = {
  /** Required: an icon button has no visible text. */
  label: string;
  look?: Look;
  /** 44px glass circle by default; compact sizes retain a 44px touch area. */
  size?: "lg" | "md" | "sm";
  className?: string;
  children: ReactNode;
};

const looks: Record<Look, string> = {
  surface: "bg-surface text-ink hover:bg-subtle",
  outline: "border border-quiet bg-surface text-ink hover:bg-subtle",
  glass: "glass text-ink",
  chip: "bg-chip text-ink hover:bg-selected",
};

function classes({ look = "glass", size = "lg", className }: Pick<Common, "look" | "size" | "className">) {
  return cn(
    "touch-target inline-flex shrink-0 items-center justify-center rounded-full",
    "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50",
    size === "lg" ? "size-[44px]" : size === "md" ? "size-10" : "size-9",
    looks[look],
    className,
  );
}

/** Round icon button (D19) with an aria-label. */
export function IconButton({
  label,
  look,
  size,
  className,
  children,
  type = "button",
  ...props
}: Common & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label">) {
  return (
    <button type={type} aria-label={label} title={label} className={classes({ look, size, className })} {...props}>
      {children}
    </button>
  );
}

export function IconLink({
  label,
  look,
  size,
  className,
  children,
  ...props
}: Common & Omit<ComponentProps<typeof Link>, "children" | "aria-label">) {
  return (
    <Link aria-label={label} title={label} className={classes({ look, size, className })} {...props}>
      {children}
    </Link>
  );
}
