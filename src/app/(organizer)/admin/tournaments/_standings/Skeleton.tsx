import { Skeleton, SkeletonLine, SkeletonRegion } from "@/components/ui";

/** Pattern A: the Standings content while it loads (the frame, title and tab bar are already there). */
export function StandingsSkeleton() {
  return (
    <SkeletonRegion className="flex flex-col gap-4">
      <SkeletonLine width="70%" />
      <Skeleton height={160} className="w-full" />
      <Skeleton height={160} className="w-full" />
    </SkeletonRegion>
  );
}
