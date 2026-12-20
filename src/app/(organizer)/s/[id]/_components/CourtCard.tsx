"use client";

import { useState } from "react";
import { chipLabels, MiniCourt } from "@/components/court/MiniCourt";
import { BottomSheet, Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import type { LiveCourt } from "@/lib/queue/data";
import { sideOf } from "@/lib/queue/winners";
import { minutesSince } from "@/lib/session/time";
import { courtFormatLabel, courtSize } from "@/lib/session/validation";
import { bandText, noGroupText, readyToCall, type FormatPreview } from "@/lib/queue/preview";
import { WinnerPicker } from "./WinnerPicker";

type Format = "doubles" | "singles";

type Props = {
  court: LiveCourt;
  rotation: string;
  eligibleCount: number;
  now: number;
  busy: boolean;
  /** An action for this court is waiting for signal (NF10). */
  waiting?: boolean;
  onCall: (courtId: string) => void;
  /** "Need N more": the button stays tappable and explains. */
  onNeedMore: (needed: number) => void;
  /** D25: the server's preview for this court (its format's, or with staying winners its own: D26). */
  preview?: FormatPreview | null;
  onCallMixed?: (courtId: string) => void;
  onFinish: (courtId: string, gameId: string, winnerIds: string[] | null) => void;
  /** BR19: replace a player who said they aren't ready. */
  onSwap: (courtId: string, playerId: string) => void;
  onNotHere?: (playerId: string) => void;
  onReplace?: (playerId: string, name: string) => void;
  /** D25: move a player to the other side (swap with a player there). */
  onSwapSides: (courtId: string, playerId: string, otherId: string) => void;
  /** D26 follow-up: send a staying winner to the line (they sit out the next game). */
  onSendToLine?: (courtId: string, playerId: string) => void;
  /** Doubles <-> singles while the court is empty. */
  onSetFormat: (courtId: string, format: Format) => void;
  /** A game that started after the screen opened: highlight the card briefly. */
  fresh?: boolean;
};

/**
 * One court (D19): a mini court with the players' names in their service
 * boxes, the minutes since the game started, and the court's actions.
 */
export function CourtCard({ court, rotation, eligibleCount, now, busy: actionBusy, waiting = false, onCall, onNeedMore, preview, onCallMixed, onFinish, onSwap, onNotHere, onReplace, onSwapSides, onSendToLine, onSetFormat, fresh = false }: Props) {
  const t = useT();
  // The card is keyed by game, so this runs once per new game (cleared when the 1 s highlight ends).
  const [highlight, setHighlight] = useState(fresh);
  const [picking, setPicking] = useState(false);
  const [managing, setManaging] = useState(false);
  const [confirmFormat, setConfirmFormat] = useState(false);
  // D25 team swap: the first chip tapped; the next tap on the other side swaps them.
  const [swapFrom, setSwapFrom] = useState<string | null>(null);
  // A staying chip tapped: "Send to line?" (D26 follow-up).
  const [stayerId, setStayerId] = useState<string | null>(null);
  const busy = actionBusy || waiting;
  const game = court.game;
  const headingId = `court-${court.id}`;
  const size = courtSize(court.format);
  const formatLabel = courtFormatLabel(court.format, t);
  const otherFormat: Format = court.format === "singles" ? "doubles" : "singles";
  const otherLabel = courtFormatLabel(otherFormat, t);
  const notReady = game?.players.filter((p) => p.notReady) ?? [];
  // D26 Wait for me: winners staying on the empty court; Call fills the other side.
  const staying = game ? [] : court.staying;
  // The server says the staying winners go back in line at Call (D23, D25 g): Call takes a full group.
  const released = staying.length > 0 && preview?.release === true;
  const callSize = released ? size : size - staying.length;
  const waitingCourt = !game && (staying.length > 0 || court.waitingSince !== null);
  const nextGroup = waitingCourt && preview?.status === "ok" && preview.group.length > 0 ? preview : null;
  const ready = !game && readyToCall(court.waitingSince, preview ?? null, now);
  const stayer = staying.find((p) => p.id === stayerId) ?? null;

  return (
    <section
      aria-labelledby={headingId}
      data-new-game={highlight || undefined}
      data-ready-to-call={ready || undefined}
      onAnimationEnd={() => setHighlight(false)}
      className={cn(
        "flex flex-col gap-2.5 rounded-card bg-surface p-3.5",
        highlight && "court-new-game",
        // D26: a gentle, silent nudge (a word too, not color alone).
        ready && "bg-accent-faint shadow-[0_0_0_2px_var(--background-color-accent)]",
      )}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={headingId} tabIndex={-1} className="text-headline font-semibold">
          {court.label}
        </h2>
        <span className="flex items-center gap-2 text-footnote text-muted">
          {ready && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-footnote font-semibold text-on-accent" data-testid="ready-to-call">
              {t.live.readyToCall}
            </span>
          )}
          {staying.length > 0
            ? `${formatLabel} · ${t.live.waitingForCall}`
            : t.live.courtMeta(formatLabel, game ? { number: game.number, minutes: minutesSince(game.startedAt, now) } : null)}
        </span>
      </div>

      <MiniCourt
        format={court.format}
        players={
          game
            ? game.players.map((p) => ({ id: p.id, name: p.name, notReady: p.notReady }))
            : staying.map((p) => ({ id: p.id, name: p.name, tag: t.live.staying }))
        }
        swap={
          game && game.format === "doubles" && !busy && !picking
            ? {
                selectedId: swapFrom,
                label: (name, index) => t.live.chipSwap(name, sideOf(index, game.format) === 0 ? t.live.leftSide : t.live.rightSide),
                onTap: (playerId) => {
                  const ids = game.players.map((p) => p.id);
                  const from = swapFrom === null ? -1 : ids.indexOf(swapFrom);
                  const to = ids.indexOf(playerId);
                  if (from < 0 || from === to) {
                    setSwapFrom(from === to ? null : playerId);
                  } else if (sideOf(from, game.format) === sideOf(to, game.format)) {
                    setSwapFrom(playerId);
                  } else {
                    setSwapFrom(null);
                    onSwapSides(court.id, ids[from], playerId);
                  }
                },
              }
            : !game && staying.length > 0 && onSendToLine && !busy
              ? {
                  selectedId: stayerId,
                  label: (name) => t.live.stayingChip(name),
                  onTap: (playerId) => setStayerId(stayerId === playerId ? null : playerId),
                }
              : undefined
        }
      />
      {/* Shown while choosing, so the card keeps its height (and its skeleton's) otherwise. */}
      <p className="sr-only" aria-live="polite">
        {swapFrom && game ? t.live.swapWith(game.players.find((p) => p.id === swapFrom)?.name ?? "") : ""}
      </p>
      {swapFrom && game && (
        <p className="text-footnote text-muted" aria-hidden="true">
          {t.live.swapWith(game.players.find((p) => p.id === swapFrom)?.name ?? "")}
        </p>
      )}
      {game ? (
        <ul className="sr-only" aria-label={t.live.playingOn(court.label)}>
          {game.players.map((player) => (
            <li key={player.id}>{player.notReady ? `${player.name}, ${t.status.notReady}` : player.name}</li>
          ))}
        </ul>
      ) : staying.length > 0 ? (
        <ul className="sr-only" aria-label={t.live.playingOn(court.label)}>
          {staying.map((player) => (
            <li key={player.id}>{`${player.name}, ${t.live.staying}`}</li>
          ))}
        </ul>
      ) : (
        <p className="sr-only">{t.live.empty}</p>
      )}
      {!game && (staying.length > 0 || nextGroup) && (
        // D26: who stays on, and who Call would add (the same selection as the call).
        <p className="text-footnote text-secondary" data-testid="court-next">
          {[
            staying.length > 0
              ? (released ? t.live.stayersOff : t.live.stayingOn)(chipLabels(staying.map((p) => p.name)))
              : null,
            nextGroup
              ? t.live.nextOnCourt(nextGroup.group.map((p) => p.name).join(", ")) +
                (bandText(t, nextGroup.lo, nextGroup.hi) ? ` · ${bandText(t, nextGroup.lo, nextGroup.hi)}` : "")
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}

      {waiting && <p className="rounded-control bg-info px-3 py-2 text-footnote font-medium">{t.live.waitingForSignal(1).replace(/\s*\(\d+\)$/, "")}</p>}

      {game ? (
        picking ? (
          <WinnerPicker
            players={game.players}
            format={game.format}
            allowSkip={rotation !== "winners_stay"}
            busy={busy}
            onPick={(winners) => {
              setPicking(false);
              onFinish(court.id, game.id, winners);
            }}
            onCancel={() => setPicking(false)}
          />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-col items-start">
              {notReady.map((player) => (
                <button
                  key={player.id}
                  type="button"
                  disabled={busy}
                  onClick={() => onSwap(court.id, player.id)}
                  className="touch-target min-h-10 text-left text-footnote font-medium text-warn disabled:opacity-50"
                >
                  {t.live.notReadySwap(player.name.split(/\s+/)[0] ?? player.name)}
                </button>
              ))}
              {onReplace && <Button variant="ghost" size="pill" disabled={busy} onClick={() => setManaging(true)}>{t.live.op1Manage}</Button>}
            </div>
            <Button
              variant="lime"
              size="pill"
              className="ml-auto px-[22px]"
              aria-label={t.live.doneOn(court.label)}
              disabled={busy}
              onClick={() => {
                // D25: "Who won?" after every game (Skip outside Winners stay).
                setSwapFrom(null);
                setPicking(true);
              }}
            >
              {t.live.done}
            </Button>
          </div>
        )
      ) : stayer && onSendToLine ? (
        <div role="group" aria-label={t.live.sendToLineQuestion(stayer.name)} className="flex flex-col gap-2 rounded-control bg-info p-3">
          <p className="text-footnote font-medium">{t.live.sendToLineQuestion(stayer.name)}</p>
          <div className="flex gap-2">
            <Button variant="ghost" size="pill" className="flex-1" disabled={busy} onClick={() => setStayerId(null)}>
              {t.common.cancel}
            </Button>
            <Button
              size="pill"
              className="flex-1"
              disabled={busy}
              onClick={() => {
                setStayerId(null);
                onSendToLine(court.id, stayer.id);
              }}
            >
              {t.live.sendToLine}
            </Button>
          </div>
        </div>
      ) : confirmFormat ? (
        <div role="group" aria-label={t.live.makeFormatQuestion(court.label, otherLabel)} className="flex flex-col gap-2 rounded-control bg-info p-3">
          <p className="text-footnote font-medium">{t.live.makeFormatQuestion(court.label, otherLabel)}</p>
          <div className="flex gap-2">
            <Button variant="ghost" size="pill" className="flex-1" disabled={busy} onClick={() => setConfirmFormat(false)}>
              {t.common.cancel}
            </Button>
            <Button
              size="pill"
              className="flex-1"
              disabled={busy}
              onClick={() => {
                setConfirmFormat(false);
                onSetFormat(court.id, otherFormat);
              }}
            >
              {t.live.yesMake(otherLabel)}
            </Button>
          </div>
        </div>
      ) : (
        // Phase R: wraps when both don't fit (e.g. Taglish at 320 px); the call stays on the right.
        <div className="flex flex-wrap items-center justify-between gap-2">
          {staying.length === 0 ? (
            <Button variant="ghost" size="sm" className="-ml-2 font-medium" disabled={busy} onClick={() => setConfirmFormat(true)}>
              {t.live.makeFormat(otherLabel)}
            </Button>
          ) : (
            <span />
          )}
          {eligibleCount >= callSize && preview?.status === "no_group" && onCallMixed ? (
            // D25 (f): no group fits the levels; the organizer can play queue order once.
            <div className="ml-auto flex flex-col items-end gap-1">
              <p className="text-footnote text-warn" data-no-level-group="">
                {noGroupText(t, preview)}
              </p>
              <Button variant="lime" size="pill" disabled={busy} aria-label={t.live.callMixedOn(court.label)} onClick={() => onCallMixed(court.id)}>
                {t.live.callMixed}
              </Button>
            </div>
          ) : eligibleCount >= callSize ? (
            <Button
              variant="lime"
              size="pill"
              className="ml-auto"
              disabled={busy}
              aria-label={staying.length > 0 && !released ? `${t.live.callFill(callSize)} · ${court.label}` : undefined}
              onClick={() => onCall(court.id)}
            >
              {staying.length > 0 && !released ? t.live.callFill(callSize) : t.live.callNext(size)}
            </Button>
          ) : (
            <Button variant="outline" size="pill" className="ml-auto text-muted" disabled={busy} onClick={() => onNeedMore(callSize - eligibleCount)}>
              {t.live.needMore(callSize - eligibleCount)}
            </Button>
          )}
        </div>
      )}
      {!game && staying.length > 0 && onReplace && (
        <Button size="pill" variant="ghost" className="self-start" disabled={busy}
          onClick={() => setManaging(true)}>{t.live.op1Manage}</Button>
      )}
      {managing && onReplace && (
        <BottomSheet open title={t.live.op1Manage} subtitle={court.label} onClose={() => setManaging(false)}>
          {game && onNotHere && <p className="text-footnote text-secondary">{t.live.op1BeforeRally}</p>}
          {(game?.players ?? staying).map((player) => (
            <div key={player.id} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span className="max-w-full text-footnote font-medium [overflow-wrap:anywhere]">{player.name}</span>
              <div className="flex max-w-full flex-wrap items-center gap-1">
                {game && onNotHere && <Button size="md" variant="ghost" disabled={busy}
                  aria-label={t.live.op1AbsentName(player.name)} onClick={() => {
                    setManaging(false);
                    onNotHere(player.id);
                  }}>{t.live.op1NotHere}</Button>}
                <Button size="md" variant="ghost" disabled={busy} aria-label={t.live.op1ReplaceName(player.name)}
                  onClick={() => {
                    setManaging(false);
                    onReplace(player.id, player.name);
                  }}>{t.live.op1Replace}</Button>
              </div>
            </div>
          ))}
        </BottomSheet>
      )}
    </section>
  );
}
