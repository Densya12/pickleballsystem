"use client";

import { chipLabels } from "@/components/court/MiniCourt";
import { useT } from "@/lib/i18n/client";
import { courtsLineup } from "@/lib/player/courts";
import { bandText, courtPreview, type FormatPreview, nextPreview, noGroupText, predictedIds } from "@/lib/queue/preview";
import type { Dictionary } from "@/lib/i18n/dictionary";
import type { CallRules } from "@/lib/player/state";
import type { LiveState } from "@/lib/queue/data";
import { courtFormatLabel } from "@/lib/session/validation";
import { useNow } from "@/lib/useNow";
import { useEffect, useRef, useState } from "react";
import { swapSidesAction } from "../_lib/queue-actions";
import { openPlayControlAction } from "../_lib/open-play-actions";
import { ReplacementSheet, type ReplacementTarget } from "./ReplacementSheet";
import { CourtCard } from "./CourtCard";
import { useSessionFrame } from "./SessionFrame";

/** Courts tab (D19): one card per court, then who's up next. */
export function CourtsView({ state, rotation, rules }: { state: LiveState; rotation: string; rules: CallRules }) {
  const t = useT();
  const now = useNow();
  const { act, busy, online, pending, showError, runOnline, sessionId } = useSessionFrame();
  const [replacement, setReplacement] = useState<ReplacementTarget | null>(null);
  const changedCourt = useRef<string | null>(null);
  useEffect(() => {
    const courtId = changedCourt.current;
    if (!courtId) return;
    changedCourt.current = null;
    if (document.activeElement === document.body) document.getElementById(`court-${courtId}`)?.focus({ preventScroll: true });
  }, [state.courts]);
  const courtById = new Map(state.courts.map((c) => [c.id, c]));
  const nameOf = (playerId: string) =>
    state.courts.flatMap((c) => [...(c.game?.players ?? []), ...c.staying]).find((p) => p.id === playerId)?.name ?? "player";
  // Courts with an action waiting for signal: their buttons wait too, so nobody taps twice.
  const waitingCourts = new Set(pending.map((item) => item.args.courtId).filter((id): id is string => typeof id === "string"));
  const next = nextPreview(state.preview, state.courts.map((c) => c.format));
  const lineup = courtsLineup(
    state.queue.map((p) => ({ id: p.id, name: p.name, status: p.status, queuePos: p.position, paymentStatus: p.paymentStatus })),
    state.courts.map((c) => c.format),
    rules,
    undefined,
    predictedIds(state.preview, state.courts.map((c) => c.format)),
  );
  const noGroup = next?.status === "no_group" ? next : null;
  // A summary, not the line: the group the server calls next (the Queue tab keeps queue order).
  const nextGroup = lineup.ready.filter((p) => p.next);

  // Games on screen when it opened; any other game started since, and its card is highlighted once.
  const [initialGames] = useState(() => new Set(state.courts.flatMap((c) => (c.game ? [c.game.id] : []))));

  return (
    // D39: two columns of court cards on desktop (the wide content area).
    <div className="flex flex-col gap-2.5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4">
      {state.courts.map((court) => (
        <CourtCard
          key={`${court.id}:${court.game?.id ?? "empty"}:${court.game?.players.map((p) => p.id).sort().join(",") ?? ""}`}
          fresh={Boolean(court.game && !initialGames.has(court.game.id))}
          court={court}
          rotation={rotation}
          eligibleCount={state.eligibleCount}
          now={now}
          busy={busy}
          waiting={waitingCourts.has(court.id)}
          preview={courtPreview(state.preview, court)}
          onCall={(courtId) => void act("call_next", { courtId }, t.live.outboxCall(courtById.get(courtId)?.label ?? "court"))}
          onCallMixed={(courtId) => void act("call_mixed", { courtId }, t.live.outboxCallMixed(courtById.get(courtId)?.label ?? "court"))}
          onNeedMore={(needed) => showError(t.live.needMoreMessage(needed))}
          onFinish={(courtId, gameId, winners) =>
            void act("finish_game", { courtId, gameId, winnerIds: winners, lineup: court.game?.players.map((player) => player.id) ?? null }, t.live.outboxFinish(court.game?.number ?? "?", court.label))
          }
          onNotHere={(playerId) => {
            if (!court.game) return;
            changedCourt.current = court.id;
            void runOnline(() => openPlayControlAction(sessionId, crypto.randomUUID(), "not_here",
              { courtId: court.id, gameId: court.game?.id, lineup: court.game?.players.map((p) => p.id), playerId }), t.live.op1NeedsSignal).then((ok) => {
                if (!ok) changedCourt.current = null;
              });
          }}
          onReplace={(playerId, name) => {
            if (!online) { showError(t.live.op1NeedsSignal); return; }
            setReplacement({ courtId: court.id, gameId: court.game?.id, playerId, name,
              lineup: (court.game?.players ?? court.staying).map((p) => p.id) });
          }}
          onSwap={(courtId, playerId) => void act("swap_not_ready", { courtId, playerId }, t.live.outboxSwap(nameOf(playerId), court.label))}
          onSwapSides={(courtId, playerId, otherId) =>
            // Not queued: a resend would swap them back. Needs signal (like Undo).
            void runOnline(() => swapSidesAction(sessionId, courtId, playerId, otherId))
          }
          onSendToLine={(courtId, playerId) => void act("sit_out", { courtId, playerId }, t.live.outboxSitOut(nameOf(playerId)))}
          onSetFormat={(courtId, format) =>
            void act("set_court_format", { courtId, format }, t.live.outboxFormat(courtFormatLabel(format, t), court.label))
          }
        />
      ))}
      {replacement && <ReplacementSheet target={replacement} queue={state.queue} rules={rules} onClose={() => setReplacement(null)} />}
      <p className="flex flex-wrap items-baseline gap-x-2.5 px-1.5 pt-1 text-footnote lg:col-span-2">
        <span className="text-muted">{t.live.upNext}</span>
        <span className="font-medium">
          {nextGroup.length > 0
            ? chipLabels(nextGroup.map((p) => p.name)).join(", ") + explainBand(t, next)
            : noGroup
              ? noGroupText(t, noGroup)
              : t.live.nobodyWaiting}
        </span>
      </p>
    </div>
  );
}

/** " · levels 2–4" after the Up next names (Mixed / Same level). */
function explainBand(t: Dictionary, preview: FormatPreview | null): string {
  const band = preview ? bandText(t, preview.lo, preview.hi) : null;
  return band ? ` · ${band}` : "";
}
