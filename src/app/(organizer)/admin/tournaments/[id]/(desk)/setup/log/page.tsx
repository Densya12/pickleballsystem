import type { Metadata } from "next";
import { en } from "@/lib/i18n/dictionary";
import { ScoreLog } from "../../../../_desk/SetupLists";

export const metadata: Metadata = { title: en.tournamentFlow.setupRows.log };
export default function Page() {
  return <ScoreLog />;
}
