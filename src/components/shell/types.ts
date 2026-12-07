/** What the desktop sidebar shows about the organizer and the club (D39). */
export type ShellData = {
  clubName: string;
  /** The organizer's name, or the email when there is no name. */
  userLabel: string;
  role: "owner" | "organizer" | "admin" | "scorer";
  isScorer?: boolean;
  isAdmin: boolean;
};

/** The session block (D39): live sessions get Add players and the tabs; ended ones the summary. */
export type SidebarSessionInfo = {
  id: string;
  name: string;
  status: "live" | "ended";
  /** null when the page doesn't know it (e.g. Games): "Queue" without a count. */
  queueCount: number | null;
  paymentsBadge: number;
  showPayments: boolean;
  /** Opens the More contents in this page; without it, Session settings links to Courts, which opens them. */
  openSettings?: () => void;
};

/** The organizer's first letter for the avatar. */
export function initialOf(label: string): string {
  return [...label.trim()][0]?.toUpperCase() || "?";
}

/** T7 (D46): the tournament the open page is about, for the sidebar's event block. */
export type SidebarEventInfo = {
  id: string;
  name: string;
  /** The stage chip's words, e.g. "Pool play". */
  stageLabel: string;
  drawn: boolean;
};
