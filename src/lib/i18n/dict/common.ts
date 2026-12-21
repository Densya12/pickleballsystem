/** Shared words, status names (one per state, D19), levels and choices. */

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const en = {
  appDescription: "Queue, rotation and payments for pickleball open play.",
  loading: "Loading…",
  back: "Back",
  save: "Save",
  saving: "Saving…",
  saved: "Saved.",
  /** T7 pattern C: on the Save button for 2 s after a save, next to a check mark. */
  savedShort: "Saved",
  /** T7 pattern C: above Save when the request never reached the server. */
  saveNetworkError: "Couldn't save. Check your connection and try again. Your changes are still here.",
  cancel: "Cancel",
  close: "Close",
  done: "Done",
  retry: "Try again",
  optional: "(optional)",
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Couldn't copy. Press and hold the text to copy it.",
  free: "Free",
  formError: "Some fields need fixing. Check the ones marked in red.",
  genericError: "Something went wrong. Try again.",
  ownerOnly: "Only the club owner can change this.",
  courts: (n: number) => plural(n, "court", "courts"),
  players: (n: number) => plural(n, "player", "players"),
  games: (n: number) => plural(n, "game", "games"),
  minutes: (n: number) => `${n} min`,
  feedback: "Send feedback",
};

const fil: typeof en = {
  appDescription: "Pila, rotation at bayad para sa pickleball open play.",
  loading: "Sandali lang…",
  back: "Bumalik",
  save: "I-save",
  saving: "Sine-save…",
  saved: "Na-save na.",
  savedShort: "Na-save",
  saveNetworkError: "Hindi na-save. I-check ang internet mo at subukan ulit. Nandito pa rin ang mga binago mo.",
  cancel: "Huwag",
  close: "Isara",
  done: "Tapos na",
  retry: "Subukan ulit",
  optional: "(optional)",
  copy: "Kopyahin",
  copied: "Nakopya na",
  copyFailed: "Hindi makopya. Pindutin nang matagal ang text para kopyahin.",
  free: "Libre",
  formError: "May mali sa form. I-check ang mga naka-pula.",
  genericError: "May problema. Subukan ulit.",
  ownerOnly: "Ang owner lang ang pwedeng magbago nito.",
  courts: (n: number) => plural(n, "court", "courts"),
  players: (n: number) => plural(n, "player", "players"),
  games: (n: number) => plural(n, "laro", "laro"),
  minutes: (n: number) => `${n} min`,
  feedback: "Magpadala ng puna",
};

/** Bottom tab bars (D19). */
const navEn = {
  mainMenu: "Main menu",
  home: "Home",
  members: "Members",
  settings: "Settings",
  session: "Session",
  courts: "Courts",
  queue: "Queue",
  queueCount: (n: number) => `Queue · ${n}`,
  payments: "Payments",
  more: "More",
  needsAction: (n: number) => `${n} to act on`,
  // Admin polish (section G): the laptop sidebar.
  club: "Club",
  platformAdmin: "Platform admin",
  beta: "Beta",
  collapseSidebar: "Collapse sidebar",
  expandSidebar: "Expand sidebar",
};
const navFil: typeof navEn = {
  mainMenu: "Main menu",
  home: "Home",
  members: "Members",
  settings: "Settings",
  session: "Session",
  courts: "Courts",
  queue: "Pila",
  queueCount: (n: number) => `Pila · ${n}`,
  payments: "Bayad",
  more: "Iba pa",
  needsAction: (n: number) => `${n} na aasikasuhin`,
  club: "Club",
  platformAdmin: "Platform admin",
  beta: "Beta",
  collapseSidebar: "Paliitin ang sidebar",
  expandSidebar: "Palakihin ang sidebar",
};

/** One word per state, everywhere (D19); the last four are v22's tournament words (with a dot). */
const statusEn = {
  unpaid: "Unpaid",
  resting: "Resting",
  notReady: "Not ready",
  toCheck: "To check",
  paid: "Paid",
  received: "Received",
  playing: "Playing",
  live: "Live",
  draft: "Draft",
  ended: "Ended",
  ready: "Ready",
  finished: "Finished",
  free: "Free",
  called: "Called",
};
const statusFil: typeof statusEn = {
  unpaid: "Bayad muna",
  resting: "Pahinga",
  notReady: "Hindi pa handa",
  toCheck: "I-check",
  paid: "Bayad na",
  received: "Natanggap",
  playing: "Naglalaro",
  live: "Live",
  draft: "Draft",
  ended: "Tapos na",
  ready: "Handa na",
  finished: "Tapos na",
  free: "Bakante",
  called: "Tinawag",
};

