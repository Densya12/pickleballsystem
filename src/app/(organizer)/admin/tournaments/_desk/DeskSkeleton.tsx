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
 * Desk loading states share each tab's frame and use neutral content placeholders.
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
  const syncOnly = tab === "courts" || tab === "arrivals";
  return (
    <PageShell title={t.tournamentFlow.tabs[tab]} width="wide"
      top={syncOnly ? <div className="ml-auto"><SkeletonLine width={96} /></div> : <SkeletonLine width={140} />}
      subtitle={syncOnly ? <SkeletonLine width={180} /> : undefined}
      tabBar={<DeskTabBar id={id} current={tab} />}>
      {syncOnly && <div className="mb-4"><Skeleton height={44} className={tab === "courts" ? "w-full max-w-96 rounded-full" : "w-full"} /></div>}
      <SkeletonRegion className={tab === "courts" ? "grid gap-4 lg:grid-cols-3" : tab === "arrivals" ? "grid gap-4" : "grid gap-4 lg:grid-cols-2"}>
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
