"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useLocale, useT } from "@/lib/i18n/client";
import type { Dictionary } from "@/lib/i18n/dictionary";
import type { LiveCourt } from "@/lib/queue/data";
import type { SyncStatus } from "@/lib/realtime/useSessionSync";
import {
  AnnouncementQueue,
  announcementText,
  createSpeaker,
  readTagatawagEnabled,
  subscribeTagatawagEnabled,
  writeTagatawagEnabled,
} from "@/lib/tagatawag/announce";
import { takeNewCalls, type CourtCall } from "@/lib/tagatawag/newCalls";

const noSubscribe = () => () => {};
const hasSpeech = () => typeof window.speechSynthesis !== "undefined" && typeof window.SpeechSynthesisUtterance !== "undefined";

/** After a reconnect, the refetch brings games that started meanwhile: absorb them silently. */
const RECONNECT_QUIET_MS = 5_000;

/**
 * Tagatawag (D17): reads each new call aloud while a session tab is open,
 * in the device's language (D20).
 * New games come from any source (call_next, the call after finish_game,
 * swap_not_ready, another organizer's phone), because they are detected in the
 * Live data, not in the actions.
 */
export function useTagatawag(courts: readonly LiveCourt[], sync: SyncStatus) {
  const t = useT();
  const locale = useLocale();
  const supported = useSyncExternalStore(noSubscribe, hasSpeech, () => false);
  const enabled = useSyncExternalStore(subscribeTagatawagEnabled, readTagatawagEnabled, () => true);

  const queue = useRef<AnnouncementQueue | null>(null);
  const queueLocale = useRef(locale);
  const seen = useRef<Set<string> | null>(null);
  const currentSpeech = useRef(new Map<string, string>());
  const quietUntil = useRef(0);
  const lastSync = useRef<SyncStatus>(sync);

  // Speech needs a user gesture first: unlock on the organizer's first tap on Live.
  useEffect(() => {
    if (!supported) return;
    const unlock = () => {
      try {
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(""));
      } catch {
        // Not available after all: nothing is read aloud.
      }
      window.removeEventListener("pointerdown", unlock);
    };
    window.addEventListener("pointerdown", unlock);
    return () => window.removeEventListener("pointerdown", unlock);
  }, [supported]);

  // Hidden (another page) or closed: forget what was seen, so coming back only remembers.
  useEffect(() => () => {
    seen.current = null;
  }, []);

  useEffect(() => {
    if (lastSync.current === "lost" && sync === "connected") quietUntil.current = Date.now() + RECONNECT_QUIET_MS;
    lastSync.current = sync;
  }, [sync]);

  useEffect(() => {
    const quietGames = courts.flatMap((court) => court.game?.quietCall ? [court.game.id] : []);
    const calls = courtCalls(courts, t);
    currentSpeech.current = new Map(calls.map((call) => [call.key, call.text]));
    if (seen.current) {
      for (const key of seen.current) {
        if (quietGames.some((id) => key.startsWith(`${id}:`))) seen.current.delete(key);
      }
    }
    if (seen.current === null) {
      seen.current = new Set(calls.map((c) => c.key));
      return;
    }
    // Remembered even while off, so turning it back on doesn't replay them.
    const fresh = takeNewCalls(seen.current, calls);
    if (fresh.length === 0 || !supported || !enabled || Date.now() < quietUntil.current) return;
    // A new queue when the language changes, so the voice follows it.
    if (!queue.current || queueLocale.current !== locale) {
      const speak = createSpeaker(window.speechSynthesis, window.SpeechSynthesisUtterance, locale);
      queue.current = new AnnouncementQueue((key, done) => {
        const text = currentSpeech.current.get(key);
        if (text) speak(text, done);
        else done();
      });
      queueLocale.current = locale;
    }
    for (const call of fresh) queue.current.enqueue(call.key);
    // A language switch re-runs this, but calls are keyed by game and players, so nothing is re-announced.
  }, [courts, supported, enabled, locale, t]);

  function setEnabled(next: boolean) {
    writeTagatawagEnabled(next);
    if (!next) {
      queue.current?.clear();
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  return { supported, enabled, setEnabled };
}

function courtCalls(courts: readonly LiveCourt[], t: Dictionary): CourtCall[] {
  return courts.flatMap((court) =>
    court.game && !court.game.quietCall
      ? [
          {
            key: `${court.game.id}:${court.game.players.map((p) => p.id).join(",")}`,
            courtNumber: court.number,
            text: announcementText(court.label, court.game.players.map((p) => p.name), t),
          },
        ]
      : [],
  );
}
