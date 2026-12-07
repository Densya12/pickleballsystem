import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type TabItem = {
  key: string;
  label: string;
  /** The tab's plain name for messages ("Queue", not "Queue · 8"). Defaults to label. */
  navLabel?: string;
  icon: ReactNode;
  href?: string;
  onClick?: () => void;
  /** While the screen loads (e.g. More before the session's data is there). */
  disabled?: boolean;
  /** A number to act on (shown as a badge). */
  badge?: number;
  badgeLabel?: string;
};

/**
 * The raised round button in the middle of a tab bar (D36: "+" Add players).
 * Its label is the accessible name (the button shows only the icon).
 */
export type TabCenterAction = {
  label: string;
  icon: ReactNode;
  onClick?: () => void;
  /** While its sheet is open. */
  expanded: boolean;
  disabled?: boolean;
};

const item =
  // v22: a tab may shrink and its label wrap (200 % text, Taglish), so the bar never leaves the screen.
  "relative flex min-h-12 min-w-0 shrink flex-col items-center justify-center gap-0.5 rounded-full px-1 py-[7px] text-center text-caption leading-tight font-medium [overflow-wrap:break-word] " +
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * A floating pill tab bar at the bottom (D19), above the home indicator, on
 * phones and tablets; from 1024 px the desktop sidebar replaces it (D39).
 * With `center`, a raised round button sits after the first `centerAfter`
 * tabs (D36); it rises about 14 px above the bar, which the pages' bottom
 * padding (PageShell) and the offline guard's position already leave room for.
 */
export function TabBar({
  label,
  items,
  current,
  width = "w-[84px]",
  center,
  centerAfter = 2,
  fluid = false,
}: {
  label: string;
  items: TabItem[];
  current: string;
  width?: string;
  center?: TabCenterAction;
  centerAfter?: number;
  fluid?: boolean;
}) {
  const tabs = items.map((tab) => {
    const active = tab.key === current;
    const className = cn(item, fluid ? "grow px-[2px]" : width, active ? "bg-selected text-ink font-semibold" : "text-secondary hover:text-ink");
    // "Payments, 4 to act on": the badge is read as part of the tab's name.
    const name = tab.badge && tab.badgeLabel ? `${tab.label}, ${tab.badgeLabel}` : undefined;
    const content = (
      <>
        <span className={cn("[&_svg]:size-[22px]", active && "[&_svg]:stroke-[2]")}>{tab.icon}</span>
        <span className="max-w-full">{tab.label}</span>
        {tab.badge ? (
          // At the icon's top right, whatever the tab's width.
          <span className="absolute top-[3px] right-[calc(50%-21px)] flex h-4 min-w-4 items-center justify-center rounded-full bg-badge px-1 text-caption leading-none font-semibold text-on-badge">
            <span aria-hidden="true">{tab.badge}</span>
          </span>
        ) : null}
      </>
    );
    return tab.href ? (
      <Link
        key={tab.key}
        href={tab.href}
        aria-current={active ? "page" : undefined}
        aria-label={name}
        data-nav-label={tab.navLabel ?? tab.label}
        className={className}
      >
        {content}
      </Link>
    ) : (
      <button key={tab.key} type="button" onClick={tab.onClick} disabled={tab.disabled} aria-haspopup="dialog" aria-label={name} className={className}>
        {content}
      </button>
    );
  });

  if (center) {
    tabs.splice(
      centerAfter,
      0,
      <div key="center" className="flex w-[58px] shrink-0 items-start justify-center" data-tab-center="">
        <button
          type="button"
          onClick={center.onClick}
          disabled={center.disabled}
          aria-label={center.label}
          aria-haspopup="dialog"
          aria-expanded={center.expanded}
          className={cn(
            "flex size-[56px] -translate-y-[14px] items-center justify-center rounded-full bg-primary text-on-primary shadow-float",
            "transition-transform active:scale-95 hover:bg-primary/90 disabled:opacity-50",
            "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
          )}
        >
          {center.icon}
        </button>
      </div>,
    );
  }

  return (
    <nav
      aria-label={label}
      className={cn(
        "glass fixed bottom-[max(26px,env(safe-area-inset-bottom))] left-1/2 z-30 flex min-h-[64px] max-w-[calc(100vw-32px)] -translate-x-1/2 items-stretch rounded-full lg:hidden print:hidden",
        fluid ? "w-[min(430px,calc(100vw-32px))] gap-[2px] p-[6px]" : "gap-0.5 p-1.5",
      )}
    >
      {tabs}
    </nav>
  );
}
