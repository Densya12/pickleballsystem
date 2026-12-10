"use client";

import { useState, type ReactNode } from "react";
import { SwipeRow } from "@/app/(organizer)/admin/tournaments/SwipeRow";
import { SyncChip } from "@/app/(organizer)/admin/tournaments/_desk/SyncChip";
import { EventIcon } from "@/components/nav/EventIcon";
import { FileField } from "@/components/ui/FileField";
import { TabBar, type TabItem } from "@/components/nav/TabBar";
import {
  Button,
  Card,
  CopyButton,
  FormFooter,
  IconButton,
  IconLink,
  ListGroup,
  ListRow,
  PhoneInput,
  RowText,
  SaveButton,
  SavedToast,
  Section,
  StatusChip,
} from "@/components/ui";
import { DownloadIcon, GridIcon, ListIcon, MoreIcon, PlusIcon, WalletIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import type { OutboxItem } from "@/lib/outbox/rules";

const DESTINATIONS = ["overview", "courts", "arrivals", "standings", "setup", "teams", "draw", "board", "details"] as const;

/** One waiting action, enough for the sync chip to say "Sending…" or "Offline · 1 waiting". */
const WAITING: OutboxItem[] = [{ id: "demo", sessionId: "demo", kind: "tournament_score", args: {}, label: "Demo", createdAt: 0 }];
const BLOCKED: OutboxItem[] = [{ ...WAITING[0], args: { blocked: "1", match: "m1" } }];

/**
 * A floating tab bar is `fixed` to the screen. The transform makes this frame its
 * containing block, so the real bar can sit inside the page; it also shows from
 * 1024 px here (the app hides it there for the sidebar). On phones the frame spans
 * the screen (the bar is sized from the screen width), as in the app.
 */
function BarFrame({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <div data-testid={testId} className="relative -mx-4 h-44 overflow-hidden bg-subtle [transform:translateZ(0)] sm:mx-0 sm:rounded-card lg:[&>nav]:flex">
      {children}
    </div>
  );
}

/** The v22 components that only screens used before v22-10: navigation, rows, sync, saving and fields. */
export function BuiltDemo() {
  const t = useT();
  const f = t.tournamentFlow;
  const [eventTab, setEventTab] = useState("courts");
  const [swipe, setSwipe] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);

  const eventTabs: TabItem[] = (["overview", "courts", "arrivals", "standings", "setup"] as const).map((key) => ({
    key, label: f.tabs[key], onClick: () => setEventTab(key), icon: <EventIcon destination={key} />,
  }));
  const sessionTabs: TabItem[] = [
    { key: "courts", label: t.nav.courts, href: "#navigation", icon: <GridIcon /> },
    { key: "queue", label: t.nav.queueCount(8), navLabel: t.nav.queue, href: "#navigation", icon: <ListIcon /> },
    { key: "payments", label: t.nav.payments, href: "#navigation", icon: <WalletIcon />, badge: 4, badgeLabel: t.nav.needsAction(4) },
    { key: "more", label: t.nav.more, href: "#navigation", icon: <MoreIcon /> },
  ];

  return (
    <>
      <Section id="navigation" label="Navigation" footer="Event and session tab bars float on glass on phones and tablets; from 1024 px the sidebar replaces them. The selected tab is ink on the selected fill. Each destination keeps one icon everywhere.">
        <div className="flex flex-col gap-3">
          <BarFrame testId="event-tab-bar">
            {/* The real bar uses links (aria-current="page"); buttons here so the reference doesn't navigate. */}
            <TabBar label={f.deskMenu} current={eventTab} items={eventTabs} fluid />
          </BarFrame>
          <BarFrame testId="session-tab-bar">
            <TabBar
              label={t.nav.session}
              current="queue"
              items={sessionTabs}
              width="w-[66px] min-[390px]:w-[72px]"
              center={{ label: t.live.addPlayers, icon: <PlusIcon className="size-6" />, expanded: false }}
            />
          </BarFrame>
          <ListGroup data-testid="event-icons">
            {DESTINATIONS.map((destination) => (
              <ListRow key={destination} icon={<EventIcon destination={destination} />}>
                {destination === "board" ? "Public board" : destination[0].toUpperCase() + destination.slice(1)}
              </ListRow>
            ))}
          </ListGroup>
          <Card className="flex flex-wrap items-center gap-3">
            <IconButton label={t.nav.more} look="glass">
              <MoreIcon className="size-5" />
            </IconButton>
            <IconLink href="#navigation" label={t.payments.downloadList}>
              <DownloadIcon className="size-5" />
            </IconLink>
            <span className="text-footnote text-muted">Toolbar circles: IconButton (glass) and IconLink</span>
          </Card>
        </div>
      </Section>

      <Section id="swipe" label="Swipe row" footer="Swipe left on a row for its action (UD-16). It is only a shortcut: the ⋯ menu offers the same action.">
        <ListGroup>
          {[["kapatid", "Kapatid Cup 2026", "Dec 12 · 6 courts"], ["pasko", "Paskuhan Open", "Dec 20 · 4 courts"]].map(([id, name, meta]) => (
            <SwipeRow key={id} open={swipe === id} onOpenChange={(open) => setSwipe(open ? id : null)}
              action={<Button variant="primary" size="md" className="max-w-[35%] rounded-none px-2" onClick={() => setSwipe(null)}>{t.tournament.management.archive}</Button>}>
              {/* The same row layout as the Tournaments list: at large text the status wraps under the name. */}
              <span className="flex min-h-15 min-w-0 flex-1 items-center gap-2 py-2.5 pr-1 pl-4">
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="flex min-w-[min(100%,9rem)] flex-1 flex-col [overflow-wrap:anywhere]"><RowText title={name} detail={meta} /></span>
                  <StatusChip kind="live" look="dot" className="max-w-full shrink [overflow-wrap:anywhere]" />
                </span>
              </span>
              <IconButton label={t.tournament.management.actions(name)} look="surface" onClick={() => setSwipe(swipe === id ? null : id)}>
                <MoreIcon className="size-5" />
              </IconButton>
            </SwipeRow>
          ))}
        </ListGroup>
      </Section>

      <Section id="sync" label="Sync and saving" footer="The desk and scorer say in words whether actions reached the server. Long forms keep Save in a glass toolbar at the bottom; a toast confirms it.">
        <div className="flex flex-col gap-3">
          <Card className="flex flex-wrap gap-2" data-testid="sync-chips">
            <SyncChip online items={[]} className="max-w-full" />
            <SyncChip online items={WAITING} className="max-w-full" />
            <SyncChip online={false} items={WAITING} className="max-w-full" />
            <SyncChip online items={BLOCKED} className="max-w-full" />
          </Card>
          {/* FormFooter bleeds to the page edge (-mx-4, -mx-8 from 1024 px), so the frame keeps the same padding. */}
          <div className="flex flex-col gap-3 overflow-hidden rounded-card bg-surface px-4 pt-4 lg:px-8">
            <p className="text-body">A form&apos;s last element is its FormFooter. An error sits right above Save.</p>
            <FormFooter error="Check the 2 highlighted fields.">
              <SaveButton pending={false} savedKey={savedKey} size="md" />
            </FormFooter>
          </div>
          <Card className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="md" onClick={() => setSavedKey(Date.now())}>Show the Saved toast</Button>
            <CopyButton text="https://example.com/j/ABC123" />
            <span className="text-footnote text-muted [overflow-wrap:anywhere]">https://example.com/j/ABC123</span>
          </Card>
        </div>
        <SavedToast message={t.settings.clubSaved} showKey={savedKey} aboveFooter />
      </Section>

      <Section id="fields" label="Phone and file fields">
        <Card className="flex flex-col gap-4">
          <PhoneInput label="Mobile number" name="phone" defaultValue="09171234567" />
          <FileField label={t.rosterUpload.file} choose={t.tournamentTeams.chooseFile} replace={t.tournamentTeams.replaceFile}
            file={file} hint={t.rosterUpload.limits} accept=".xlsx,.csv,.docx,.pdf" onChange={setFile} />
        </Card>
      </Section>
    </>
  );
}
