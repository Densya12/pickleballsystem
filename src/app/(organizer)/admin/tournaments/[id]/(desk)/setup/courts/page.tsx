import type { Metadata } from "next";
import { en } from "@/lib/i18n/dictionary";
import { CourtsForm } from "../../../../_desk/SetupForms";

export const metadata: Metadata = { title: en.tournamentFlow.setupRows.courts };
export default function Page() {
  return <CourtsForm />;
}
