import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminSkeleton } from "@/components/skeletons/OrganizerSkeletons";
import { BackLink, Button, ListGroup, ListRow, PageShell } from "@/components/ui";
import { requireUser } from "@/lib/auth/dal";
import { originFromHeaders } from "@/lib/http/origin";
import { en } from "@/lib/i18n/dictionary";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { signOutAction } from "../settings/actions";
import { AdminView } from "./AdminView";

export const metadata: Metadata = {
  title: en.admin.pageTitle,
};

/** D32: organizer invite links and the allowlist. Admins only; anyone else gets the normal not-found page. */
export default function AdminPage() {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <AdminContent />
    </Suspense>
  );
}

async function AdminContent() {
  await requireUser("/admin");
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (isAdmin !== true) notFound();

  const [invites, allowlist, headerList, t] = await Promise.all([
    supabase.rpc("admin_list_organizer_invites"),
    supabase.rpc("admin_list_allowlist"),
    headers(),
    getT(),
  ]);
  if (invites.error) throw new Error(`Could not load invite links: ${invites.error.message}`);
  if (allowlist.error) throw new Error(`Could not load the allowlist: ${allowlist.error.message}`);
  const origin = originFromHeaders(headerList);

  return (
    <PageShell
      top={
        <>
          <BackLink href="/" label={t.nav.home} />
          <form action={signOutAction}>
            <Button type="submit" variant="ghost" size="md">{t.settings.signOut}</Button>
          </form>
        </>
      }
      title={t.admin.title}
      titleSize="xl"
    >
      <ListGroup className="mb-6"><ListRow href="/admin/tournaments">{t.tournament.title}</ListRow></ListGroup>
      <AdminView
        links={(invites.data ?? []).map((i) => ({
          id: i.id,
          url: `${origin}/start/${i.token}`,
          note: i.note,
          createdAt: i.created_at,
          expiresAt: i.expires_at,
          status: i.status as "unused" | "used" | "expired" | "revoked",
          usedEmail: i.used_email,
        }))}
        organizers={(allowlist.data ?? []).map((a) => ({ email: a.email, note: a.note, addedAt: a.added_at }))}
      />
    </PageShell>
  );
}
