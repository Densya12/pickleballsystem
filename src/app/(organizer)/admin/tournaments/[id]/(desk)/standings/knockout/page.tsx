import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { en } from "@/lib/i18n/dictionary";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import { forfeitQuery, forfeitSelection } from "@/lib/tournament/advancement/decisions";
import type { AdvancementState } from "@/lib/tournament/advancement/types";
import { StandingsSubPage } from "../../../../_standings/StandingsSubPage";
import { knockoutFrom } from "../../../../_standings/knockoutBack";
import { KnockoutFlow, type KnockoutStep } from "../../../../_standings/KnockoutFlow";
import { StandingsSkeleton } from "../../../../_standings/Skeleton";

/** T7 step 12 (PD-11): Confirm knockout, steps 1–3 as ?step=. */
export const metadata: Metadata = { title: en.tournamentStandings.knockoutTitle };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string; from?: string; team?: string | string[]; match?: string | string[] }> };
export default function Page(props: Props) {
  return (
    <StandingsSubPage titleKey="knockoutTitle">
      <Suspense fallback={<StandingsSkeleton />}><Content {...props} /></Suspense>
    </StandingsSubPage>
  );
}
async function Content({ params, searchParams }: Props) {
  const [{ id }, { step, from, team, match }, db] = await Promise.all([params, searchParams, requireTournamentAdmin()]);
  const [{ data, error }, { data: draw }] = await Promise.all([
    db.rpc("admin_tournament_advancement", { p_id: id }),
    db.rpc("admin_get_tournament_state", { p_id: id }),
  ]);
  if (error || !data) notFound();
  const n = Number(step);
  // T8 batch 3: "Pool winners play runners-up" needs 2 per pool (the draw's setting).
  const perPool = (draw?.[0]?.draw as { qualifiers_per_pool: number } | null)?.qualifiers_per_pool ?? null;
  const initial = data as unknown as AdvancementState;
  const forfeit = from === "exceptions" ? forfeitSelection(initial.matches, team, match) : undefined;
  return <KnockoutFlow initial={initial} step={(n === 2 || n === 3 ? n : 1) as KnockoutStep} perPool={perPool}
    from={knockoutFrom(from)} forfeit={forfeit ? forfeitQuery(forfeit) : undefined} />;
}
