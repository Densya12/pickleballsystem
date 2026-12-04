"use client";

import { ArrivalsPanel } from "./ArrivalsPanel";
import { CourtsPanel } from "./CourtsPanel";
import { useDesk } from "./DeskContext";
import { DeskFrame } from "./DeskFrame";

/** Desk › Courts (the default tab, same URL as the T3 desk). */
export function CourtsTab() {
  const { state, items, busy, online, score, discard, act } = useDesk();
  return (
    <DeskFrame tab="courts">
      {state && <CourtsPanel state={state} items={items} busy={busy} online={online} score={score} discard={discard} act={act} />}
    </DeskFrame>
  );
}

/** Desk › Arrivals. */
export function ArrivalsTab() {
  return (
    <DeskFrame tab="arrivals">
      <ArrivalsPanel />
    </DeskFrame>
  );
}
