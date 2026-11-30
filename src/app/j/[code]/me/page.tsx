import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PlayerSwitches } from "@/components/theme/PlayerSwitches";
import { ListGroup, ListRow, Notice, PageShell } from "@/components/ui";
import { en } from "@/lib/i18n/dictionary";
import { getT } from "@/lib/i18n/server";
import { getCheckinPreview, getPlayerSessionView } from "@/lib/player/data";
import { normalizeJoinCode } from "@/lib/queue/qr";
import { PlayerView } from "./PlayerView";
import { PlaceInLineSkeleton } from "@/components/skeletons/PlayerSkeletons";

export const metadata: Metadata = {
  title: en.player.placePageTitle,
};

export default function PwestoPage({ params }: PageProps<"/j/[code]/me">) {
  return (
    <Suspense fallback={<PlaceInLineSkeleton />}>
      <PwestoContent params={params} />
    </Suspense>
  );
}

async function PwestoContent({ params }: Pick<PageProps<"/j/[code]/me">, "params">) {
  const code = normalizeJoinCode((await params).code);
  if (!code) redirect("/j/invalid");

  const view = await getPlayerSessionView(code);
  if (!view) {
    // Not (or no longer) in this session's queue.
    const preview = await getCheckinPreview(code);
    if (preview.status === "ended") return <Ended />;
    redirect(`/j/${code}`);
  }
  if (view.session.status === "ended") return <Ended standingsHref={`/j/${code}/standings`} />;
  // Staff can read the session but have no row: send them to check-in like anyone else.
  if (!view.me) redirect(`/j/${code}`);

  return <PlayerView code={code} view={view} />;
}

/** The session ended. Its players can still open the standings (D27). */
async function Ended({ standingsHref }: { standingsHref?: string }) {
  const t = await getT();
  return (
    <PageShell width="narrow"
      top={
        <>
          <span />
          <PlayerSwitches />
        </>
      }
      title={t.player.endedTitle}
    >
      <div className="flex flex-col gap-3">
        <Notice kind="info">{t.player.endedBody}</Notice>
        {standingsHref && (
          <ListGroup>
            <ListRow href={standingsHref}>{t.games.playerLink}</ListRow>
          </ListGroup>
        )}
      </div>
    </PageShell>
  );
}
