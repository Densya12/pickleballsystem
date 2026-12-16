"use client";

import { useId } from "react";
import { BottomSheet, Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { callOrder, matchOnCourt } from "@/lib/tournament/courts";
import { partialAttendanceLabel } from "./attendance-label";
import { useDesk } from "./DeskContext";
import { usePlace, useReason } from "./labels";

export function ChooseMatchSheet({ court, onClose }: { court: number | null; onClose: () => void }) {
  const c = useT().tournamentCourts;
  const { state, busy, online, act } = useDesk();
  const place = usePlace();
  const reason = useReason();
  const hintId = useId();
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
          const attendance = partialAttendanceLabel(match, c.attendance);
          return (
            <li key={match.id} className="flex flex-wrap items-center gap-2 px-4 py-3 [overflow-wrap:anywhere]" data-callable={why ? "false" : "true"}>
              <div className="min-w-[min(100%,9rem)] flex-1">
                <p className="font-semibold">{c.vs(match.name_a, match.name_b)}</p>
                <p className="text-footnote text-muted">{[place(match), why ?? (attendance ? null : c.bothHere)].filter(Boolean).join(" · ")}</p>
                {attendance && <p id={`${hintId}-${match.id}`} className="text-footnote font-semibold text-warn">{attendance}</p>}
              </div>
              {why ? (
                <span className="rounded-full bg-chip px-3 py-1 text-footnote text-secondary">{c.wait}</span>
              ) : court !== null && (
                <Button variant="lime" size="sm" aria-label={c.callTo(court)} aria-describedby={attendance ? `${hintId}-${match.id}` : undefined} disabled={occupied || busy || !online} onClick={() => { onClose(); void act("call", { match: match.id, court }); }}>
                  <span>{c.call}{attendance && <span className="block text-footnote">{attendance}</span>}</span>
                </Button>
              )}
            </li>
          );
        })}
      </ul> : <p className="text-subhead text-muted">{c.noneWaiting}</p>}
    </BottomSheet>
  );
}
