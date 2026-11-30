import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, PageShell } from "@/components/ui";
import { asStartStatus, startScreen } from "@/lib/admin/messages";
import { requireUser } from "@/lib/auth/dal";
import { en } from "@/lib/i18n/dictionary";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { ContinueForm } from "./ContinueForm";
import { StartStatusScreen } from "./StartStatusScreen";

export const metadata: Metadata = {
  title: en.start.pageTitle,
};

/**
 * D32: an organizer invite link. The proxy sends signed-out visitors to
 * /login?next=/start/<token>; after sign-in this page shows the link's state.
 */
export default function StartPage({ params }: PageProps<"/start/[token]">) {
  return (
    <Suspense fallback={<PageShell width="narrow">{null}</PageShell>}>
      <StartContent params={params} />
    </Suspense>
  );
}

async function StartContent({ params }: Pick<PageProps<"/start/[token]">, "params">) {
  const { token } = await params;
  await requireUser(`/start/${encodeURIComponent(token)}`);
  const [t, supabase] = await Promise.all([getT(), createClient()]);
  const { data, error } = await supabase.rpc("organizer_invite_preview", { p_token: token });
  const status = error ? "invalid" : asStartStatus(data);

  if (status === "valid") {
    const { title, body } = startScreen(status, t);
    return (
      <PageShell width="narrow" title={title} titleSize="xl" footer={<ContinueForm token={token} />}>
        <Card>
          <p className="text-body text-secondary">{body}</p>
        </Card>
      </PageShell>
    );
  }
  return (
    <PageShell width="narrow" title={startScreen(status, t).title} titleSize="xl">
      <StartStatusScreen status={status} />
    </PageShell>
  );
}
