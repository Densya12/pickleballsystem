import { Skeleton, SkeletonLine, SkeletonRegion } from '@/components/ui';
export function BoardSkeleton() {
  return <SkeletonRegion className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-4 bg-page p-4"><SkeletonLine width="70%" /><SkeletonLine width="90%" /><Skeleton height={100} /><Skeleton height={280} /><Skeleton height={280} /></SkeletonRegion>;
}
