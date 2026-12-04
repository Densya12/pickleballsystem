import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SkeletonLine, SkeletonRegion, Skeleton } from "@/components/ui";
import { en } from "@/lib/i18n/dictionary";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import type { AdvancementState } from "@/lib/tournament/advancement/types";
import { AdvancementEditor } from "../../../AdvancementEditor";
import { DeskFrame } from "../../../_desk/DeskFrame";

/** T7: the Standings tab (was /advancement, which redirects here keeping ?match=). The 3-step knockout flow is step 12. */
export const metadata: Metadata = { title: en.tournamentFlow.tabs.standings };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ match?: string }> };
export default function Page(props: Props) {
  return (
    <DeskFrame tab="standings">
      <Suspense fallback={<SkeletonRegion className="flex flex-col gap-4"><SkeletonLine width="70%" /><Skeleton height={160} className="w-full" /><Skeleton height={160} className="w-full" /></SkeletonRegion>}>
        <Content {...props} />
      </Suspense>
    </DeskFrame>
  );
}
async function Content({ params, searchParams }: Props) {
  const [{ id }, db] = await Promise.all([params, requireTournamentAdmin()]);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const [{ data, error }, { data: draw }, { match }] = await Promise.all([
    db.rpc("admin_tournament_advancement", { p_id: id }),
    db.rpc("admin_get_tournament_state", { p_id: id }),
    searchParams,
  ]);
  if (error || !data) notFound();
  const q = (draw?.[0]?.draw as { qualifiers_per_pool: number } | null)?.qualifiers_per_pool ?? 1;
  return <AdvancementEditor initial={data as unknown as AdvancementState} qualifiersPerPool={q} initialMatch={match} />;
}
