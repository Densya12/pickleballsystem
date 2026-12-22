"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useIsDesktop } from "@/components/shell/useIsDesktop";
import { cn } from "@/lib/cn";

/*
 * T7 pattern B: the sticky top bar. Back stays on the left and the page's
 * actions on the right while the page scrolls. Once the large title has
 * scrolled under the bar, a small copy of it fades in, and a hairline shows
 * under the bar only after scrolling.
 *
 * The small title is drawn from a data attribute by CSS (`content: attr()`),
 * aria-hidden, and only while it shows, so it isn't a second heading or a
 * second copy of the text for screen readers: the large h1 stays the page's
 * only title.
 * scroll-padding-top (globals.css) keeps focused fields and jump targets
 * clear of the bar.
 *
 * Laptop (>= 1024 px, the sidebar is there; phones never change): the bar is
 * never see-through over the title (fix-desk-topbar, Kenji Dec 21).
 * - "row": the row (Back on the left) stays above the title; once the page
 *   scrolls, the bar is opaque with its hairline, so the title slides under it
 *   and is hidden rather than showing through.
 * - "header": a row without Back (the desk tabs, Overview) sits at the right of
 *   the header row, the same y as the title, and stays at the top while the page
 *   scrolls. "hidden": the row isn't shown on laptop (section G). For both, and
 *   for the overlay, the bar (opaque, hairline, small title) appears only once
 *   the large title has left the screen.
 */

/** Where the bar sits on laptop; see the comment above. */
export type TopBarDesktop = "row" | "header" | "hidden";

export type TopBarProps = {
  /** The top row (Back on the left, actions on the right). Without it the bar only appears, as an overlay, once the title has scrolled away. */
  children?: ReactNode;
  /** Short text shown in the middle of the bar once the large title is out of view. */
  smallTitle?: string;
  /** The page column classes (same width as the page). */
  column: string;
  /** Where the row sits on laptop (>= 1024 px). Default "row". */
  desktop?: TopBarDesktop;
};

/** Room for the small title: centred on the bar when it fits, else in the gap between Back and the actions. */
type Place = { left: number; right: number } | "none";
const MIN_TITLE_WIDTH = 72;
const GAP = 12;

function placeSmallTitle(row: HTMLElement): Place {
  const box = row.getBoundingClientRect();
  const middle = box.left + box.width / 2;
  let leftEdge = box.left;
  let rightEdge = box.right;
  for (const child of row.children) {
    if (child.hasAttribute("data-small-title")) continue;
    const rect = child.getBoundingClientRect();
    if (rect.width === 0) continue;
    if (rect.left + rect.width / 2 <= middle) leftEdge = Math.max(leftEdge, rect.right);
    else rightEdge = Math.min(rightEdge, rect.left);
  }
  const left = leftEdge - box.left + (leftEdge > box.left ? GAP : 0);
  const right = box.right - rightEdge + (rightEdge < box.right ? GAP : 0);
  const even = Math.max(left, right);
  if (box.width - 2 * even >= MIN_TITLE_WIDTH * 1.5) return { left: even, right: even };
  if (box.width - left - right >= MIN_TITLE_WIDTH) return { left, right };
  return "none";
}

