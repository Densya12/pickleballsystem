import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/cn";

/**
 * A toast over the bottom of the screen (D35): above the floating tab bar on
 * Home, near the bottom edge on pages without one. D39: up to 560 px wide from
 * tablets; on desktop it is centered in the content area, right of the
 * sidebar (and there is no tab bar to clear). Focusable (tabIndex -1) so
 * focus can move to it when the row it replaces is gone. T7 pattern C:
 * aboveFooter clears a sticky Save footer.
 */
export function FloatingToast({
  ref,
  kind,
  aboveTabBar = false,
  aboveFooter = false,
  className,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  kind: string;
  aboveTabBar?: boolean;
  aboveFooter?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      ref={ref}
      tabIndex={-1}
      data-toast={kind}
      className={cn(
        "fixed inset-x-0 z-40 mx-auto w-full max-w-app px-4 outline-none sm:max-w-[560px] sidebar-push lg:left-64 lg:sidebar-collapsed:left-19",
        aboveTabBar
          ? "bottom-[calc(max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))+4.75rem)] lg:bottom-6"
          : aboveFooter
            ? "bottom-[calc(max(1rem,env(safe-area-inset-bottom))+5.5rem)]"
            : "bottom-[max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))] lg:bottom-6",
        className,
      )}
    >
      {children}
    </div>
  );
}
