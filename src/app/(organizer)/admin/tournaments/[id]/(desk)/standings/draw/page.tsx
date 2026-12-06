import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { en } from "@/lib/i18n/dictionary";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import type { AdvancementState } from "@/lib/tournament/advancement/types";
import { RoundDrawFlow } from "../../../../_standings/RoundDrawFlow";
import { StandingsSubPage } from "../../../../_standings/StandingsSubPage";
import { StandingsSkeleton } from "../../../../_standings/Skeleton";

/** T8 batch 3 (draft D47, RD-10 to RD-12): Standings › draw the next knockout round (draw each round). */
export const metadata: Metadata = { title: en.tournamentStandings.drawTitle };
type Props = { params: Promise<{ id: string }> };
export default function Page(props: Props) {
  return (
    <StandingsSubPage titleKey="drawTitle">
      <Suspense fallback={<StandingsSkeleton />}><Content {...props} /></Suspense>
    </StandingsSubPage>
  );
}
async function Content({ params }: Props) {
  const [{ id }, db] = await Promise.all([params, requireTournamentAdmin()]);
  const { data, error } = await db.rpc("admin_tournament_advancement", { p_id: id });
  if (error || !data) notFound();
  return <RoundDrawFlow initial={data as unknown as AdvancementState} />;
}
