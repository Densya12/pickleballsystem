"use client";

import { AlertIcon, CheckIcon, DotIcon } from "@/components/ui/icons";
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

const STYLE: Record<SyncState, string> = {
  saved: "bg-chip text-secondary",
  sending: "bg-accent-soft text-on-accent-soft",
  offline: "bg-warn text-warn",
  blocked: "bg-warn text-warn",
};

/**
 * T7 (D46, T7-15): one sync status in the top bar, in words: Saved,
 * Sending…, Offline · 2 waiting, or 1 not sent. Announced politely when it
 * changes; never color alone.
 */
export function SyncChip({ online, items, className }: { online: boolean; items: OutboxItem[]; className?: string }) {
  const s = useT().tournamentFlow.sync;
  const state = syncState(online, items);
  const blocked = items.filter((i) => i.args.blocked).length;
  const text =
    state === "blocked" ? s.notSent(blocked) : state === "offline" ? (items.length ? s.waiting(items.length) : s.offline) : state === "sending" ? s.sending : s.saved;
  return (
    <span role="status" aria-live="polite" data-sync={state} className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", STYLE[state], className)}>
      {state === "saved" ? (
        <CheckIcon className="size-3.5" />
      ) : state === "sending" ? (
        <DotIcon className="size-3.5 motion-safe:animate-pulse" />
      ) : (
        <AlertIcon className="size-3.5" />
      )}
      {text}
    </span>
  );
}
