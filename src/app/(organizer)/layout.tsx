import { Suspense, type ReactNode } from "react";
import { DesktopSidebar } from "@/components/shell/DesktopSidebar";
import { SidebarProvider } from "@/components/shell/SidebarContext";
import type { ShellData } from "@/components/shell/types";
import { getAuthUser } from "@/lib/auth/dal";
import { getT } from "@/lib/i18n/server";
import { canUseTournaments, getOrganizerAccess } from "@/lib/auth/organizer-access";

/**
 * The organizer app (D39): Home, Members, Settings, Admin, new sessions and a
 * session's pages. From 1024 px a sidebar on the left replaces the bottom tab
 * bars and the content moves right of it; below 1024 px nothing changes (the
 * sidebar is hidden). The pages still check auth themselves; the sidebar only
 * reads what it shows and never redirects. Section G: the sidebar can collapse to
 * a 76 px icon rail; the content's left padding follows it in one step (sidebar-push: no per-frame
 * relayout of heavy pages while the sidebar moves).
 */
export default function OrganizerLayout({ children }: { children: ReactNode }) {
  return (
    <SidebarProvider>
      <Suspense fallback={<DesktopSidebar shell={null} />}>
        <SidebarLoader />
      </Suspense>
      <div data-sidebar-content="" className="sidebar-push lg:pl-64 lg:sidebar-collapsed:pl-19 print:pl-0!">{children}</div>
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
  const t = await getT();
  // Signed in with no club, no admin role and no assigned event: still a shell (the
  // account and Sign out). null would leave the sidebar's loading skeleton up for good.
  const account = !membership && !isAdmin && !scorerEvents.length;
  return {
    clubName: membership?.club.name ?? (isAdmin ? t.admin.title : t.tournamentCourts.myTournaments),
    userLabel: user.name ?? user.email ?? "",
    email: user.email ?? undefined,
    role: membership?.role ?? (isAdmin ? "admin" : account ? "account" : "scorer"),
    isAdmin,
    canUseTournaments: canUseTournaments({ isAdmin }),
    isScorer: scorerEvents.length > 0,
  };
}
