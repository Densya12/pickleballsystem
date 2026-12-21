/** Home (organizer) and time words. */

const en = {
  pageTitle: "Home",
  greeting: (name?: string) => name ? `Hi, ${name}` : "Hi there",
  newSessionDetail: (): string | undefined => "Open play",
  memberCount: (count: number) => count === 0 ? "No members yet" : count === 1 ? "1 member" : `${count} members`,
  seeAll: "See all",
  showLess: "Show less",
  liveTournament: "Live tournament",
  openTournament: "Open tournament",
  tournamentCount: (live: boolean, total: number) => live ? `Live · ${total} total` : `${total} total`,
  matchProgress: (done: number, total: number) => `${done} of ${total} matches`,
  yourCourt: "Your court",
  assignedEvents: (count: number) => count === 1 ? "1 assigned tournament" : `${count} assigned tournaments`,
  adminsOnly: "Admins only",
  account: "Account",
  live: "LIVE",
  startedAt: (time: string) => `Started ${time}`,
  openSession: (name: string) => `Open ${name}`,
  courtsLabel: "courts",
  queueLabel: "in queue",
  paidLabel: "paid",
  newSession: "New session",
  repeatLast: "Repeat",
  repeatLastOf: (name: string) => `Repeat: ${name}`,
  upcoming: "Upcoming",
  past: "Recent sessions",
  noPast: "No finished sessions yet.",
  pastLine: (date: string, players: string) => `${date} · ${players}`,
};

const fil: typeof en = {
  pageTitle: "Home",
  greeting: (name?: string) => name ? `Hi, ${name}` : "Kumusta",
  newSessionDetail: () => undefined,
  memberCount: (count: number) => count === 0 ? "Wala pang member" : `${count} na member`,
  seeAll: "Tingnan lahat",
  showLess: "Bawasan ang ipinapakita",
  liveTournament: "Live na tournament",
  openTournament: "Buksan ang tournament",
  tournamentCount: (live: boolean, total: number) => live ? `Live · ${total} lahat` : `${total} lahat`,
  matchProgress: (done: number, total: number) => `${done} sa ${total} na match`,
  yourCourt: "Court mo",
  assignedEvents: (count: number) => `${count} naka-assign na tournament`,
  adminsOnly: "Admin lang",
  account: "Account",
  live: "LIVE",
  startedAt: (time: string) => `Nagsimula ${time}`,
  openSession: (name: string) => `Buksan ang ${name}`,
  courtsLabel: "courts",
  queueLabel: "nakapila",
  paidLabel: "bayad",
  newSession: "Bagong open play",
  repeatLast: "Ulitin",
  repeatLastOf: (name: string) => `Ulitin: ${name}`,
  upcoming: "Mga susunod",
  past: "Mga nakaraang session",
  noPast: "Wala pang natapos na session.",
  pastLine: (date: string, players: string) => `${date} · ${players}`,
};

const timeEn = {
  duration: (hours: number, minutes: number) =>
    hours > 0 ? `${hours} h${minutes > 0 ? ` ${minutes} min` : ""}` : `${minutes} min`,
};
const timeFil: typeof timeEn = {
  duration: (hours: number, minutes: number) =>
    hours > 0 ? `${hours} oras${minutes > 0 ? ` ${minutes} minuto` : ""}` : `${minutes} minuto`,
};

export const home = { en, fil };
export const time = { en: timeEn, fil: timeFil };
