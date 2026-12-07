"use client";

import { useEffect, useId, useRef, useState, type ReactNode, type PointerEvent } from "react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { IconButton } from "./IconButton";
import { CloseIcon } from "./icons";

export type BottomSheetProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Medium floats above the edges; large uses the phone's full height. */
  size?: "medium" | "large";
  className?: string;
};

/** D48: native modal focus trap/Escape/return; a separate scroll body keeps × visible. */
export function BottomSheet({ open, onClose, title, subtitle, children, footer, size = "medium", className }: BottomSheetProps) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const subtitleId = useId();
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    else if (!open && dialog.open) dialog.close();
    // Cache Components hides pages without unmounting them: release the modal on cleanup.
    return () => { if (dialog.open) dialog.close(); drag.current = null; };
  }, [open]);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || (event.target as HTMLElement).closest("button")) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    const y = event.clientY - drag.current.y;
    setOffset(Math.abs(event.clientX - drag.current.x) < Math.abs(y) ? Math.max(0, y) : 0);
  }
  function end(event: PointerEvent<HTMLDivElement>) {
    const origin = drag.current;
    if (origin?.id !== event.pointerId) return;
    drag.current = null;
    setOffset(0);
    if (event.clientY - origin.y >= 72 && Math.abs(event.clientX - origin.x) < event.clientY - origin.y) onClose();
  }

  return (
    <dialog
      ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined} data-sheet={size}
      onClose={() => { setOffset(0); if (open) onClose(); }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = [...event.currentTarget.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        )].filter(el => el.tabIndex >= 0 && el.getClientRects().length > 0);
        const first = controls[0], last = controls.at(-1);
        if (!first || !last) { event.preventDefault(); return; }
        if (event.shiftKey && (document.activeElement === first || document.activeElement === event.currentTarget)) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first.focus();
        }
      }}
      onClick={(event) => {
        if (event.target !== ref.current) return;
        const r = event.currentTarget.getBoundingClientRect();
        if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) onClose();
      }}
      style={offset ? { transform: `translateY(${offset}px)` } : undefined}
      className={cn(
        "fixed inset-x-0 top-auto m-0 mx-auto overflow-hidden bg-page p-0 text-ink shadow-float backdrop:bg-scrim",
        "sm:max-w-[560px] lg:inset-0 lg:m-auto",
        size === "medium"
          ? "bottom-[max(8px,env(safe-area-inset-bottom))] max-h-[calc(100dvh-16px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-[calc(100%-16px)] rounded-sheet"
          : "bottom-0 h-[calc(100dvh-env(safe-area-inset-top))] max-h-full w-full rounded-t-sheet lg:h-[90dvh] lg:rounded-sheet",
        className,
      )}
    >
      {open && <div className={cn("flex max-h-[inherit] min-h-0 flex-col", size === "large" && "h-full")}>
        <div
          data-sheet-handle="" className="relative shrink-0 touch-pan-x px-4 pt-2 pb-3 select-none"
          onPointerDown={start} onPointerMove={move} onPointerUp={end}
          onPointerCancel={() => { drag.current = null; setOffset(0); }}
        >
          <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-10 rounded-full bg-switch-off" />
          <div className="grid grid-cols-[44px_minmax(0,1fr)_44px] items-start gap-2">
            <IconButton label={t.common.close} look="glass" size="lg" onClick={onClose}><CloseIcon className="size-5" /></IconButton>
            <div className="min-w-0 py-2 text-center [overflow-wrap:anywhere]">
              <h2 id={titleId} className="text-title3">{title}</h2>
            </div>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:px-6">
          <div className="flex flex-col gap-3">
            {subtitle && <p id={subtitleId} className="text-center text-subhead text-secondary [overflow-wrap:anywhere]">{subtitle}</p>}
            {children}
          </div>
        </div>
        {footer && <div className="shrink-0 border-t border-hairline px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>}
    </dialog>
  );
}
