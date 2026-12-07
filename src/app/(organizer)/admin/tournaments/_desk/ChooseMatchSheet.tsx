"use client";

import { BottomSheet, Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { callOrder, matchOnCourt } from "@/lib/tournament/courts";
import { useDesk } from "./DeskContext";
import { usePlace, useReason } from "./labels";

export function ChooseMatchSheet({ court, onClose }: { court: number | null; onClose: () => void }) {
  const c = useT().tournamentCourts;
  const { state, busy, online, act } = useDesk();
  const place = usePlace();
  const reason = useReason();
  if (!state) return null;
  const matches = callOrder(state);
  const occupied = court !== null && !!matchOnCourt(state, court);
  return (
    <BottomSheet open={court !== null} onClose={onClose} title={court === null ? "" : c.court(court)} subtitle={c.chooseNext}
      className="max-h-[max(64dvh,min(19rem,calc(100dvh-16px-env(safe-area-inset-top)-env(safe-area-inset-bottom))))]! max-sm:max-w-none"
      footer={<p className="text-center text-footnote text-muted">{c.chooseHint}</p>}>
      {occupied && <p role="status" className="text-subhead text-secondary">{c.courtOccupied}</p>}
      {matches.length ? <ul className="divide-y divide-hairline rounded-group bg-surface">
        {matches.map((match) => {
          const why = match.ineligible ? reason(match) : null;
          return (
            <li key={match.id} className="flex flex-wrap items-center gap-2 px-4 py-3 [overflow-wrap:anywhere]" data-callable={why ? "false" : "true"}>
              <div className="min-w-[min(100%,9rem)] flex-1">
                <p className="font-semibold">{c.vs(match.name_a, match.name_b)}</p>
                <p className="text-footnote text-muted">{place(match)} · {why ?? c.bothHere}</p>
              </div>
              {why ? (
                <span className="rounded-full bg-chip px-3 py-1 text-footnote text-secondary">{c.wait}</span>
              ) : court !== null && (
                <Button variant="lime" size="sm" aria-label={c.callTo(court)} disabled={occupied || busy || !online} onClick={() => { onClose(); void act("call", { match: match.id, court }); }}>
                  {c.call}
                </Button>
              )}
            </li>
          );
        })}
      </ul> : <p className="text-subhead text-muted">{c.noneWaiting}</p>}
    </BottomSheet>
  );
}
