import type { Metadata } from "next";
import { en } from "@/lib/i18n/dictionary";
import { LineupsPaste } from "../../../../../_desk/LineupsScreens";

/** Setup › Line-ups › Paste: every team's line-ups at once (Team, Game, Players). */
export const metadata: Metadata = { title: en.lineups.paste };
export default function Page() {
  return <LineupsPaste />;
}
