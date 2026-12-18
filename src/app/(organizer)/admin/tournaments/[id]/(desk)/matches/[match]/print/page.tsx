import type { Metadata } from "next";
import { en } from "@/lib/i18n/dictionary";
import { LineupPrint } from "../../../../../_desk/LineupPrint";

/** "Print line-ups" on a match: an A4 sheet for the referee (both teams, every game). */
export const metadata: Metadata = { title: en.lineups.print };
export default async function Page({ params }: { params: Promise<{ match: string }> }) {
  const { match } = await params;
  return <LineupPrint matchId={match} />;
}
