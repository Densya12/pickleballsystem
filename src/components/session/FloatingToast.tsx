import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/cn";

/**
 * A toast over the bottom of the screen (D35): above the floating tab bar on
 * Home, near the bottom edge on pages without one. Focusable (tabIndex -1) so
 * focus can move to it when the row it replaces is gone.
 */
export function FloatingToast({
  ref,
  kind,
  aboveTabBar = false,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  kind: string;
  aboveTabBar?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      ref={ref}
      tabIndex={-1}
      data-toast={kind}
      className={cn(
        "fixed inset-x-0 z-40 mx-auto w-full max-w-app px-4 outline-none",
        aboveTabBar
          ? "bottom-[calc(max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))+4.75rem)]"
          : "bottom-[max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))]",
      )}
    >
      {children}
    </div>
  );
}
