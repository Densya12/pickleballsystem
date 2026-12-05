import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { en } from "@/lib/i18n/dictionary";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import type { AdvancementState } from "@/lib/tournament/advancement/types";
import { ExceptionsScreen } from "../../../../_standings/ExceptionsScreen";
import { StandingsSubPage } from "../../../../_standings/StandingsSubPage";
import { StandingsSkeleton } from "../../../../_standings/Skeleton";

/** T7 step 12: withdrawals, retirements, forfeits, tie order, replacements and the decisions log. */
export const metadata: Metadata = { title: en.tournamentStandings.exceptionsTitle };
type Props = { params: Promise<{ id: string }> };
export default function Page(props: Props) {
  return (
    <StandingsSubPage titleKey="exceptionsTitle">
      <Suspense fallback={<StandingsSkeleton />}><Content {...props} /></Suspense>
    </StandingsSubPage>
  );
}
async function Content({ params }: Props) {
  const [{ id }, db] = await Promise.all([params, requireTournamentAdmin()]);
  const [{ data, error }, { data: draw }] = await Promise.all([
    db.rpc("admin_tournament_advancement", { p_id: id }),
    db.rpc("admin_get_tournament_state", { p_id: id }),
  ]);
  if (error || !data) notFound();
  const q = (draw?.[0]?.draw as { qualifiers_per_pool: number } | null)?.qualifiers_per_pool ?? 1;
  return <ExceptionsScreen initial={data as unknown as AdvancementState} qualifiersPerPool={q} />;
}
