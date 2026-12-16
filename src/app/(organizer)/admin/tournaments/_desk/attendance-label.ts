import type { Dictionary } from "@/lib/i18n/dictionary";
import type { DeskMatch } from "@/lib/tournament/desk";

export function partialAttendanceLabel(match: DeskMatch, words: Dictionary["tournamentCourts"]["attendance"]) {
  return (["a", "b"] as const).flatMap((side) => {
    const attendance = match.attendance?.[side];
    if (!attendance) return [];
    const name = side === "a" ? match.name_a : match.name_b;
    return [`${name} · ${words.partial(attendance.present, attendance.total, attendance.missing)}`];
  }).join(" · ");
}
