import { Suspense, type ReactNode } from "react";
import { DesktopSidebar } from "@/components/shell/DesktopSidebar";
import { SidebarProvider } from "@/components/shell/SidebarContext";
import type { ShellData } from "@/components/shell/types";
import { getAuthUser, getCurrentMembership } from "@/lib/auth/dal";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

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
  const supabase = await createClient();
  const [membership, admin] = await Promise.all([getCurrentMembership(user.id), supabase.rpc("is_platform_admin")]);
  if (!membership) {
    if (admin.data !== true) return null;
    const t = await getT();
    return { clubName: t.admin.title, userLabel: user.name ?? user.email ?? "", role: "admin", isAdmin: true };
  }
  return {
    clubName: membership.club.name,
    userLabel: user.name ?? user.email ?? "",
    role: membership.role,
    isAdmin: admin.data === true,
  };
}
