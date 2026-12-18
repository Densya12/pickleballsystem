import type { Metadata } from "next";
import { en } from "@/lib/i18n/dictionary";
import { LineupTeamEditor } from "../../../../../_desk/LineupsScreens";

/** Setup › Line-ups › one team: tap players into each game's places. */
export const metadata: Metadata = { title: en.lineups.title };
export default async function Page({ params }: { params: Promise<{ team: string }> }) {
  const { team } = await params;
  return <LineupTeamEditor key={team} teamId={team} />;
}
