import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { SkeletonLine } from "./Skeleton";
import { TopBar } from "./TopBar";

export type PageShellProps = {
  /** Top row: back link on the left, icon buttons and pills on the right. It stays at the top while the page scrolls (T7 pattern B). */
  top?: ReactNode;
  /** Small muted line above the title. */
  eyebrow?: ReactNode;
  title?: ReactNode;
  /**
   * The small title in the sticky top bar once the large title has scrolled away.
   * Defaults to the title when it is plain text; pass one when the title isn't.
   */
  smallTitle?: string;
  /** While the title is loading: a skeleton line this wide in the title's line box (no empty h1). */
  titleSkeleton?: number | string;
  /** 30px on top-level screens (Home, Settings), 28px elsewhere. */
  titleSize?: "lg" | "xl";
  /** Small muted line under the title. */
  subtitle?: ReactNode;
  children: ReactNode;
  /** The screen's one main button, kept at the bottom. */
  footer?: ReactNode;
  /** A floating tab bar; content is padded so nothing hides behind it. Hidden from 1024 px (the sidebar takes over, D38). */
  tabBar?: ReactNode;
  /**
   * D38 widths. Phones (< 640 px) always get the 430 px column.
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
 * Mobile-first frame (D19): a sticky top row (T7 pattern B), large title, content,
 * then a main button or a tab bar.
 */
export function PageShell({
  top,
  eyebrow,
  title,
  smallTitle,
  titleSkeleton,
  titleSize = "lg",
  subtitle,
  children,
  footer,
  tabBar,
  width = "readable",
  className,
}: PageShellProps) {
  const column = pageColumn(width);
  const titleClass = cn("title-large [overflow-wrap:anywhere]", titleSize === "xl" && "text-3xl tracking-[-0.5px]", Boolean(eyebrow) && "mt-0.5");
  const small = smallTitle ?? (typeof title === "string" ? title : undefined);
  return (
    <div data-page-shell="" className={cn("flex min-h-dvh flex-col bg-page", className)}>
      {/* Leaves the viewport on the first scroll: the top bar's hairline appears. */}
      <div aria-hidden="true" data-top-sentinel="" className="-mb-px h-px" />
      <TopBar column={column} smallTitle={small}>
        {top}
      </TopBar>
      <header className={cn(column, !top && "pt-[max(1rem,env(safe-area-inset-top))]")}>
        {(eyebrow || title || titleSkeleton !== undefined || subtitle) && (
          <div className={cn("px-1", top ? "pt-2" : "pt-8")}>
            {eyebrow && <div className="text-sm text-muted [overflow-wrap:anywhere]">{eyebrow}</div>}
            {title ? (
              <h1 data-page-title="" className={titleClass}>
                {title}
              </h1>
            ) : titleSkeleton !== undefined ? (
              <div className={titleClass}>
                <SkeletonLine size="inherit" width={titleSkeleton} />
              </div>
            ) : null}
            {subtitle && <div className="mt-1 text-sm text-muted [overflow-wrap:anywhere]">{subtitle}</div>}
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
        <footer className="sticky bottom-0 bg-page/95 backdrop-blur-sm print:hidden">
          <div className={cn(column, "pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]")}>{footer}</div>
        </footer>
      )}
      {tabBar}
    </div>
  );
}
