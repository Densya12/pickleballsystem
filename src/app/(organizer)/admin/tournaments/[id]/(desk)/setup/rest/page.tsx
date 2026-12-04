import type { Metadata } from "next";
import { en } from "@/lib/i18n/dictionary";
import { RestForm } from "../../../../_desk/SetupForms";

export const metadata: Metadata = { title: en.tournamentFlow.setupRows.rest };
export default function Page() {
  return <RestForm />;
}
