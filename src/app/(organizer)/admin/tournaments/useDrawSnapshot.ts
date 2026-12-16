"use client";

import { useCallback, useSyncExternalStore } from "react";
import { drawStorageKey, readDrawSnapshot, saveDrawSnapshot, type BowlDraw } from "@/lib/tournament/bowl-draw";

const serverSnapshot = () => undefined;
const snapshotChange = "pilaball:draw-snapshot";

export function useDrawSnapshot(id: string) {
  const key = drawStorageKey(id);
  const subscribe = useCallback((notify: () => void) => {
    function receive(event: StorageEvent) {
      if (event.key === null || event.key === key) notify();
    }
    window.addEventListener("storage", receive);
    window.addEventListener(snapshotChange, notify);
    return () => {
      window.removeEventListener("storage", receive);
      window.removeEventListener(snapshotChange, notify);
    };
  }, [key]);
  const read = useCallback(() => {
    try { return readDrawSnapshot(key, window.localStorage); } catch { return null; }
  }, [key]);
  return useSyncExternalStore(subscribe, read, serverSnapshot);
}

export function writeDrawSnapshot(id: string, revision: number, draw: BowlDraw | null) {
  try {
    const saved = saveDrawSnapshot(drawStorageKey(id), revision, draw, window.localStorage);
    if (saved) window.dispatchEvent(new Event(snapshotChange));
    return saved;
  } catch { return false; }
}
