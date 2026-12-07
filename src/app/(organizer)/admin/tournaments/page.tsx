import { Suspense } from "react";
import type { Metadata } from "next";
import { BackLink, PageShell, Skeleton, SkeletonCard, SkeletonLine, SkeletonRegion } from "@/components/ui";
import { en } from "@/lib/i18n/dictionary";
import { getT } from "@/lib/i18n/server";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import { NewTournament } from "./NewTournament";
import { TournamentList, type TournamentListEvent } from "./TournamentList";

export const metadata: Metadata = { title: en.tournament.title };
export default function TournamentsPage() {
  return <Suspense fallback={<TournamentListSkeleton />}><Content /></Suspense>;
}

async function Content() {
  const [db, t] = await Promise.all([requireTournamentAdmin(), getT()]);
  const events = new Map<string, TournamentListEvent>();
  // PostgREST caps responses at 1,000 rows. Archived rows sort last, so load
  // every page before applying the list's client-side tabs and search.
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await db.rpc("admin_tournament_list", {}, { get: true }).range(offset, offset + pageSize - 1);
    if (error) throw new Error(t.tournament.loadError);
    for (const event of data ?? []) events.set(event.id, event);
    if (!data || data.length < pageSize) break;
  }
  return <PageShell className="@container" smallTitle={t.tournament.title}
    title={<span data-tournament-list-title="" className="@max-[19em]:text-title2">{t.tournament.title}</span>}
    top={<><BackLink href="/" label={t.nav.home} /><NewTournament /></>}>
    <TournamentList events={[...events.values()]} />
  </PageShell>;
}

function TournamentListSkeleton() {
  return <PageShell titleSkeleton={180} top={<><Skeleton width={92} height={44} rounded="full" /><Skeleton width={44} height={44} rounded="full" /></>}>
    <SkeletonRegion className="flex flex-col gap-3">
      <Skeleton height={44} rounded="full" />
      <Skeleton height={52} rounded="full" />
      <SkeletonCard className="mt-3 flex flex-col gap-4">
        {[0, 1, 2].map((i) => <div key={i} className="flex flex-col gap-1">
          <SkeletonLine width={150} /><SkeletonLine size="subhead" width={104} />
        </div>)}
      </SkeletonCard>
    </SkeletonRegion>
  </PageShell>;
}
