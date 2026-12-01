import { PageShell, Skeleton, SkeletonField, SkeletonLine, SkeletonRegion } from "@/components/ui";

export function TournamentSkeleton() {
  return <PageShell titleSkeleton={180}><SkeletonRegion className="flex flex-col gap-4"><SkeletonLine width="80%" /><SkeletonField /><SkeletonField /><SkeletonField /><Skeleton height={44} /><SkeletonLine width="60%" /></SkeletonRegion></PageShell>;
}
