import Link from "next/link";
import { useId, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { RepeatIcon } from "@/components/ui/icons";
import type { Dictionary } from "@/lib/i18n/dictionary";
import { cn } from "@/lib/cn";

/** Keep enough room for word boundaries when the app's text size grows. */
export function HomeTileGrid({ children }: { children: ReactNode }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-3 @min-[18em]:grid-cols-2">{children}</div>
    </div>
  );
}

export function HomeTile({ href, label, detail, icon, fullWidth }: {
  href: string;
  label: string;
  detail?: string;
  icon: ReactNode;
  fullWidth?: boolean;
}) {
  const detailId = useId();
  return (
    <Link href={href} aria-label={label} aria-describedby={detail ? detailId : undefined} className={cn(
      "flex min-w-0 flex-col items-start gap-2 rounded-card bg-surface p-4 hover:bg-info focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
      fullWidth && "col-span-full",
    )}>
      <span className="flex size-[36px] shrink-0 items-center justify-center rounded-icon bg-accent-soft text-on-accent-soft">{icon}</span>
      <span className="text-headline font-semibold [overflow-wrap:anywhere]">{label}</span>
      {detail && <span id={detailId} className="text-footnote text-secondary [overflow-wrap:anywhere]">{detail}</span>}
    </Link>
  );
}

export function RepeatSession({ session, t }: { session: { id: string; name: string }; t: Dictionary }) {
  return (
    <Button href={`/sessions/new?ulitin=${session.id}`} variant="secondary" size="pill"
      className="max-w-full" aria-label={t.home.repeatLastOf(session.name)}>
      <RepeatIcon className="size-4" />
      {t.home.repeatLast}
    </Button>
  );
}
