import { PageShell, Skeleton, SkeletonCard, SkeletonField, SkeletonLine, SkeletonRegion } from "@/components/ui";

/** Forms (the list's New tournament, Event details, the draw): fields, never content that might not exist (T7 pattern A). */
export function TournamentSkeleton() {
  return <PageShell titleSkeleton={180}><SkeletonRegion className="flex flex-col gap-4"><SkeletonLine width="80%" /><SkeletonField /><SkeletonField /><SkeletonField /><Skeleton height={44} /><SkeletonLine width="60%" /></SkeletonRegion></PageShell>;
}

/** The Overview skeleton mirrors the hero, stats and link list. */
export function HomeSkeleton() {
  return (
    <PageShell width="wide" titleSkeleton={200} eyebrow={<SkeletonLine width={125} />} topInHeader
      top={<><SkeletonLine width={110} className="lg:hidden" /><Skeleton width={44} height={44} rounded="full" className="ml-auto" /></>}>
      <SkeletonRegion className="grid gap-3 lg:grid-cols-2">
        <SkeletonCard className="flex flex-col gap-3"><SkeletonLine size="footnote" width={130} /><SkeletonLine size="headline" width="75%" /><Skeleton height={52} className="w-full" /></SkeletonCard>
        <div className="grid grid-cols-2 gap-3">
          {[0, 1, 2, 3].map((i) => <SkeletonCard key={i} className={i > 1 ? "hidden lg:block" : undefined}><SkeletonLine width="65%" /><SkeletonLine size="title1" width="40%" /></SkeletonCard>)}
        </div>
        <SkeletonCard padding="p-0" rounded="group" className="flex flex-col divide-y divide-hairline">
          {[0, 1, 2].map((i) => <div key={i} className="flex flex-col gap-1 px-4 py-3"><SkeletonLine width={90} /><SkeletonLine size="footnote" width={140} /></div>)}
        </SkeletonCard>
      </SkeletonRegion>
    </PageShell>
  );
}

/** A list of rows (Tournaments, Teams). */
export function ListSkeleton() {
  return (
    <PageShell titleSkeleton={160} top={<SkeletonLine width={90} />}>
      <SkeletonRegion>
        <SkeletonCard padding="p-0" rounded="group" className="flex flex-col divide-y divide-hairline">
          {[0, 1, 2, 3].map((i) => <div key={i} className="flex flex-col gap-1 px-4 py-3"><SkeletonLine width={150} /><SkeletonLine size="footnote" width={90} /></div>)}
        </SkeletonCard>
      </SkeletonRegion>
    </PageShell>
  );
}
