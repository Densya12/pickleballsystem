"use client";

import { useEffect, type ReactNode } from "react";
import { TabBar, type TabItem } from "@/components/nav/TabBar";
import { FloatingToast } from "@/components/session/FloatingToast";
import { Notice, PageShell, StatusChip } from "@/components/ui";
import { EventIcon } from "@/components/nav/EventIcon";
import { useT } from "@/lib/i18n/client";
import { courtNumbers, courtStatus, matchOnCourt, suggestions, waitingToPlay } from "@/lib/tournament/courts";
import { useDesk, useDeskMessage } from "./DeskContext";
import { SyncChip } from "./SyncChip";

export type DeskTab = "courts" | "arrivals" | "standings" | "setup";

/** D48: five event links share a fixed bar across Overview and the four desk routes. */
export function DeskTabBar({ id, current }: { id: string; current: DeskTab | "overview" }) {
  const f = useT().tournamentFlow;
  const base = `/admin/tournaments/${id}`;
  const items: TabItem[] = [
    { key: "overview", label: f.tabs.overview, href: base, icon: <EventIcon destination="overview" /> },
    { key: "courts", label: f.tabs.courts, href: `${base}/desk`, icon: <EventIcon destination="courts" /> },
    { key: "arrivals", label: f.tabs.arrivals, href: `${base}/desk/arrivals`, icon: <EventIcon destination="arrivals" /> },
    { key: "standings", label: f.tabs.standings, href: `${base}/standings`, icon: <EventIcon destination="standings" /> },
    { key: "setup", label: f.tabs.setup, href: `${base}/setup`, icon: <EventIcon destination="setup" /> },
  ];
  return <TabBar label={f.deskMenu} current={current} items={items} fluid />;
}

const ACTION_ERROR_MS = 6_000;

/** A failed one-tap action (arrival, call, cancel), over the tab bar where the eyes are. */
function ActionErrorToast() {
  const { actionError, clearActionError } = useDesk();
  const message = useDeskMessage();
  useEffect(() => {
    if (!actionError) return;
    const timer = window.setTimeout(clearActionError, ACTION_ERROR_MS);
    return () => window.clearTimeout(timer);
  }, [actionError, clearActionError]);
  return (
    <FloatingToast kind="desk-error" aboveTabBar className="pointer-events-none">
      {actionError && (
        <Notice kind="error" className="shadow-float">
          {message(actionError.code)}
        </Notice>
      )}
    </FloatingToast>
  );
}

/**
 * The sticky sync status and event navigation shared by the desk tabs.
 */
export function DeskFrame({ tab, children, subtitle: caption, standingsStatus }: {
  tab: DeskTab;
  children: ReactNode;
  subtitle?: string;
  standingsStatus?: "live" | "finished" | "ready";
}) {
  const t = useT();
  const { state, online, items, archived } = useDesk();
  if (!state) {
    return (
      <PageShell title={t.tournamentDesk.title}>
        <Notice kind="error">{t.tournamentDesk.unavailable}</Notice>
      </PageShell>
    );
  }
  const states = tab === "courts" ? courtNumbers(state).map((court) => courtStatus(matchOnCourt(state, court))) : [];
  const count = (kind: typeof states[number]) => states.filter((value) => value === kind).length;
  const c = t.tournamentCourts;
  const subtitle = tab === "courts" ? <>
    <span className="lg:hidden">{c.courtCounts(count("playing"), count("called"), count("free"))}</span>
    <span className="hidden lg:inline">{c.compact.counts(count("playing"), states.length, waitingToPlay(state, archived ? [] : suggestions(state).values()).length)}</span>
  </> : caption;
  return (
    <PageShell
      title={t.tournamentFlow.tabs[tab]}
      subtitle={subtitle && <span aria-live="polite">{subtitle}</span>}
      width="wide"
      topInHeader
      top={
        tab === "standings" && standingsStatus && !archived && online && items.length === 0
          ? <StatusChip kind={standingsStatus} className="ml-auto" />
          : <SyncChip online={online} items={items} className="ml-auto" savedLabel={tab === "courts" ? t.tournamentCourts.allSaved : undefined} />
      }
      tabBar={<DeskTabBar id={state.id} current={tab} />}
    >
      {archived && <div className="mb-4"><Notice kind="info">{t.tournament.management.readOnly}</Notice></div>}
      {children}
      <ActionErrorToast />
    </PageShell>
  );
}
