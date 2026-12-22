import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { SkeletonLine } from "./Skeleton";
import { TopBar, type TopBarDesktop } from "./TopBar";

export type PageShellProps = {
  /** Top row: back link on the left, icon buttons and pills on the right. It stays at the top while the page scrolls (T7 pattern B). */
  top?: ReactNode;
  /** Section G: the top row only below 1024 px, where the laptop sidebar isn't there to go back with. */
  topBelowDesktop?: boolean;
  /**
   * Laptop (>= 1024 px): a top row without Back (the sidebar goes back), e.g. the desk's save chip, sits at the
   * right of the header row instead of floating alone above the title, and stays at the top while the page scrolls.
   */
  topInHeader?: boolean;
  /**
   * Lets the trailing action wrap under the title when the shell (an `@container`) is under 19em wide,
   * i.e. very large text on a phone, so a long title word never breaks mid-word.
   */
  wrapTrailing?: boolean;
  /** The kicker above the title (v22): Footnote 13, uppercase, semibold, muted, e.g. the date. */
  eyebrow?: ReactNode;
  title?: ReactNode;
  /**
   * The small title in the sticky top bar once the large title has scrolled away.
   * Defaults to the title when it is plain text; pass one when the title isn't.
   */
  smallTitle?: string;
  /** While the title is loading: a skeleton line this wide in the title's line box (no empty h1). */
  titleSkeleton?: number | string;
  /** Subhead (15) muted line under the title, e.g. "4 playing · 1 called". */
  subtitle?: ReactNode;
  /** A title-block action, without changing the page's content layout. */
  trailing?: ReactNode;
  children: ReactNode;
  /** The screen's one main button, kept at the bottom. */
  footer?: ReactNode;
  /** A floating tab bar; content is padded so nothing hides behind it. Hidden from 1024 px (the sidebar takes over, D39). */
  tabBar?: ReactNode;
  /**
   * D39 widths. Phones (< 640 px) always get the 430 px column.
   * - readable (default): forms and settings; 720 px on tablets, a ~640 px column on desktop.
   * - wide: lists (Home, Members, Courts, Queue, Payments, Games); 720 px on tablets, up to ~1200 px on desktop.
   * - narrow: player pages, sign-in, guide and legal pages; the phone layout, centered, up to 480 px.
   */
  width?: PageWidth;
  className?: string;
};

export type PageWidth = "readable" | "wide" | "narrow";

const WIDTHS: Record<PageWidth, string> = {
  // Each includes the side padding: 16 px, then 32 px on desktop.
  readable: "max-w-app px-4 sm:max-w-[720px] lg:max-w-[704px] lg:px-8",
  wide: "max-w-app px-4 sm:max-w-[720px] lg:max-w-[1264px] lg:px-8",
  narrow: "max-w-app px-4 sm:max-w-[480px]",
};

export function pageColumn(width: PageWidth = "readable"): string {
  return cn("mx-auto w-full", WIDTHS[width]);
}

/**
 * Mobile-first frame (D19, v22 type): a sticky top row (T7 pattern B), large title, content,
 * then a main button or a tab bar.
 */
export function PageShell({
  top,
  topBelowDesktop = false,
  topInHeader = false,
  wrapTrailing = false,
  eyebrow,
  title,
  smallTitle,
  titleSkeleton,
  subtitle,
  trailing,
  children,
  footer,
  tabBar,
  width = "readable",
  className,
}: PageShellProps) {
  const column = pageColumn(width);
  // v22 (D48): one large title (34) on every screen.
  const titleClass = cn("text-large-title [overflow-wrap:anywhere]", Boolean(eyebrow) && "mt-0.5");
  const small = smallTitle ?? (typeof title === "string" ? title : undefined);
  const desktop: TopBarDesktop = !top ? "row" : topInHeader ? "header" : topBelowDesktop ? "hidden" : "row";
  return (
    <div data-page-shell="" className={cn("flex min-h-dvh flex-col bg-page", className)}>
      {/* Leaves the viewport on the first scroll: the top bar's hairline appears. */}
      <div aria-hidden="true" data-top-sentinel="" className="-mb-px h-px" />
      <TopBar column={column} smallTitle={small} desktop={desktop}>
        {top}
      </TopBar>
      <header className={cn(column, !top && "pt-[max(1rem,env(safe-area-inset-top))]")}>
        {(eyebrow || title || titleSkeleton !== undefined || subtitle) && (
          <div
            className={cn(
              "px-1",
              top ? "pt-2" : "pt-8",
              // Laptop: the title at 32 px whether or not the row is shown; beside the row ("header"), the row's
              // actions keep 12rem on the right so a long title or eyebrow never runs under them.
              desktop === "hidden" && "lg:pt-8",
              desktop === "header" && "lg:pt-1.5 lg:pr-48",
            )}
          >
            {eyebrow && <div className="text-footnote font-semibold tracking-[0.02em] text-muted uppercase [overflow-wrap:anywhere]">{eyebrow}</div>}
            <div className={cn("flex items-start justify-between gap-3", wrapTrailing && "flex-wrap")}>
            <div className={cn("min-w-0 flex-1", wrapTrailing && "@max-[19em]:basis-full")}>{title ? (
              <h1 data-page-title="" className={titleClass}>
                {title}
              </h1>
            ) : titleSkeleton !== undefined ? (
              <div className={titleClass}>
                <SkeletonLine size="inherit" width={titleSkeleton} />
              </div>
            ) : null}
            {subtitle && <div className="mt-1 text-subhead text-muted [overflow-wrap:anywhere]">{subtitle}</div>}
            </div>{trailing && <div className="shrink-0">{trailing}</div>}</div>
          </div>
        )}
      </header>
      <main
        className={cn(
          column,
          "flex-1 pt-4",
          // The floating tab bar (phones and tablets) needs room; on desktop the sidebar replaces it.
          tabBar ? "pb-[calc(7rem+env(safe-area-inset-bottom))] lg:pb-10" : footer ? "pb-6" : "pb-10",
        )}
      >
        {children}
      </main>
      {footer && (
        <footer className="glass sticky bottom-0 z-20 print:hidden">
          <div className={cn(column, "pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]")}>{footer}</div>
        </footer>
      )}
      {tabBar}
    </div>
  );
}
