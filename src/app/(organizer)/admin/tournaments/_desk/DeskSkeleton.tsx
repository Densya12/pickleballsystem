"use client";

import { useParams, usePathname } from "next/navigation";
import { PageShell, Skeleton, SkeletonCard, SkeletonLine, SkeletonRegion } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { DeskTabBar, type DeskTab } from "./DeskFrame";

/** Which desk tab a path is; sub-pages (Setup forms, Match, Confirm knockout, Exceptions) are none: no tab bar. */
export function deskTabFor(pathname: string): DeskTab | null {
  if (/\/desk\/arrivals$/.test(pathname)) return "arrivals";
  if (/\/desk$/.test(pathname)) return "courts";
  if (/\/standings$/.test(pathname)) return "standings";
  if (/\/setup$/.test(pathname)) return "setup";
  return null;
}

/**
 * T7 pattern A for the desk: what is always there (the Back row, the tab's
 * title, the tab bar) and neutral rows; never a court state, a chip or a
 * notice that might not exist. Setup sub-pages get the Back row and fields.
 */
export function DeskSkeleton() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const tab = deskTabFor(usePathname() ?? "");
  if (!tab) {
    return (
      <PageShell titleSkeleton={180} top={<SkeletonLine width={72} />}>
        <SkeletonRegion className="flex flex-col gap-4">
          <Skeleton height={56} className="w-full" />
          <Skeleton height={56} className="w-full" />
          <Skeleton height={56} className="w-full" />
        </SkeletonRegion>
      </PageShell>
    );
  }
  return (
    <PageShell title={t.tournamentFlow.tabs[tab]} width="wide" top={<SkeletonLine width={140} />} tabBar={<DeskTabBar id={id} current={tab} />}>
      <SkeletonRegion className="grid gap-4 lg:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonCard key={i} className="flex flex-col gap-3">
            <SkeletonLine size="headline" width={96} />
            <SkeletonLine width="70%" />
            <SkeletonLine width="45%" />
          </SkeletonCard>
        ))}
      </SkeletonRegion>
    </PageShell>
  );
}
