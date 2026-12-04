import type { Metadata } from "next";
import { en } from "@/lib/i18n/dictionary";
import { ScorersPanel } from "../../../../_desk/SetupLists";

export const metadata: Metadata = { title: en.tournamentFlow.setupRows.scorers };
export default function Page() {
  return <ScorersPanel />;
}
