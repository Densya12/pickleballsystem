import { Suspense, type ReactNode } from "react";
import { SidebarEvent } from "@/components/shell/SidebarContext";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import { getT } from "@/lib/i18n/server";
import { readEventSummary } from "../event-data";

type Params = Promise<{ id: string }>;

export default function EventLayout({ params, children }: { params: Params; children: ReactNode }) {
  return <>
    <Suspense><EventSidebarRegistration params={params} /></Suspense>
    {children}
  </>;
}

async function EventSidebarRegistration({ params }: { params: Params }) {
  const { id } = await params;
  const [event, t] = await Promise.all([readEventSummary(id), getT()]);
  const bracket = !event.archived_at && event.phase === "live"
    ? await (await requireTournamentAdmin()).rpc("admin_list_tournaments", {}, { get: true })
      .select("bracket_slots").eq("id", id).maybeSingle()
    : null;
  const stageLabel = event.archived_at ? t.tournament.management.tabs.archived
    : event.phase === "draft" ? t.tournamentFlow.chip.teams
    : event.phase === "finished" ? t.tournamentFlow.chip.results
    : bracket?.data?.bracket_slots ? t.tournamentFlow.chip.knockout : t.tournamentFlow.chip.pool;
  return <SidebarEvent info={{ id, name: event.name, stageLabel, drawn: event.phase !== "draft" }} />;
}
