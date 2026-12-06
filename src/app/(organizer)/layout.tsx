import { Suspense, type ReactNode } from "react";
import { DesktopSidebar } from "@/components/shell/DesktopSidebar";
import { SidebarProvider } from "@/components/shell/SidebarContext";
import type { ShellData } from "@/components/shell/types";
import { getAuthUser } from "@/lib/auth/dal";
import { getT } from "@/lib/i18n/server";
import { getOrganizerAccess } from "@/lib/auth/organizer-access";

/**
 * The organizer app (D39): Home, Members, Settings, Admin, new sessions and a
 * session's pages. From 1024 px a sidebar on the left replaces the bottom tab
 * bars and the content moves right of it; below 1024 px nothing changes (the
 * sidebar is hidden). The pages still check auth themselves; the sidebar only
 * reads what it shows and never redirects.
 */
export default function OrganizerLayout({ children }: { children: ReactNode }) {
  return (
    <SidebarProvider>
      <Suspense fallback={<DesktopSidebar shell={null} />}>
        <SidebarLoader />
      </Suspense>
      <div className="lg:pl-64 print:pl-0">{children}</div>
    </SidebarProvider>
  );
}

async function SidebarLoader() {
  return <DesktopSidebar shell={await getShellData()} />;
}

async function getShellData(): Promise<ShellData | null> {
  const user = await getAuthUser();
  if (!user) return null;
  const { membership, isAdmin, scorerEvents } = await getOrganizerAccess(user.id);
  if (!membership && !isAdmin && !scorerEvents.length) return null;
  const t = await getT();
  return {
    clubName: membership?.club.name ?? (isAdmin ? t.admin.title : t.tournamentCourts.myTournaments),
    userLabel: user.name ?? user.email ?? "",
    role: membership?.role ?? (isAdmin ? "admin" : "scorer"),
    isAdmin,
    isScorer: scorerEvents.length > 0,
  };
}
