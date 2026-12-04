import type { DeskState } from "./desk";

/*
 * T7 Setup (D46, PD-3, PD-4): the desk's settings as the forms see them.
 * admin_tournament_desk('settings') always takes every field, so each Setup
 * form changes its own fields and sends the rest as they are saved.
 */

export type ScoringFormat = "side_out" | "rally";
export type DeskSettings = {
  courts: number;
  rest: number;
  points: number;
  margin: number;
  needed: number;
  format: ScoringFormat;
  confirmed: boolean;
};

/** The saved settings, with the T3 defaults for anything never set (as the T3 form showed them). */
export function settingsOf(s: Pick<DeskState, "court_count" | "rest" | "points" | "margin" | "needed" | "format" | "confirmed">): DeskSettings {
  return {
    courts: s.court_count ?? 1,
    rest: s.rest,
    points: s.points ?? 11,
    margin: s.margin ?? 2,
    needed: s.needed ?? 2,
    format: s.format === "rally" ? "rally" : "side_out",
    confirmed: s.confirmed,
  };
}

export function sameSettings(a: DeskSettings, b: DeskSettings): boolean {
  return (Object.keys(a) as (keyof DeskSettings)[]).every((key) => a[key] === b[key]);
}

/**
 * What a Setup form sends: the latest saved settings with its own changes,
 * at the latest revision. If the settings the form started from have changed
 * since (another screen saved), it returns null: the form says so instead of
 * overwriting them. Other desk changes (arrivals, calls) don't block a save.
 */
export function settingsSave(
  latest: Parameters<typeof settingsOf>[0] & { revision: number },
  base: DeskSettings,
  patch: Partial<DeskSettings>,
): { args: DeskSettings; revision: number } | null {
  const current = settingsOf(latest);
  if (!sameSettings(current, base)) return null;
  return { args: { ...current, ...patch }, revision: latest.revision };
}

export const SCORING_PRESETS = {
  bo3_11: { points: 11, margin: 2, needed: 2 },
  g11: { points: 11, margin: 2, needed: 1 },
  g15: { points: 15, margin: 2, needed: 1 },
  g21: { points: 21, margin: 2, needed: 1 },
} as const;
export type ScoringPreset = keyof typeof SCORING_PRESETS | "custom";

export function presetOf({ points, margin, needed }: { points: number; margin: number; needed: number }): ScoringPreset {
  const found = (Object.entries(SCORING_PRESETS) as [keyof typeof SCORING_PRESETS, (typeof SCORING_PRESETS)[keyof typeof SCORING_PRESETS]][]).find(
    ([, p]) => p.points === points && p.margin === margin && p.needed === needed,
  );
  return found ? found[0] : "custom";
}

/** Whole numbers in a range, as typed in a form field. */
export function wholeIn(raw: string, min: number, max: number): number | null {
  if (!/^\s*\d+\s*$/.test(raw)) return null;
  const n = Number(raw);
  return n >= min && n <= max ? n : null;
}

/** PD-3: rest in minutes. Saved in seconds (0–86 400). */
export const REST_PRESETS = ["0", "5", "10", "15"] as const;
export type RestChoice = (typeof REST_PRESETS)[number] | "other";
export const MAX_REST_MINUTES = 1440;

export function restChoiceOf(seconds: number): { choice: RestChoice; minutes: string } {
  const minutes = seconds / 60;
  const preset = REST_PRESETS.find((p) => Number(p) * 60 === seconds);
  return preset ? { choice: preset, minutes: preset } : { choice: "other", minutes: Number.isInteger(minutes) ? String(minutes) : String(Math.round(minutes)) };
}
