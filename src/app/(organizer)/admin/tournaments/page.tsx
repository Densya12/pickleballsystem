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
  return <PageShell className="@container" width="wide" smallTitle={t.tournament.title}
    // Plain inline flow: the words wrap as before and the badge follows them (or wraps under them).
    title={<span data-tournament-list-title="" className="@max-[19em]:text-title2">
      {t.tournament.title}{" "}<BetaBadge label={t.nav.beta} />
    </span>}
    trailing={<NewTournament />}
    // Section G: "‹ Home" only below 1024 px; on a laptop the sidebar is there.
    top={<BackLink href="/" label={t.nav.home} />} topBelowDesktop wrapTrailing>
    <TournamentList events={[...events.values()]} />
  </PageShell>;
}

function BetaBadge({ label }: { label: string }) {
  return <span className="ml-1 inline-block rounded-full bg-accent px-2.5 py-0.5 align-middle text-footnote font-semibold whitespace-nowrap text-on-accent">{label}</span>;
}

function TournamentListSkeleton() {
  return <PageShell className="@container" width="wide" titleSkeleton={180} top={<Skeleton width={92} height={44} rounded="full" />} topBelowDesktop wrapTrailing
    trailing={<Skeleton width={96} height={44} rounded="full" />}>
    <SkeletonRegion className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 lg:flex-row">
        <Skeleton height={44} rounded="full" className="lg:flex-1" />
        <Skeleton height={52} rounded="full" className="lg:w-80" />
      </div>
      <SkeletonCard className="mt-3 flex flex-col gap-4">
        {[0, 1, 2].map((i) => <div key={i} className="flex flex-col gap-1.5">
          <SkeletonLine width={150} /><SkeletonLine size="subhead" width={220} /><Skeleton width={110} height={36} rounded="full" />
        </div>)}
      </SkeletonCard>
    </SkeletonRegion>
  </PageShell>;
}
