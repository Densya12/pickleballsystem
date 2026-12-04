import type { Metadata } from "next";
import { en } from "@/lib/i18n/dictionary";
import { CourtsTab } from "../../../_desk/Tabs";

export const metadata: Metadata = { title: en.tournamentFlow.tabs.courts };
export default function Page() {
  return <CourtsTab />;
}
