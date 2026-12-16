"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { BackLink, PageShell } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { forfeitQuery } from "@/lib/tournament/advancement/decisions";
import { useDesk } from "../_desk/DeskContext";
import { SyncChip } from "../_desk/SyncChip";
import { backFor, knockoutFrom } from "./knockoutBack";

/** A Standings sub-page: "‹ Standings" (or where it was opened from) and the sync chip, its title, no tab bar. */
export function StandingsSubPage({ titleKey, children }: { titleKey: "knockoutTitle" | "exceptionsTitle" | "drawTitle"; children: ReactNode }) {
  const t = useT();
  const { state, online, items } = useDesk();
  const query = useSearchParams();
  const from = knockoutFrom(query.get("from"));
  if (!state) return null;
  const team = query.get("team");
  const match = query.get("match");
  const back = backFor(from, state.id, t, from === "exceptions" && team && match ? forfeitQuery({ team, match }) : "");
  return (
    <PageShell
      title={t.tournamentStandings[titleKey]}
      top={<><BackLink href={back.href} label={back.label} /><SyncChip online={online} items={items} /></>}
    >
      {children}
    </PageShell>
  );
}
