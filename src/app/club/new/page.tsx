import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/ui";
import { getCurrentMembership, requireUser } from "@/lib/auth/dal";
import { en } from "@/lib/i18n/dictionary";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { CreateClubForm } from "./CreateClubForm";
import { InviteOnly } from "./InviteOnly";

export const metadata: Metadata = {
  title: en.club.newPageTitle,
};

export default function NewClubPage() {
  return (
    <Suspense fallback={<PageShell>{null}</PageShell>}>
      <NewClubGate />
    </Suspense>
  );
}

/**
 * Signed-in users who already have a club go straight Home. D31: during the
 * pilot only allowlisted organizers create a club; everyone else sees how to
 * get one (or join one by invite link) instead of the form.
 */
async function NewClubGate() {
  const user = await requireUser("/club/new");
  if (await getCurrentMembership(user.id)) redirect("/");
  const supabase = await createClient();
  const [{ data: canCreate }, t] = await Promise.all([supabase.rpc("can_create_club"), getT()]);
  if (!canCreate) {
    return (
      <PageShell title={t.club.inviteOnlyTitle} titleSize="xl">
        <InviteOnly t={t} contactEmail={process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || null} />
      </PageShell>
    );
  }
  return (
    <PageShell title={t.club.newTitle} titleSize="xl" subtitle={t.club.newSubtitle}>
      <CreateClubForm />
    </PageShell>
  );
}
