import type { Metadata } from "next";
import { en } from "@/lib/i18n/dictionary";
import { ScoringForm } from "../../../../_desk/SetupForms";

export const metadata: Metadata = { title: en.tournamentFlow.setupRows.scoring };
export default function Page() {
  return <ScoringForm />;
}
