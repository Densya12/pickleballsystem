/**
 * T7 (D46) step 13: Teams. Upload is the main way to add teams and reads any
 * organizer's list; Paste stays; one team by hand sits behind "Add one team".
 * The preview starts with a summary and shows one line per team; only rows
 * with a problem open as fields (PD-15: errors after Save, Save stays enabled).
 */
const teams = (n: number) => (n === 1 ? "1 team" : `${n} teams`);

const en = {
  addTitle: "Add teams",
  ways: { upload: "Upload a list", paste: "Paste a list", one: "Add one team" },
  uploadHelp: "Any list works: one team per row (the team, then its players), or one player per row with a team column. You check the columns before anything is saved.",
  reading: "Reading the list…",
  // Column mapping
  columnsTitle: "Check the columns",
  columnsHint: "Guessed from the list. Change them if they’re wrong, then preview the teams.",
  theList: "The list",
  rowIs: "Each row is",
  layouts: { teams: "One team (the team, then its players)", players: "One player (grouped by the team column)" },
  teamColumn: "Team column",
  noTeamColumn: "None: I’ll type the team names",
  playerColumns: "Player columns",
  nameColumns: "Name columns (joined into one name per row)",
  column: (label: string, sample: string) => (sample && sample !== label ? `${label} (e.g. ${sample})` : label),
  noHeader: "This list has no header row, so its columns are named by letter.",
  notUsed: (labels: string[]) => `Not used: ${labels.join(", ")}`,
  previewTeams: "Preview teams",
  choosePlayers: "Choose at least one player column.",
  looseText: (n: number) => (n === 1 ? "1 line outside a table needs checking." : `${n} lines outside a table need checking.`),
  // Preview
  previewTitle: "Check the teams",
  summary: (t: number, players: number, problems: number) => `${teams(t)} · ${players === 1 ? "1 player" : `${players} players`} · ${problems === 1 ? "1 problem" : `${problems} problems`}`,
  previewHint: "Rows with a problem are open. Teams already saved stay.",
  problem: "Problem",
  editTeam: (name: string) => `Edit ${name}`,
  done: "Done",
  addRow: "Add a team row",
  removeRow: "Remove this team",
  unnamed: (n: number) => `Row ${n}`,
  save: (n: number) => `Save ${teams(n)}`,
  fixRows: "Fix the open rows before saving. Nothing has been saved yet.",
  savedTeams: (n: number) => `${teams(n)} saved.`,
  // One team by hand
  oneTitle: "Add one team",
  teamSaved: "Team saved.",
  ackRequired: "Tick the box to keep the possible duplicate.",
  teamRemoved: (name: string) => `${name} removed.`,
};

const fil: typeof en = {
  addTitle: "Magdagdag ng mga team",
  ways: { upload: "Mag-upload ng listahan", paste: "Mag-paste ng listahan", one: "Magdagdag ng isang team" },
  uploadHelp: "Puwede ang kahit anong listahan: isang team bawat row (ang team, tapos ang players), o isang player bawat row na may team column. Titingnan mo muna ang mga column bago may ma-save.",
  reading: "Binabasa ang listahan…",
  columnsTitle: "Tingnan ang mga column",
  columnsHint: "Hinulaan mula sa listahan. Palitan kung mali, tapos i-preview ang mga team.",
  theList: "Ang listahan",
  rowIs: "Bawat row ay",
  layouts: { teams: "Isang team (ang team, tapos ang players)", players: "Isang player (naka-grupo ayon sa team column)" },
  teamColumn: "Team column",
  noTeamColumn: "Wala: ita-type ko ang mga pangalan ng team",
  playerColumns: "Mga player column",
  nameColumns: "Mga name column (pinagdudugtong sa isang pangalan bawat row)",
  column: (label, sample) => (sample && sample !== label ? `${label} (hal. ${sample})` : label),
  noHeader: "Walang header row ang listahan, kaya letra ang pangalan ng mga column.",
  notUsed: (labels) => `Hindi ginamit: ${labels.join(", ")}`,
  previewTeams: "I-preview ang mga team",
  choosePlayers: "Pumili ng kahit isang player column.",
  looseText: (n) => (n === 1 ? "May 1 linya sa labas ng table na kailangang tingnan." : `May ${n} linya sa labas ng table na kailangang tingnan.`),
  previewTitle: "Tingnan ang mga team",
  summary: (t, players, problems) => `${t} team · ${players} player · ${problems} problema`,
  previewHint: "Bukas ang mga row na may problema. Mananatili ang mga team na naka-save na.",
  problem: "Problema",
  editTeam: (name) => `I-edit ang ${name}`,
  done: "Tapos na",
  addRow: "Magdagdag ng team row",
  removeRow: "Alisin ang team na ito",
  unnamed: (n) => `Row ${n}`,
  save: (n) => `I-save ang ${n} team`,
  fixRows: "Ayusin muna ang mga bukas na row bago mag-save. Wala pang na-save.",
  savedTeams: (n) => `Na-save ang ${n} team.`,
  oneTitle: "Magdagdag ng isang team",
  teamSaved: "Na-save ang team.",
  ackRequired: "I-tick ang box para panatilihin ang posibleng duplicate.",
  teamRemoved: (name) => `Inalis ang ${name}.`,
};

export const tournamentTeams = { en, fil };
