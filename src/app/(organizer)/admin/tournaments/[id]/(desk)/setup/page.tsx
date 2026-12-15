import { Suspense } from "react";
import type { Metadata } from "next";
import { en } from "@/lib/i18n/dictionary";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import { differences } from "@/lib/tournament/advancement/rules";
import type { AdvancementState } from "@/lib/tournament/advancement/types";
import { KnockoutRulesRow, SetupPanel, type KnockoutRulesStatus } from "../../../_desk/SetupLists";

export const metadata: Metadata = { title: en.tournamentFlow.tabs.setup };
type Props = { params: Promise<{ id: string }> };
/** The panel shows at once; only the knockout rules row waits for its status (T1, TUX-01). */
export default function Page(props: Props) {
  return <SetupPanel knockoutRow={<Suspense fallback={<KnockoutRulesRow />}><KnockoutStatus {...props} /></Suspense>} />;
}
async function KnockoutStatus({ params }: Props) {
  const [{ id }, db] = await Promise.all([params, requireTournamentAdmin()]);
  const { data, error } = await db.rpc("admin_tournament_advancement", { p_id: id });
  // Before the draw the server has no knockout model yet (tournament_not_drawn): the row says so.
  const state = !error && data ? (data as unknown as AdvancementState) : null;
  const status: KnockoutRulesStatus = state
    ? { drawn: true, confirmed: state.rules_confirmed, changed: differences(state.rules).length > 0 }
    : { drawn: false, confirmed: false, changed: false };
  return <KnockoutRulesRow status={status} />;
}
