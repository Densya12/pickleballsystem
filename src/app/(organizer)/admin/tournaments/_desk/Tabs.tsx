"use client";

import { CourtsPanel } from "./CourtsPanel";
import { DeskFrame } from "./DeskFrame";

/** Desk › Courts (the default tab, same URL as the T3 desk). */
export function CourtsTab() {
  return (
    <DeskFrame tab="courts">
      <CourtsPanel />
    </DeskFrame>
  );
}
