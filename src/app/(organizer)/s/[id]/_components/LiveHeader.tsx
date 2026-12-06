import Link from "next/link";
import { ChevronRightIcon } from "@/components/ui/icons";
import { rotationLabel } from "@/lib/club/options";
import type { Dictionary } from "@/lib/i18n/dictionary";

/**
 * Courts top row (D36): "Games & standings ›". Adding players (Walk-in, Show
 * QR) moved to the center "+" of the session tab bar; Games & standings is
 * also in More.
 */
export function GamesStandingsLink({ sessionId, t }: { sessionId: string; t: Dictionary }) {
  return (
    <Link
      href={`/s/${sessionId}/games`}
      className="-mr-1 inline-flex min-h-11 items-center gap-0.5 rounded-control px-2 text-footnote font-medium text-ink hover:bg-subtle focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      {t.games.link}
      <ChevronRightIcon className="size-4 text-chevron" />
    </Link>
  );
}

/** "● Live · All off · 10 playing · 8 in queue": the rotation is always visible while live. */
export function LiveLine({ rotation, playing, waiting, t }: { rotation: string; playing: number; waiting: number; t: Dictionary }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className="size-[7px] rounded-full bg-live" />
      {t.live.liveLine(rotationLabel(rotation, t), playing, waiting)}
    </span>
  );
}
