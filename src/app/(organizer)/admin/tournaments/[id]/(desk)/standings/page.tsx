import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { en } from "@/lib/i18n/dictionary";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import type { SavedDraw } from "@/lib/tournament/draw";
import type { AdvancementState } from "@/lib/tournament/advancement/types";
import { DeskFrame } from "../../../_desk/DeskFrame";
import { StandingsScreen } from "../../../_standings/StandingsScreen";
import { StandingsSkeleton } from "../../../_standings/Skeleton";

/**
 * T7 step 12: Desk › Standings (was /advancement, which redirects here
 * keeping ?match=). A ?match= link opens that match, where Fix result lives.
 */
export const metadata: Metadata = { title: en.tournamentFlow.tabs.standings };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ match?: string; done?: string }> };
export default function Page(props: Props) {
  return (
    <DeskFrame tab="standings">
      <Suspense fallback={<StandingsSkeleton />}>
        <Content {...props} />
      </Suspense>
    </DeskFrame>
  );
}

async function Content({ params, searchParams }: Props) {
  const [{ id }, { match, done }, db] = await Promise.all([params, searchParams, requireTournamentAdmin()]);
  if (match && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(match)) redirect(`/admin/tournaments/${id}/matches/${match}`);
  const [{ data, error }, event] = await Promise.all([
    db.rpc("admin_tournament_advancement", { p_id: id }),
    db.rpc("admin_get_tournament_state", { p_id: id }),
  ]);
  const draw = event.data?.[0]?.draw as SavedDraw | null;
  const poolsOnly = draw?.pool_count === 1 && draw.qualifiers_per_pool === 1;
  if (error || !data) notFound();
  return <StandingsScreen initial={data as unknown as AdvancementState} done={done} poolsOnly={poolsOnly} />;
}