export function TopBar({ children, smallTitle, column, desktop = "row" }: TopBarProps) {
  const ref = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [titleAway, setTitleAway] = useState(false);
  const [place, setPlace] = useState<Place>({ left: 0, right: 0 });
  // On laptop, a bar that is see-through until the title has gone ("header", "hidden",
  // the overlay) waits until the title is off the screen, not merely under the bar.
  const laptop = useIsDesktop();
  const offScreen = laptop && (!children || desktop !== "row");

  // Measured once the small title shows, and again when the screen turns or resizes.
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!titleAway || !row) return;
    const measure = () => setPlace(placeSmallTitle(row));
    measure();
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    for (const child of row.children) if (!child.hasAttribute("data-small-title")) observer?.observe(child);
    return () => { window.removeEventListener("resize", measure); observer?.disconnect(); };
  }, [titleAway]);

  useEffect(() => {
    const bar = ref.current;
    const shell = bar?.closest("[data-page-shell]");
    if (!bar || !shell || typeof IntersectionObserver === "undefined") return;
    const observers: IntersectionObserver[] = [];

    const sentinel = shell.querySelector("[data-top-sentinel]");
    if (sentinel) {
      const io = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting));
      io.observe(sentinel);
      observers.push(io);
    }

    const title = smallTitle ? shell.querySelector("[data-page-title]") : null;
    if (title) {
      // The title counts as gone once it is fully under the bar (an opaque bar hides it),
      // or, for a bar that is see-through until then, fully off the screen.
      const barHeight = offScreen ? 0 : Math.max(bar.firstElementChild?.getBoundingClientRect().height ?? 0, 52);
      const io = new IntersectionObserver(
        ([entry]) => setTitleAway(!entry.isIntersecting && entry.boundingClientRect.top < barHeight),
        { rootMargin: `-${Math.round(barHeight)}px 0px 0px 0px` },
      );
      io.observe(title);
      observers.push(io);
    }
    return () => observers.forEach((io) => io.disconnect());
  }, [smallTitle, offScreen]);

  const shown = titleAway && place !== "none";
  const style: CSSProperties | undefined = place === "none" ? undefined : { left: place.left, right: place.right };
  const small = smallTitle ? (
    <span
      aria-hidden="true"
      data-small-title={smallTitle}
      style={style}
      className={cn(
        "glass pointer-events-none absolute top-1/2 -translate-y-1/2 truncate rounded-full px-3 py-2 text-center text-body font-semibold text-ink",
        "transition-opacity duration-150 motion-reduce:transition-none",
        // Laptop: the bar under it is opaque, so the title is plain text on the bar, not a capsule.
        "lg:bg-transparent lg:shadow-none lg:backdrop-filter-none",
        // The text only exists while it shows, so a text search finds the large title alone.
        shown ? "opacity-100 before:content-[attr(data-small-title)]" : "opacity-0",
      )}
    />
  ) : null;

  // No top row (top-level screens such as Settings): nothing in the flow, so the
  // layout doesn't change; the bar shows over the content once the title is gone.
  if (!children) {
    if (!smallTitle) return null;
    return (
      <div ref={ref} data-top-bar="overlay" data-titled={titleAway || undefined} className="pointer-events-none sticky top-0 z-20 h-0 print:hidden">
        <div
          className={cn(
            "absolute inset-x-0 top-0 border-b transition-opacity duration-150 motion-reduce:transition-none lg:bg-page",
            titleAway ? "border-hairline opacity-100" : "border-transparent opacity-0",
          )}
        >
          <div className={cn(column, "pt-[env(safe-area-inset-top)]")}>
            <div ref={rowRef} className="relative min-h-[52px]">
              {small}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const apart = desktop !== "row";
  return (
    <div
      ref={ref}
      data-top-bar=""
      data-desktop={desktop}
      data-scrolled={scrolled || undefined}
      data-titled={titleAway || undefined}
      className={cn(
        "sticky top-0 z-20 border-b print:hidden",
        scrolled ? "border-hairline" : "border-transparent",
        // Laptop, row above the title: opaque once scrolled, so the title is hidden under it, never seen through it.
        !apart && scrolled && "lg:bg-page",
        // Laptop, row apart from the title: takes no room (the header moves up beside it), lets clicks through
        // to the header, and is see-through, with no hairline, until the title has left the screen.
        apart && "lg:pointer-events-none lg:-mb-[53px] lg:transition-[background-color,border-color] lg:duration-150 lg:motion-reduce:transition-none",
        apart && (titleAway ? "lg:border-hairline lg:bg-page" : "lg:border-transparent"),
        // "header": the row starts level with the title (26 px down) and stops at the top once scrolled there.
        desktop === "header" && "lg:mt-6.5",
      )}
    >
      <div className={cn(column, "pt-[env(safe-area-inset-top)]")}>
        <div
          ref={rowRef}
          className={cn(
            "relative flex min-h-[52px] items-center justify-between gap-2 [&>a]:shrink [&>button]:shrink-0",
            desktop === "header" && "lg:[&>:not([data-small-title])]:pointer-events-auto",
            desktop === "hidden" && "lg:[&>:not([data-small-title])]:hidden",
          )}
        >
          {children}
          {small}
        </div>
      </div>
    </div>
  );
}
