import type { Metadata } from "next";
import { Suspense } from "react";
import { LanguageSwitch } from "@/components/i18n/LanguageSwitch";
import { ThemeSwitch } from "@/components/theme/ThemeSwitch";
import { MainTabBar } from "@/components/nav/MainTabBar";
import { FeedbackRow, ListGroup, ListRow, PageShell, Section } from "@/components/ui";
import { requireClub } from "@/lib/auth/dal";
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
  const [{ club, role }, t] = await Promise.all([requireClub("/settings"), getT()]);
  const supabase = await createClient();
  const [{ data: staff }, { data: isAdmin }, archivedCount] = await Promise.all([
    supabase.rpc("list_club_staff", { p_club_id: club.id }),
    // D32: only admins see the Admin row (the page itself is not-found for everyone else).
    supabase.rpc("is_platform_admin"),
    // D35: archived sessions live here, with their number (none shown at 0).
    countArchivedSessions(club.id),
  ]);
  const value = (text: string) => (
    <span className="max-w-[45%] truncate text-sm text-muted" title={text}>
      {text}
    </span>
  );

  return (
    <PageShell title={t.settings.title} titleSize="xl" tabBar={<MainTabBar current="settings" />}>
      <div className="flex flex-col gap-6">
        <Section id="club" label={t.settings.club}>
          <ListGroup>
            <ListRow href="/settings/club" trailing={value(club.name)}>
              {t.settings.clubDetails}
            </ListRow>
            {role === "owner" && <ListRow href="/settings/qr">{t.settings.clubQr}</ListRow>}
            <ListRow href="/settings/organizers" trailing={value(String(staff?.length ?? 1))}>
              {t.settings.coOrganizers}
            </ListRow>
            <ListRow href="/settings/archived" trailing={archivedCount > 0 ? value(String(archivedCount)) : undefined} data-settings-row="archived">
              {t.archive.settingsRow}
            </ListRow>
          </ListGroup>
        </Section>

        <Section id="app" label={t.settings.app}>
          <ListGroup>
            <li className="flex flex-col gap-2.5 px-4 py-3">
              <span id="language-label">{t.settings.language}</span>
              <LanguageSwitch look="full" label={t.settings.language} />
            </li>
            <li className="flex flex-col gap-2.5 px-4 py-3">
              <span id="appearance-label">{t.appearance.title}</span>
              <ThemeSwitch labelledBy="appearance-label" />
              <span className="text-sm text-muted">{t.appearance.systemHint}</span>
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
                className="flex min-h-12 w-full items-center px-4 py-3 text-left text-danger hover:bg-info focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus"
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
