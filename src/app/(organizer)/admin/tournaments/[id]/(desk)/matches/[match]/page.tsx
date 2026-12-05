import type { Metadata } from "next";
import { en } from "@/lib/i18n/dictionary";
import { MatchScreen } from "../../../../_desk/MatchScreen";

/** T7 step 9: one match (score, history, Fix result, Cancel call). The desk layout holds the live state. */
export const metadata: Metadata = { title: en.tournamentCourts.openMatch };
export default async function Page({ params }: { params: Promise<{ match: string }> }) {
  const { match } = await params;
  return <MatchScreen matchId={match} />;
}
