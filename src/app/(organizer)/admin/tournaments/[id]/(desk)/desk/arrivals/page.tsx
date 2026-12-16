import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Skeleton, SkeletonLine, SkeletonRegion } from "@/components/ui";
import { en } from "@/lib/i18n/dictionary";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import type { SavedDraw } from "@/lib/tournament/draw";
import type { RosterTeam } from "@/lib/tournament/roster";
import { ArrivalsPanel, type RosterInfo } from "../../../../_desk/ArrivalsPanel";
import { DeskFrame } from "../../../../_desk/DeskFrame";

/**
 * T7 step 10: Desk › Arrivals. Players and pools don't change after the draw,
 * so they are read once here; who is here comes from the live desk (2 s).
 */
export const metadata: Metadata = { title: en.tournamentFlow.tabs.arrivals };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ team?: string | string[] }> };

export default function Page({ params, searchParams }: Props) {
  return (
    <DeskFrame tab="arrivals">
      <Suspense fallback={<SkeletonRegion className="flex flex-col gap-4"><Skeleton height={48} className="w-full" /><SkeletonLine width="40%" /><Skeleton height={240} className="w-full" /></SkeletonRegion>}>
        <Roster params={params} searchParams={searchParams} />
      </Suspense>
    </DeskFrame>
  );
}

async function Roster({ params, searchParams }: Props) {
  const [db, { id }, { team }] = await Promise.all([requireTournamentAdmin(), params, searchParams]);
  const { data, error } = await db.rpc("admin_get_tournament_state", { p_id: id });
  const event = data?.[0];
  if (error || !event) notFound();
  const pools = (event.draw as SavedDraw | null)?.pools ?? [];
  const roster: RosterInfo[] = (event.teams as RosterTeam[]).map((team) => ({
    id: team.id,
    players: team.players,
    pool: pools.find((p) => p.team_ids.includes(team.id))?.number ?? null,
  }));
  const selected = roster.find((entry) => entry.id === team)?.id;
  return <ArrivalsPanel key={selected ?? "all"} roster={roster} selected={selected} />;
}
