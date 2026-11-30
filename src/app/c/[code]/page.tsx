import { Wordmark } from "@/components/brand/Wordmark";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PlayerSwitches } from "@/components/theme/PlayerSwitches";
import { Notice, PageShell } from "@/components/ui";
import { getClubEntry } from "@/lib/club/entry";
import { en } from "@/lib/i18n/dictionary";
import { getT } from "@/lib/i18n/server";
import { normalizeJoinCode } from "@/lib/queue/qr";

export const metadata: Metadata = {
  title: en.player.checkInPageTitle,
};

/**
 * The club's permanent QR (D18). Public. Opens whichever session is live;
 * otherwise says there is none (or that the code is unknown).
 */
export default function ClubEntryPage({ params }: PageProps<"/c/[code]">) {
  return (
    <Suspense fallback={<PageShell width="narrow">{null}</PageShell>}>
      <ClubEntryContent params={params} />
    </Suspense>
  );
}

async function ClubEntryContent({ params }: Pick<PageProps<"/c/[code]">, "params">) {
  const code = normalizeJoinCode((await params).code);
  const entry = code ? await getClubEntry(code) : ({ status: "not_found" } as const);
  if (entry.status === "live") redirect(`/j/${entry.joinCode}`);
  const t = await getT();

  return (
    <PageShell width="narrow"
      top={
        <>
          <span />
          <PlayerSwitches />
        </>
      }
      eyebrow={t.system.clubEntryEyebrow}
      title={entry.status === "none" ? entry.clubName : <Wordmark className="text-3xl" />}
    >
      {entry.status === "none" ? (
        <Notice kind="info">{t.system.clubEntryNone}</Notice>
      ) : (
        <Notice kind="error">{t.system.clubEntryNotFound}</Notice>
      )}
    </PageShell>
  );
}
