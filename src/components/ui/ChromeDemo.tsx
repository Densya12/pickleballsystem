"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/client";
import { ActionMenu } from "./ActionMenu";
import { BackLink } from "./BackLink";
import { BottomSheet } from "./BottomSheet";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { MoreIcon } from "./icons";
import { SearchField } from "./SearchField";
import { SegmentedTabs } from "./SegmentedTabs";
import { Section } from "./List";

/** Interactive component reference, not a new product screen or workflow. */
export function ChromeDemo() {
  const t = useT();
  const [sheet, setSheet] = useState<"medium" | "large" | null>(null);
  const [menu, setMenu] = useState(false);
  const [view, setView] = useState("all");
  return <Section id="chrome" label={t.chrome.title}>
    <div className="flex flex-col gap-3">
      <SearchField label={t.members.search} />
      <SegmentedTabs label={t.tournamentCourts.filter} value={view} onValueChange={setView}
        options={Object.entries(t.tournamentCourts.filters).map(([value, label]) => ({ value, label }))} />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="md" variant="outline" onClick={() => setSheet("medium")}>{t.chrome.medium}</Button>
        <Button size="md" variant="outline" onClick={() => setSheet("large")}>{t.chrome.large}</Button>
        <IconButton label={t.chrome.action} onClick={() => setMenu(true)}><MoreIcon className="size-5" /></IconButton>
      </div>
      <div data-glass-backdrop="hero" className="flex flex-wrap gap-2 rounded-card bg-hero p-4">
        <BackLink href="#chrome" label={t.chrome.glassLabel} />
        <BackLink href="#chrome" label={t.chrome.glassLabel} className="text-secondary" />
      </div>
      <div data-glass-backdrop="lime" className="relative rounded-card">
        <Button variant="lime" fullWidth className="absolute inset-0 size-full" tabIndex={-1} aria-hidden>{t.common.save}</Button>
        <div className="relative flex flex-wrap items-center gap-2 p-4">
          <BackLink href="#chrome" label={t.chrome.glassLabel} />
          <BackLink href="#chrome" label={t.chrome.glassLabel} className="text-secondary" />
        </div>
      </div>
    </div>
    <BottomSheet open={sheet !== null} size={sheet ?? "medium"} onClose={() => setSheet(null)} title={t.chrome.sheet} subtitle={t.chrome.hint}>
      <SearchField label={t.members.search} />
      {Array.from({ length: 30 }, (_, i) => <Button key={i} variant="outline" size="md" onClick={() => setSheet(null)}>{t.chrome.exampleRow(i + 1)}</Button>)}
    </BottomSheet>
    <ActionMenu open={menu} onClose={() => setMenu(false)} title={t.chrome.action} actions={[
      { key: "medium", label: t.chrome.medium, onSelect: () => setSheet("medium") },
      { key: "large", label: t.chrome.large, onSelect: () => setSheet("large") },
    ]} />
  </Section>;
}
