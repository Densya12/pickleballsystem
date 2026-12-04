import type { Metadata } from "next";
import { en } from "@/lib/i18n/dictionary";
import { ArrivalsTab } from "../../../../_desk/Tabs";

export const metadata: Metadata = { title: en.tournamentFlow.tabs.arrivals };
export default function Page() {
  return <ArrivalsTab />;
}
