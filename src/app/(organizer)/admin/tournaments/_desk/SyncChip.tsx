"use client";

import { AlertIcon, DotIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import type { OutboxItem } from "@/lib/outbox/rules";

export type SyncState = "saved" | "sending" | "offline" | "blocked";

/** Which of the four states the desk or scorer screen is in. A blocked (conflicted) action wins: it needs a person. */
export function syncState(online: boolean, items: OutboxItem[]): SyncState {
  if (items.some((i) => i.args.blocked)) return "blocked";
  if (!online) return "offline";
  return items.length ? "sending" : "saved";
}

/**
 * T7-QA-03: every action a conflict stopped. The outbox replays one match's
 * actions in order and skips the whole match once one is blocked, so the
 * points queued behind the blocked one are stopped too (as the scorer
 * screen's explanation says: "2 points from this phone weren't saved").
 */
export function stoppedCount(items: OutboxItem[]): number {
  const matches = new Set(items.filter((i) => i.args.blocked).map((i) => String(i.args.match ?? "")));
  return items.filter((i) => matches.has(String(i.args.match ?? ""))).length;
}

const STYLE: Record<SyncState, string> = {
  saved: "bg-accent-soft text-on-accent-soft",
  sending: "bg-accent-soft text-on-accent-soft",
  offline: "bg-warn text-warn",
  blocked: "bg-warn text-warn",
};

/**
 * T7 (D46, T7-15): one sync status in the top bar, in words: Saved,
 * Sending…, Offline · 2 waiting, or 1 not sent. Announced politely when it
 * changes; never color alone.
 */
export function SyncChip({ online, items, className, savedLabel }: { online: boolean; items: OutboxItem[]; className?: string; savedLabel?: string }) {
  const s = useT().tournamentFlow.sync;
  const state = syncState(online, items);
  const text =
    state === "blocked" ? s.notSent(stoppedCount(items)) : state === "offline" ? (items.length ? s.waiting(items.length) : s.offline) : state === "sending" ? s.sending : savedLabel ?? s.saved;
  return (
    <span role="status" aria-live="polite" data-sync={state} className={cn("inline-flex shrink-0 items-center gap-1.5 min-h-8 rounded-full px-3 py-1.5 text-footnote font-medium", STYLE[state], className)}>
      {state === "saved" ? (
        <span aria-hidden="true" className="size-1.5 rounded-full bg-live" />
      ) : state === "sending" ? (
        <DotIcon className="size-3.5 motion-safe:animate-pulse" />
      ) : (
        <AlertIcon className="size-3.5" />
      )}
      {text}
    </span>
  );
}
