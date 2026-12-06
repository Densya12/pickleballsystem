import type { Metadata } from "next";
import { Suspense } from "react";
import { LanguageSwitch } from "@/components/i18n/LanguageSwitch";
import { ThemeSwitch } from "@/components/theme/ThemeSwitch";
import { redirect } from "next/navigation";
import { initialOf } from "@/components/shell/types";
import { BackLink, FeedbackRow, ListGroup, ListRow, PageShell, Section } from "@/components/ui";
import { requireUser } from "@/lib/auth/dal";
import { getOrganizerAccess } from "@/lib/auth/organizer-access";
import { en } from "@/lib/i18n/dictionary";
import { getT } from "@/lib/i18n/server";
import { countArchivedSessions } from "@/lib/session/data";
import { createClient } from "@/lib/supabase/server";
import { signOutAction } from "./actions";
import { ReadAloudSetting } from "./ReadAloudSetting";
import { SettingsSkeleton } from "@/components/skeletons/OrganizerSkeletons";

export const metadata: Metadata = {
  title: en.settings.pageTitle,
};

/** Settings (D19): club pages and archived sessions (D35), language, appearance (D34), read calls aloud, the guide, sign out. */
export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsContent />
    </Suspense>
  );
}

async function SettingsContent() {
  const user = await requireUser("/settings");
  const [{ membership, isAdmin, scorerEvents }, t] = await Promise.all([getOrganizerAccess(user.id), getT()]);
  if (!membership && !isAdmin && !scorerEvents.length) redirect("/club/new");
  const club = membership?.club;
  const supabase = await createClient();
  const [staff, archivedCount] = club ? await Promise.all([
    supabase.rpc("list_club_staff", { p_club_id: club.id }).then(({ data }) => data),
    countArchivedSessions(club.id),
  ]) : [null, 0];
  const value = (text: string) => (
    <span className="max-w-[45%] truncate text-footnote text-muted" title={text}>
      {text}
    </span>
  );

  return (
    <PageShell title={t.settings.title} top={<BackLink href="/" label={t.nav.home} />}>
      <div className="flex flex-col gap-6">
        <ListGroup aria-label={t.home.account}>
          <li className="flex min-h-15 items-center gap-3 px-4 py-3">
            <span aria-hidden="true" className="flex size-[44px] shrink-0 items-center justify-center rounded-full bg-primary text-footnote font-semibold text-on-primary">
              {initialOf(user.name ?? user.email ?? "")}
            </span>
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {user.name && <span className="block text-headline">{user.name}</span>}
              {user.email && <span className="block text-subhead text-secondary">{user.email}</span>}
            </span>
          </li>
        </ListGroup>

        {club && <Section id="club" label={t.settings.club}>
          <ListGroup>
            <ListRow href="/settings/club" trailing={value(club.name)}>
              {t.settings.clubDetails}
            </ListRow>
            {membership.role === "owner" && <ListRow href="/settings/qr">{t.settings.clubQr}</ListRow>}
            <ListRow href="/settings/organizers" trailing={value(String(staff?.length ?? 1))}>
              {t.settings.coOrganizers}
            </ListRow>
            <ListRow href="/settings/archived" trailing={archivedCount > 0 ? value(String(archivedCount)) : undefined} data-settings-row="archived">
              {t.archive.settingsRow}
            </ListRow>
          </ListGroup>
        </Section>}

        <Section id="app" label={t.settings.app}>
          <ListGroup>
            <li className="flex flex-col gap-2.5 px-4 py-3">
              <span id="language-label">{t.settings.language}</span>
              <LanguageSwitch look="full" label={t.settings.language} />
            </li>
            <li className="flex flex-col gap-2.5 px-4 py-3">
              <span id="appearance-label">{t.appearance.title}</span>
              <ThemeSwitch labelledBy="appearance-label" />
              <span className="text-footnote text-muted">{t.appearance.systemHint}</span>
            </li>
            <ReadAloudSetting />
          </ListGroup>
        </Section>

        {isAdmin === true && (
          <ListGroup>
            <ListRow href="/admin">{t.admin.settingsLink}</ListRow>
          </ListGroup>
        )}

        <ListGroup>
          <ListRow href="/guide">{t.settings.guide}</ListRow>
          <FeedbackRow label={t.common.feedback} />
          <li>
            <form action={signOutAction}>
              <button
                type="submit"
                className="flex min-h-13 w-full items-center px-4 py-3 text-left text-danger hover:bg-info focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus"
              >
                {t.settings.signOut}
              </button>
            </form>
          </li>
        </ListGroup>
      </div>
    </PageShell>
  );
}
