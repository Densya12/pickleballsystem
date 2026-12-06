/** Appearance (D34) and archiving past sessions (D35; the list is Settings › Archived sessions). */

const appearanceEn = {
  title: "Appearance",
  system: "System",
  light: "Light",
  dark: "Dark",
  systemHint: "System follows your phone's setting.",
  switchToDark: "Switch to dark theme",
  switchToLight: "Switch to light theme",
};

const appearanceFil: typeof appearanceEn = {
  title: "Itsura",
  system: "System",
  light: "Light",
  dark: "Dark",
  systemHint: "Sinusundan ng System ang setting ng phone mo.",
  switchToDark: "Gawing dark ang itsura",
  switchToLight: "Gawing light ang itsura",
};

const archiveEn = {
  options: (name: string) => `Options for ${name}`,
  archive: "Archive",
  archiveSession: "Archive session",
  archiving: "Archiving…",
  archiveHint: "Hides it from Recent sessions on Home. Games, standings, payments and the CSV stay, and players' links still work.",
  archived: (name: string) => `Archived ${name}`,
  restored: (name: string) => `Restored ${name}`,
  findLater: "Find it later in Settings › Archived sessions.",
  settingsRow: "Archived sessions",
  pageTitle: "Archived sessions",
  empty: "No archived sessions.",
  restore: "Restore",
  restoreLabel: (name: string) => `Restore ${name}`,
  restoring: "Restoring…",
  archivedNote: "This session is archived, so it's not in Recent sessions on Home. Nothing else changed.",
  archivedMore: (shown: number, total: number) => `Showing the latest ${shown} of ${total}.`,
  notEnded: "Only ended sessions can be archived.",
};

const archiveFil: typeof archiveEn = {
  options: (name: string) => `Mga opsyon para sa ${name}`,
  archive: "I-archive",
  archiveSession: "I-archive ang session",
  archiving: "Ina-archive…",
  archiveHint: "Itatago ito sa Mga nakaraang session sa Home. Mananatili ang mga laro, standings, bayad at CSV, at gagana pa rin ang link ng mga player.",
  archived: (name: string) => `Na-archive ang ${name}`,
  restored: (name: string) => `Naibalik ang ${name}`,
  findLater: "Makikita mo ito sa Settings › Mga naka-archive na session.",
  settingsRow: "Mga naka-archive na session",
  pageTitle: "Mga naka-archive na session",
  empty: "Walang naka-archive na session.",
  restore: "Ibalik",
  restoreLabel: (name: string) => `Ibalik ang ${name}`,
  restoring: "Ibinabalik…",
  archivedNote: "Naka-archive ang session na ito, kaya wala ito sa Mga nakaraang session sa Home. Walang ibang nagbago.",
  archivedMore: (shown: number, total: number) => `Ipinapakita ang huling ${shown} sa ${total}.`,
  notEnded: "Tapos na session lang ang puwedeng i-archive.",
};

export const appearance = { en: appearanceEn, fil: appearanceFil };
export const archive = { en: archiveEn, fil: archiveFil };
