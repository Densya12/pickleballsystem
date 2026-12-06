import { Button, Card } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionary";
import { signOutAction } from "@/app/(organizer)/settings/actions";

/**
 * D31: during the pilot, a signed-in organizer who isn't on the allowlist and
 * has no club sees this instead of the form: how to get a club, how to join
 * one by invite link, and Sign out. No dead end, no error page.
 */
export function InviteOnly({ t, contactEmail }: { t: Dictionary; contactEmail?: string | null }) {
  return (
    <div className="flex flex-col gap-4" data-testid="invite-only">
      <Card className="flex flex-col gap-3">
        <p className="text-body text-secondary">{t.club.inviteOnlyBody}</p>
        {contactEmail && (
          <p className="text-body [overflow-wrap:anywhere]">
            <span className="text-secondary">{t.club.inviteOnlyContact} </span>
            <a href={`mailto:${contactEmail}`} className="font-medium text-ink underline underline-offset-2">
              {contactEmail}
            </a>
          </p>
        )}
        <p className="text-footnote text-muted">{t.club.inviteOnlyInvite}</p>
      </Card>
      <form action={signOutAction}>
        <Button type="submit" variant="secondary" size="lg" fullWidth>
          {t.settings.signOut}
        </Button>
      </form>
    </div>
  );
}
