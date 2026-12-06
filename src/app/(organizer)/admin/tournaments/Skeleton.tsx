import { PageShell, Skeleton, SkeletonCard, SkeletonField, SkeletonLine, SkeletonRegion } from "@/components/ui";

/** Forms (the list's New tournament, Event details, the draw): fields, never content that might not exist (T7 pattern A). */
export function TournamentSkeleton() {
  return <PageShell titleSkeleton={180}><SkeletonRegion className="flex flex-col gap-4"><SkeletonLine width="80%" /><SkeletonField /><SkeletonField /><SkeletonField /><Skeleton height={44} /><SkeletonLine width="60%" /></SkeletonRegion></PageShell>;
}

/** The tournament home: the Back row, title, the five stage steps, the Next card's frame and rows. */
export function HomeSkeleton() {
  return (
    <PageShell titleSkeleton={200} top={<SkeletonLine width={110} />}>
      <SkeletonRegion className="flex flex-col gap-6">
        <div className="grid grid-cols-5 gap-1">
          {[0, 1, 2, 3, 4].map((i) => <div key={i} className="flex flex-col items-center gap-1.5"><Skeleton width={28} height={28} rounded="full" /><SkeletonLine size="footnote" width={44} /></div>)}
        </div>
        <SkeletonCard className="flex flex-col gap-3"><SkeletonLine size="footnote" width={48} /><SkeletonLine size="headline" width="75%" /><Skeleton height={52} className="w-full" /></SkeletonCard>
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
