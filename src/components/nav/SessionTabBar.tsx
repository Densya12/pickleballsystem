"use client";

import { GridIcon, ListIcon, MoreIcon, PlusIcon, WalletIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import { TabBar, type TabItem } from "./TabBar";

export type SessionTab = "courts" | "queue" | "payments";

/**
 * Inside a live session (D19, D36): Courts · Queue · [+] · Payments · More.
 * The raised "+" opens Add players (Walk-in, Show QR). Free sessions have no
 * Payments tab, so the + comes after Queue there too.
 */
export function SessionTabBar({
  sessionId,
  current,
  queueCount,
  paymentsBadge,
  showPayments,
  onMore,
  onAdd,
  addOpen = false,
}: {
  sessionId: string;
  current: SessionTab;
  /** null while loading: "Queue" without a count. */
  queueCount: number | null;
  /** To check + unpaid. */
  paymentsBadge: number;
  /** Free sessions have no Payments tab. */
  showPayments: boolean;
  /** Without it (while loading) More is disabled. */
  onMore?: () => void;
  /** Opens Add players. Without it (while loading) the + is disabled. */
  onAdd?: () => void;
  /** The Add players sheet is open (aria-expanded on the +). */
  addOpen?: boolean;
}) {
  const t = useT();
  const items: TabItem[] = [
    { key: "courts", label: t.nav.courts, href: `/s/${sessionId}`, icon: <GridIcon /> },
    { key: "queue", label: queueCount === null ? t.nav.queue : t.nav.queueCount(queueCount),
      navLabel: t.nav.queue, href: `/s/${sessionId}/queue`, icon: <ListIcon /> },
  ];
  if (showPayments) {
    items.push({
      key: "payments",
      label: t.nav.payments,
      href: `/s/${sessionId}/payments`,
      icon: <WalletIcon />,
      badge: paymentsBadge,
      badgeLabel: t.nav.needsAction(paymentsBadge),
    });
  }
  items.push({ key: "more", label: t.nav.more, onClick: onMore, disabled: !onMore, icon: <MoreIcon /> });
  // Five slots must fit a 360 px screen: 66 px tabs there, 72 px from 390 px.
  return (
    <TabBar
      label={t.nav.session}
      current={current}
      items={items}
      width="w-[66px] min-[390px]:w-[72px]"
      center={{ label: t.live.addPlayers, icon: <PlusIcon className="size-6" />, onClick: onAdd, disabled: !onAdd, expanded: addOpen }}
    />
  );
}
