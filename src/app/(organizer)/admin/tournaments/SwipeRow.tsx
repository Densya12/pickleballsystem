"use client";

import { useRef, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const THRESHOLD = 48;

/** UD-16: a horizontal gesture reveals an action. The visible row menu always offers it too. */
export function SwipeRow({ children, action, open, onOpenChange }: {
  children: ReactNode;
  action?: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const suppressTap = useRef(false);

  function down(event: PointerEvent<HTMLLIElement>) {
    suppressTap.current = false;
    if (!action || !event.isPrimary || event.button !== 0 || (event.target as Element).closest("button")) return;
    start.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function up(event: PointerEvent<HTMLLIElement>) {
    const origin = start.current;
    start.current = null;
    if (origin?.id !== event.pointerId) return;
    const x = event.clientX - origin.x;
    const y = event.clientY - origin.y;
    if (Math.abs(x) < THRESHOLD || Math.abs(x) <= Math.abs(y)) return;
    suppressTap.current = true;
    onOpenChange(x < 0);
  }

  return <li
    data-swipe-row="" className={cn("flex min-w-0 items-stretch", Boolean(action) && "touch-pan-y")}
    onPointerDown={down} onPointerUp={up}
    onPointerCancel={() => { start.current = null; }}
    onClickCapture={(event) => {
      if (event.detail && suppressTap.current) {
        event.preventDefault();
        event.stopPropagation();
        suppressTap.current = false;
      }
    }}
  >
    <div className="flex min-w-0 flex-1 items-center pr-2">{children}</div>
    {open && action}
  </li>;
}
