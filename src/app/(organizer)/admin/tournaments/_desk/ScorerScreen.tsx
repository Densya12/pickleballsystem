"use client";

import { BackLink, Notice, PageShell } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { DeskState } from "@/lib/tournament/desk";
import { useTournamentDesk } from "@/lib/tournament/useTournamentDesk";
import { CourtsPanel } from "./CourtsPanel";
import { SyncChip } from "./SyncChip";

/**
 * The scorer's screen (/tournaments/[id]): their court(s), with the sync chip
 * in the top bar. The one-court scorer redesign is T7 step 11.
 */
export function ScorerScreen({ initial, userId }: { initial: DeskState; userId: string }) {
  const t = useT();
  const d = t.tournamentDesk;
  const flow = useTournamentDesk(initial, userId);
  const { state } = flow;
  if (!state) {
    return (
      <PageShell title={d.scorer} top={<BackLink href="/tournaments" label={d.events} />}>
        <Notice kind="error">{d.unavailable}</Notice>
      </PageShell>
    );
  }
  return (
    <PageShell
      title={state.name}
      subtitle={state.admin ? d.title : d.scorer}
      width="wide"
      top={<><BackLink href="/tournaments" label={d.events} /><SyncChip online={flow.online} items={flow.items} /></>}
    >
      <CourtsPanel
        state={state}
        items={flow.items}
        busy={flow.busy}
        online={flow.online}
        score={flow.score}
        discard={flow.discard}
        act={state.admin ? (kind, args) => flow.desk(kind, args) : undefined}
      />
    </PageShell>
  );
}
