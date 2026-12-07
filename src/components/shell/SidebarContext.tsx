"use client";

import { createContext, useContext, useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { SidebarEventInfo, SidebarSessionInfo } from "./types";

type Entry = { token: symbol; info: SidebarSessionInfo } | null;

// Two contexts: pages only need the (stable) setter, so registering never re-renders them.
const SetSession = createContext<Dispatch<SetStateAction<Entry>> | null>(null);
const SessionValue = createContext<SidebarSessionInfo | null>(null);
type EventEntry = { token: symbol; info: SidebarEventInfo } | null;
const SetEvent = createContext<Dispatch<SetStateAction<EventEntry>> | null>(null);
const EventValue = createContext<SidebarEventInfo | null>(null);

/** Wraps the organizer pages and the desktop sidebar (D39). */
export function SidebarProvider({ children }: { children: ReactNode }) {
  const [entry, setEntry] = useState<Entry>(null);
  const [event, setEvent] = useState<EventEntry>(null);
  return (
    <SetSession.Provider value={setEntry}>
      <SetEvent.Provider value={setEvent}>
        <SessionValue.Provider value={entry?.info ?? null}>
          <EventValue.Provider value={event?.info ?? null}>{children}</EventValue.Provider>
        </SessionValue.Provider>
      </SetEvent.Provider>
    </SetSession.Provider>
  );
}

/** The session the open page is about, for the sidebar's session block. */
export function useSidebarSessionValue(): SidebarSessionInfo | null {
  return useContext(SessionValue);
}

/**
 * A session page tells the sidebar which session it shows. Next keeps earlier
 * pages mounted but hidden (their effects are cleaned up), so each page only
 * removes its own entry. Without the provider (tests, other routes) it does nothing.
 */
export function useSidebarSession(info: SidebarSessionInfo | null): void {
  const set = useContext(SetSession);
  const { id, name, status, queueCount, paymentsBadge, showPayments, openSettings } = info ?? ({} as Partial<SidebarSessionInfo>);
  useEffect(() => {
    if (!set || !id || !name || !status) return;
    const token = Symbol(id);
    set({ token, info: { id, name, status, queueCount: queueCount ?? null, paymentsBadge: paymentsBadge ?? 0, showPayments: showPayments ?? false, openSettings } });
    return () => set((current) => (current?.token === token ? null : current));
  }, [set, id, name, status, queueCount, paymentsBadge, showPayments, openSettings]);
}

/** For server pages (summary, Games, Walk-in, QR): registers the session and renders nothing. */
export function SidebarSession(props: { info: SidebarSessionInfo }) {
  useSidebarSession(props.info);
  return null;
}

/** The tournament the open page is about (T7 event block). */
export function useSidebarEventValue(): SidebarEventInfo | null {
  return useContext(EventValue);
}

/** A tournament page tells the sidebar which event it shows (same rules as useSidebarSession). */
export function useSidebarEvent(info: SidebarEventInfo | null): void {
  const set = useContext(SetEvent);
  const { id, name, stageLabel, drawn } = info ?? ({} as Partial<SidebarEventInfo>);
  useEffect(() => {
    if (!set || !id || !name || !stageLabel) return;
    const token = Symbol(id);
    set({ token, info: { id, name, stageLabel, drawn: !!drawn } });
    return () => set((current) => (current?.token === token ? null : current));
  }, [set, id, name, stageLabel, drawn]);
}

/** For server pages (tournament home, board): registers the event and renders nothing. */
export function SidebarEvent(props: { info: SidebarEventInfo }) {
  useSidebarEvent(props.info);
  return null;
}
