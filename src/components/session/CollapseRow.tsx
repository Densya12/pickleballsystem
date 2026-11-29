import type { LiHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * A list row that collapses (grid rows 1fr -> 0fr) and fades in about 200 ms
 * when `leaving` (D35: archive on Home, restore in Settings › Archived
 * sessions). globals.css turns transitions off with reduced motion.
 */
export function CollapseRow({
  leaving,
  className,
  children,
  ...rest
}: { leaving: boolean; children: ReactNode } & Omit<LiHTMLAttributes<HTMLLIElement>, "children">) {
  return (
    <li
      data-leaving={leaving || undefined}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
        leaving ? "pointer-events-none grid-rows-[0fr] border-transparent opacity-0" : "grid-rows-[1fr] opacity-100",
        className,
      )}
      {...rest}
    >
      <div className="flex min-h-0 items-center overflow-hidden">{children}</div>
    </li>
  );
}