/** Level 1-5 (D25): a pickleball rating like the stars in other club apps, or not set. */
const levelsEn = {
  level: (n: number) => `Level ${n}`,
  /** The "Not sure" choice in the picker. */
  unsure: "Not sure",
  /** A player with no level, on rows and badges. */
  notSet: "Not set",
  hint: "Same as your stars in your club app.",
  /** D30: what each level means, 1-5 (one shared source for every level picker). */
  descriptions: [
    "New to pickleball: learning to serve and keep a rally going.",
    "Can rally and keep score; still learning the kitchen.",
    "Steady rallies; dinks and plays at the net on purpose.",
    "Strong all-round: places shots, quick at the net, few errors.",
    "Tournament level: plays in leagues or tournaments.",
  ] as readonly string[],
  /** Level ranges in banners and previews: "level 3", "levels 2–4". */
  band: (lo: number, hi: number) => (lo === hi ? `level ${lo}` : `levels ${lo}–${hi}`),
  /** Before "group": "a level 2–4 group". */
  groupBand: (lo: number, hi: number) => (lo === hi ? `level ${lo}` : `level ${lo}–${hi}`),
  change: "Level",
  changeTitle: (name: string) => `${name}'s level`,
  save: "Save level",
  changed: (name: string, level: string) => `${name} is now ${level}.`,
};
const levelsFil: typeof levelsEn = {
  level: (n: number) => `Level ${n}`,
  unsure: "Hindi sigurado",
  notSet: "Wala pang level",
  hint: "Kapareho ng stars mo sa club app mo.",
  descriptions: [
    "Bago pa lang: nag-aaral pa mag-serve at magtuloy ng rally.",
    "Kaya nang mag-rally at magbilang ng score; inaaral pa ang kitchen.",
    "Tuloy-tuloy ang rally; marunong mag-dink at maglaro sa net.",
    "Malakas sa lahat: may direksyon ang tira, mabilis sa net, kaunti ang mali.",
    "Pang-tournament: sumasali sa liga o tournament.",
  ],
  band: (lo: number, hi: number) => (lo === hi ? `level ${lo}` : `level ${lo}–${hi}`),
  groupBand: (lo: number, hi: number) => (lo === hi ? `level ${lo}` : `level ${lo}–${hi}`),
  change: "Level",
  changeTitle: (name: string) => `Level ni ${name}`,
  save: "I-save ang level",
  changed: (name: string, level: string) => `${level} na si ${name}.`,
};

const choicesEn = {
  doubles: "Doubles",
  singles: "Singles",
  allOff: "All off",
  /** QA-13: "All off" says who goes, by the courts' formats. */
  allOffDescription: "All four go to the back of the queue",
  allOffDescriptionSingles: "Both go to the back of the queue",
  allOffDescriptionMixed: "Everyone on court goes to the back of the queue",
  winnersStay: "Winners stay",
  winnersStayDescription: "Up to 2 games in a row",
  /** D25 presets: who plays together. */
  mixed: "Mixed",
  mixedDescription: "Levels within 1 of each other, with new partners",
  /** D29 */
  balanced: "Balanced teams",
  balancedDescription: "Levels can mix. Teams are made even.",
  sameLevel: "Same level",
  sameLevelDescription: "Everyone at the same level, with new partners",
  /** Under Same level (New session, Settings, More): it can stall courts. */
  sameLevelNote: "Courts may wait for a same-level group. Mixed works best for most sessions.",
  fairLine: "Fair line",
  fairLineDescription: "Strict queue order; levels aren't used",
  /** D26: what Done does next. */
  waitForMe: "Wait for me",
  waitForMeDescription: "After Done the court waits until you tap Call",
  autoCall: "Call next automatically",
  autoCallDescription: "Done calls the next group right away",
  points: (n: number) => `${n} points`,
  duesPaid: "Dues paid",
  duesUnpaid: "Dues unpaid",
  duesNone: "No dues",
};
const choicesFil: typeof choicesEn = {
  doubles: "Doubles",
  singles: "Singles",
  allOff: "Lahat aalis",
  allOffDescription: "Babalik ang apat sa dulo ng pila",
  allOffDescriptionSingles: "Babalik ang dalawa sa dulo ng pila",
  allOffDescriptionMixed: "Babalik lahat ng nasa court sa dulo ng pila",
  winnersStay: "Mananatili ang nanalo",
  winnersStayDescription: "Hanggang 2 sunod na laro lang",
  mixed: "Halo-halo",
  mixedDescription: "Magkakalapit ang level (±1), iba-ibang kasama",
  balanced: "Pantay na teams",
  balancedDescription: "Puwedeng magkahalo ang level. Pinapantay ang dalawang team.",
  sameLevel: "Parehong level",
  sameLevelDescription: "Pare-pareho ang level, iba-ibang kasama",
  sameLevelNote: "Puwedeng maghintay ang court hanggang may grupong pareho ang level. Mas bagay ang Halo-halo sa karamihan ng session.",
  fairLine: "Sunod sa pila",
  fairLineDescription: "Sunod lang sa pila; hindi ginagamit ang level",
  waitForMe: "Hintayin ako",
  waitForMeDescription: "Pagka-Done, maghihintay ang court hanggang i-tap mo ang Call",
  autoCall: "Kusang tawagin ang susunod",
  autoCallDescription: "Pagka-Done, tatawagin agad ang susunod na grupo",
  points: (n: number) => `${n} points`,
  duesPaid: "Bayad ang dues",
  duesUnpaid: "Hindi pa bayad ang dues",
  duesNone: "Walang dues",
};

export const common = { en, fil };
export const nav = { en: navEn, fil: navFil };
export const status = { en: statusEn, fil: statusFil };
export const levels = { en: levelsEn, fil: levelsFil };
export const choices = { en: choicesEn, fil: choicesFil };
