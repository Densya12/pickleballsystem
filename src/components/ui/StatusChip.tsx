"use client";

import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";

export type StatusKind =
  | "unpaid"
  | "resting"
  | "notReady"
  | "toCheck"
  | "paid"
  | "playing"
  | "live"
  | "draft"
  | "ended"
  | "ready"
  | "finished"
  | "free"
  | "called";

const STYLES: Record<StatusKind, string> = {
  unpaid: "bg-warn text-warn",
  resting: "bg-chip text-secondary",
  notReady: "bg-warn text-warn",
  toCheck: "bg-chip text-secondary",
  paid: "bg-success text-on-accent-soft",
  playing: "bg-accent-soft text-on-accent-soft",
  live: "bg-accent text-on-accent",
  draft: "bg-chip text-secondary",
  ended: "bg-chip text-secondary",
  ready: "bg-accent-soft text-on-accent-soft",
  finished: "bg-chip text-secondary",
  free: "bg-chip text-secondary",
  called: "bg-warn text-warn",
};

const DOT: Partial<Record<StatusKind, string>> = {
  notReady: "bg-warn-dot",
  // The chip's own text color (on-accent).
  live: "bg-current",
};

/**
 * The dot of the "dot" look (v22): non-text, next to the word, so colour is never alone.
 * Live and Playing are the live green; Called and Not ready / Unpaid the warn dot; the rest quiet.
 */
const DOT_ONLY: Record<StatusKind, string> = {
  unpaid: "bg-warn-dot",
  resting: "bg-dot-quiet",
  notReady: "bg-warn-dot",
  toCheck: "bg-dot-quiet",
  paid: "bg-live",
  playing: "bg-live",
  live: "bg-live",
  draft: "bg-dot-quiet",
  ended: "bg-dot-quiet",
  ready: "bg-live",
  finished: "bg-dot-quiet",
  free: "border border-field",
  called: "bg-warn-dot",
};

/**
 * One word per state, everywhere (D19); never color alone.
 * - look "chip" (default): a tinted capsule, Footnote 13. Open play's words (Unpaid, Resting…).
 * - look "dot" (v22): a dot and the word in Subhead 15, for lists and court cards (Live, Ready, Finished, Free, Playing, Called).
 */
export function StatusChip({ kind, look = "chip", className }: { kind: StatusKind; look?: "chip" | "dot"; className?: string }) {
  const t = useT();
  if (look === "dot") {
    return (
      <span data-status={kind} className={cn("inline-flex shrink-0 items-center gap-1.5 text-subhead text-secondary", className)}>
        <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", DOT_ONLY[kind])} />
        {t.status[kind]}
      </span>
    );
  }
  return (
    <span
      data-status={kind}
      className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-[3px] text-footnote font-medium", STYLES[kind], className)}
    >
      {DOT[kind] && <span aria-hidden="true" className={cn("size-1.5 rounded-full", DOT[kind])} />}
      {t.status[kind]}
    </span>
  );
}
