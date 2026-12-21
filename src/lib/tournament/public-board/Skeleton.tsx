import { Skeleton, SkeletonLine, SkeletonRegion } from '@/components/ui';
/** T7 step 14: the board's always-there shell (title, update line, the three tabs, court cards), D40 (a). */
export function BoardSkeleton() {
  return <SkeletonRegion className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-4 bg-page p-4">
    <SkeletonLine width="60%" /><SkeletonLine width="35%" />
    <Skeleton width={240} height={44} className="rounded-full" />
    <Skeleton height={260} /><Skeleton height={260} />
  </SkeletonRegion>;
}
