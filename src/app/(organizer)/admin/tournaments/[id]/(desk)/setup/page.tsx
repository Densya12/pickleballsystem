import type { Metadata } from "next";
import { en } from "@/lib/i18n/dictionary";
import { SetupPanel } from "../../../_desk/SetupLists";

export const metadata: Metadata = { title: en.tournamentFlow.tabs.setup };
export default function Page() {
  return <SetupPanel />;
}
