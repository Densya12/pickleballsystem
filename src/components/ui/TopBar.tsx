"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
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
 */

export type TopBarProps = {
  /** The top row (Back on the left, actions on the right). Without it the bar only appears, as an overlay, once the title has scrolled away. */
  children?: ReactNode;
  /** Short text shown in the middle of the bar once the large title is out of view. */
  smallTitle?: string;
  /** The page column classes (same width as the page). */
  column: string;
  /** Extra classes on the bar, e.g. "lg:hidden" when the laptop sidebar replaces Back (section G). */
  className?: string;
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

export function TopBar({ children, smallTitle, column, className }: TopBarProps) {
  const ref = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [titleAway, setTitleAway] = useState(false);
  const [place, setPlace] = useState<Place>({ left: 0, right: 0 });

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
      // The title counts as gone once it is fully under the bar.
      const barHeight = Math.max(bar.firstElementChild?.getBoundingClientRect().height ?? 0, 52);
      const io = new IntersectionObserver(
        ([entry]) => setTitleAway(!entry.isIntersecting && entry.boundingClientRect.top < barHeight),
        { rootMargin: `-${Math.round(barHeight)}px 0px 0px 0px` },
      );
      io.observe(title);
      observers.push(io);
    }
    return () => observers.forEach((io) => io.disconnect());
  }, [smallTitle]);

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
            "absolute inset-x-0 top-0 border-b transition-opacity duration-150 motion-reduce:transition-none",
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

  return (
    <div
      ref={ref}
      data-top-bar=""
      data-scrolled={scrolled || undefined}
      data-titled={titleAway || undefined}
      className={cn(
        "sticky top-0 z-20 border-b print:hidden",
        scrolled ? "border-hairline" : "border-transparent",
        className,
      )}
    >
      <div className={cn(column, "pt-[env(safe-area-inset-top)]")}>
        <div ref={rowRef} className="relative flex min-h-[52px] items-center justify-between gap-2 [&>a]:shrink [&>button]:shrink-0">
          {children}
          {small}
        </div>
      </div>
    </div>
  );
}
