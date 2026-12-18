import type { Metadata } from "next";
import { en } from "@/lib/i18n/dictionary";
import { LineupsPanel } from "../../../../_desk/LineupsScreens";

/** Setup › Line-ups: who plays each game, what to check, and Lock line-ups. The desk layout holds the live state. */
export const metadata: Metadata = { title: en.lineups.title };
export default function Page() {
  return <LineupsPanel />;
}
