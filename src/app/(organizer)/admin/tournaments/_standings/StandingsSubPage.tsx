"use client";

import type { ReactNode } from "react";
import { BackLink, PageShell } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { useDesk } from "../_desk/DeskContext";
import { SyncChip } from "../_desk/SyncChip";

/** A Standings sub-page: "‹ Standings" and the sync chip, its title, no tab bar (Confirm sits at the bottom). */
export function StandingsSubPage({ titleKey, children }: { titleKey: "knockoutTitle" | "exceptionsTitle" | "drawTitle"; children: ReactNode }) {
  const t = useT();
  const { state, online, items } = useDesk();
  if (!state) return null;
  return (
    <PageShell
      title={t.tournamentStandings[titleKey]}
      top={<><BackLink href={`/admin/tournaments/${state.id}/standings`} label={t.tournamentFlow.tabs.standings} /><SyncChip online={online} items={items} /></>}
    >
      {children}
    </PageShell>
  );
}
