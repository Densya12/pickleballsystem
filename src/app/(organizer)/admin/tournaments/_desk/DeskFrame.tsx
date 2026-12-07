"use client";

import { useEffect, type ReactNode } from "react";
import { TabBar, type TabItem } from "@/components/nav/TabBar";
import { FloatingToast } from "@/components/session/FloatingToast";
import { useSidebarEvent } from "@/components/shell/SidebarContext";
import { BackLink, Notice, PageShell } from "@/components/ui";
import { GearIcon, GridIcon, ListIcon, UsersIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import type { DeskState } from "@/lib/tournament/desk";
import { tournamentStage } from "@/lib/tournament/stage";
import { useDesk, useDeskMessage } from "./DeskContext";
import { SyncChip } from "./SyncChip";

export type DeskTab = "courts" | "arrivals" | "standings" | "setup";

/** T7 (D46, PD-1): Courts · Arrivals · Standings · Setup, as routes (Back, reload and links work). */
export function DeskTabBar({ id, current }: { id: string; current: DeskTab }) {
  const f = useT().tournamentFlow;
  const base = `/admin/tournaments/${id}`;
  const items: TabItem[] = [
    { key: "courts", label: f.tabs.courts, href: `${base}/desk`, icon: <GridIcon /> },
    { key: "arrivals", label: f.tabs.arrivals, href: `${base}/desk/arrivals`, icon: <UsersIcon /> },
    { key: "standings", label: f.tabs.standings, href: `${base}/standings`, icon: <ListIcon /> },
    { key: "setup", label: f.tabs.setup, href: `${base}/setup`, icon: <GearIcon /> },
  ];
  return <TabBar label={f.deskMenu} current={current} items={items} width="w-[78px] min-[390px]:w-[84px]" />;
}

/** The stage chip's words for a desk snapshot (the sidebar's event block). */
export function useStageLabel(state: DeskState | null): string | null {
  const f = useT().tournamentFlow;
  if (!state) return null;
  const stage = tournamentStage({
    status: "drawn",
    teamCount: state.teams.length,
    rulesConfirmed: state.confirmed,
    advancementConfirmed: state.advancement_confirmed,
    fixtures: state.fixtures,
  });
  return f.chip[stage.step];
}

/** Registers the event with the desktop sidebar. */
export function DeskSidebar() {
  const { state, archived } = useDesk();
  const t = useT();
  const stage = useStageLabel(state);
  const stageLabel = archived ? t.tournament.management.tabs.archived : stage;
  useSidebarEvent(state && stageLabel ? { id: state.id, name: state.name, stageLabel } : null);
  return null;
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
 * Every desk tab: "‹ {event}" and the sync chip in the sticky top bar, the
 * tab's title, and the tab bar (the sidebar's event block on desktop).
 */
export function DeskFrame({ tab, children }: { tab: DeskTab; children: ReactNode }) {
  const t = useT();
  const { state, online, items, archived } = useDesk();
  if (!state) {
    return (
      <PageShell title={t.tournamentDesk.title}>
        <Notice kind="error">{t.tournamentDesk.unavailable}</Notice>
      </PageShell>
    );
  }
  return (
    <PageShell
      title={t.tournamentFlow.tabs[tab]}
      width="wide"
      top={
        <>
          <BackLink href={`/admin/tournaments/${state.id}`} label={state.name} />
          <SyncChip online={online} items={items} />
        </>
      }
      tabBar={<DeskTabBar id={state.id} current={tab} />}
    >
      {archived && <div className="mb-4"><Notice kind="info">{t.tournament.management.readOnly}</Notice></div>}
      {children}
      <ActionErrorToast />
    </PageShell>
  );
}
