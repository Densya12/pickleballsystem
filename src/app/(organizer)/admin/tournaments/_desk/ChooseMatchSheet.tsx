"use client";

import { BottomSheet, Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { callOrder } from "@/lib/tournament/courts";
import { useDesk } from "./DeskContext";
import { usePlace, useReason } from "./labels";

/**
 * PD-2: "Choose another match" for one court. Every waiting match: the ones
 * that can be called first, with "Call to Court N"; the others muted, with
 * why they wait, by team name. The database re-checks everything on Call.
 */
export function ChooseMatchSheet({ court, onClose }: { court: number | null; onClose: () => void }) {
  const c = useT().tournamentCourts;
  const { state, busy, online, act } = useDesk();
  const place = usePlace();
  const reason = useReason();
  if (!state) return null;
  const matches = callOrder(state);
  return (
    <BottomSheet open={court !== null} onClose={onClose} title={court ? c.chooseTitle(court) : ""} subtitle={c.chooseHint}>
      <ul className="flex max-h-[60dvh] flex-col divide-y divide-hairline overflow-y-auto rounded-group bg-surface">
        {matches.map((m) => {
          const why = m.ineligible ? reason(m) : null;
          return (
            <li key={m.id} className="flex flex-col gap-1.5 px-4 py-3 [overflow-wrap:anywhere]" data-callable={why ? "false" : "true"}>
              <p className={why ? "font-medium text-muted" : "font-semibold"}>{c.vs(m.name_a, m.name_b)}</p>
              <p className="text-footnote text-muted">{place(m)}</p>
              {why ? <p className="text-footnote text-muted">{why}</p> : court && (
                <Button variant="outline" size="md" className="self-start whitespace-normal" disabled={busy || !online} onClick={() => { onClose(); void act("call", { match: m.id, court }); }}>
                  {c.callTo(court)}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <Button variant="ghost" size="md" onClick={onClose}>{c.close}</Button>
    </BottomSheet>
  );
}
