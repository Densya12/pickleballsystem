"use client";

import { Button, Card } from "@/components/ui";
import { startScreen, type StartStatus } from "@/lib/admin/messages";
import { useT } from "@/lib/i18n/client";

/**
 * D32: a link that can't be used (used, expired, revoked, invalid), or a
 * person who already has access. One friendly screen per case; never who used it.
 */
export function StartStatusScreen({ status, withTitle = false }: { status: Exclude<StartStatus, "valid">; withTitle?: boolean }) {
  const t = useT();
  const { title, body } = startScreen(status, t);
  const already = status === "already_allowed";
  return (
    <div className="flex flex-col gap-4" data-start-status={status}>
      {/* The page's own title is the status's; shown here only when it replaces Continue on a valid link's page. */}
      {withTitle && <h2 className="font-display text-2xl font-semibold [overflow-wrap:anywhere]">{title}</h2>}
      <Card className="flex flex-col gap-2">
        <p className="text-body text-secondary">{body}</p>
        {!already && <p className="text-sm text-muted">{t.start.askNewLink}</p>}
      </Card>
      <Button href="/" variant={already ? "primary" : "secondary"} size="lg" fullWidth>
        {already ? t.start.goHome : t.start.backHome}
      </Button>
    </div>
  );
}
