import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { en } from "@/lib/i18n/dictionary";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import type { AdvancementState } from "@/lib/tournament/advancement/types";
import { StandingsSubPage } from "../../../../_standings/StandingsSubPage";
import { KnockoutFlow, type KnockoutStep } from "../../../../_standings/KnockoutFlow";
import { StandingsSkeleton } from "../../../../_standings/Skeleton";

/** T7 step 12 (PD-11): Confirm knockout, steps 1–3 as ?step=. */
export const metadata: Metadata = { title: en.tournamentStandings.knockoutTitle };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string }> };
export default function Page(props: Props) {
  return (
    <StandingsSubPage titleKey="knockoutTitle">
      <Suspense fallback={<StandingsSkeleton />}><Content {...props} /></Suspense>
    </StandingsSubPage>
  );
}
async function Content({ params, searchParams }: Props) {
  const [{ id }, { step }, db] = await Promise.all([params, searchParams, requireTournamentAdmin()]);
  const { data, error } = await db.rpc("admin_tournament_advancement", { p_id: id });
  if (error || !data) notFound();
  const n = Number(step);
  return <KnockoutFlow initial={data as unknown as AdvancementState} step={(n === 2 || n === 3 ? n : 1) as KnockoutStep} />;
}
