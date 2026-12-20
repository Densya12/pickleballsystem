import { sideOf } from "@/lib/queue/winners";

/** Doubles: 0<->1, 2<->3. */
const partnerIndex = (index: number) => (index < 2 ? 1 - index : 5 - index);

/**
 * The player's "Pwesto sa pila" screen: which state to show and where they are
 * in the queue. Pure functions, shared by the page and its tests.
 */

export type QueuePlayer = {
  id: string;
  name: string;
  status: string;
  queuePos: number;
  /** unpaid | pending | confirmed (Phase 5) */
  paymentStatus?: string;
};

/** The session's payment rule (BR6): pay_first only matters when there is a fee. */
export type CallRules = { payFirst: boolean; fee: number };
export const NO_PAYMENT_RULES: CallRules = { payFirst: false, fee: 0 };
export type RunningGame = { id: string; number: number; courtLabel: string; format: string; playerIds: string[]; quietCall?: boolean };
export type Me = { id: string; name: string; status: string; notReady: boolean; missedCall?: boolean };

/** How many eligible players a doubles court calls at once (BR7). */
export const CALL_SIZE = 4;

/**
 * "Next up" window: the next 2 eligible if every court is singles, otherwise
 * the next 4 (any doubles court takes 4).
 */
export function callSizeFor(courtFormats: readonly string[]): number {
  return courtFormats.length > 0 && courtFormats.every((f) => f === "singles") ? 2 : CALL_SIZE;
}
export const AHEAD_SHOWN = 3;

/**
 * Who can be called now. Mirrors private.eligible_players in the database:
 * queued, and with pay_first (and a fee) a pending or confirmed payment (BR14).
 * Both are checked against supabase/tests/database/eligibility_cases.inc.
 */
export function isCallable(player: Pick<QueuePlayer, "status" | "paymentStatus">, rules: CallRules = NO_PAYMENT_RULES): boolean {
  return (
    player.status === "queued" &&
    (!rules.payFirst || rules.fee === 0 || player.paymentStatus === "pending" || player.paymentStatus === "confirmed")
  );
}

/** Waiting but skipped until they pay (pay_first, fee > 0, unpaid). */
export function isHeld(player: Pick<QueuePlayer, "status" | "paymentStatus">, rules: CallRules): boolean {
  return player.status === "queued" && rules.payFirst && rules.fee > 0 && !isCallable(player, rules);
}

/**
 * Where the next group sits in the eligible line (ids in queue order): who is
 * "Next", how far the front of the line runs, and who was passed over.
 * predicted: the server's next group, [] when no group fits the levels, null
 * when unknown or not enough players (then the next `size` in queue order).
 */
export function frontOfLine(
  eligibleIds: readonly string[],
  size: number,
  predicted: readonly string[] | null | undefined,
): { next: Set<string>; end: number; passedOver: Set<string> } {
  if (!predicted) return { next: new Set(eligibleIds.slice(0, size)), end: Math.min(size, eligibleIds.length), passedOver: new Set() };
  const next = new Set(predicted.filter((id) => eligibleIds.includes(id)));
  const last = Math.max(-1, ...eligibleIds.map((id, i) => (next.has(id) ? i : -1)));
  const end = Math.min(eligibleIds.length, Math.max(size, last + 1));
  // With a group: everyone ahead of its last player who isn't in it. No group: the front waits for one.
  const passedOver = new Set(eligibleIds.slice(0, next.size > 0 ? last + 1 : end).filter((id) => !next.has(id)));
  return { next, end, passedOver };
}

export type QueueInfo = {
  /** #N in line among everyone waiting (queued and paused), BR5 order. */
  position: number;
  /** Within the next 4 (or 2) eligible: "Sa susunod na bakanteng court ka na". */
  nextUp: boolean;
  /** Up to 3 names right before the player, in queue order. */
  ahead: string[];
  /** D25: not in the next group although someone behind them is (or no group fits): waiting for a level group. */
  passedOver: boolean;
};

export function queueInfo(
  players: readonly QueuePlayer[],
  meId: string,
  callSize = CALL_SIZE,
  rules: CallRules = NO_PAYMENT_RULES,
  /** D25: the group the server will call next (queue_preview); null: the next 4 (or 2) eligible. */
  predicted: readonly string[] | null = null,
): QueueInfo | null {
  const waiting = players
    .filter((p) => p.status === "queued" || p.status === "paused")
    .sort((a, b) => a.queuePos - b.queuePos);
  const index = waiting.findIndex((p) => p.id === meId);
  if (index < 0) return null;

  const before = waiting.slice(0, index);
  const front = frontOfLine(
    waiting.filter((p) => isCallable(p, rules)).map((p) => p.id),
    callSize,
    predicted,
  );
  return {
    position: index + 1,
    nextUp: front.next.has(meId),
    ahead: before.slice(-AHEAD_SHOWN).map((p) => p.name),
    passedOver: front.passedOver.has(meId),
  };
}

export type PwestoState =
  | { kind: "ended" }
  | { kind: "left" }
  | ({ kind: "queued" } & QueueInfo)
  | { kind: "paused"; position: number }
  /** D26 Wait for me: won and stays on the court until the organizer calls the next game. */
  | { kind: "staying"; courtLabel: string; partnerName: string | null }
  | {
      kind: "playing";
      gameId: string;
      courtLabel: string;
      /** singles: withNames is the 1 opponent; doubles: the other 3. */
      format: string;
      withNames: string[];
      /** D25: the player's side (0 = left, team 1) and partner (doubles). */
      side: 0 | 1;
      partnerName: string | null;
      notReady: boolean;
    };

export function pickPwestoState(input: {
  sessionStatus: string;
  me: Me | null;
  players: readonly QueuePlayer[];
  games: readonly RunningGame[];
  /** From callSizeFor(court formats); defaults to doubles (4). */
  callSize?: number;
  rules?: CallRules;
  /** D25: the server's next group (queue_preview), when known. */
  predicted?: readonly string[] | null;
  /** D26: winners staying on an empty court (Wait for me), per court. */
  staying?: readonly { courtLabel: string; playerIds: readonly string[] }[];
}): PwestoState {
  const { sessionStatus, me, players, games, callSize = CALL_SIZE, rules = NO_PAYMENT_RULES, predicted = null, staying = [] } = input;
  if (sessionStatus === "ended") return { kind: "ended" };
  if (!me || me.status === "left") return { kind: "left" };

  if (me.status === "playing") {
    const game = games.find((g) => g.playerIds.includes(me.id));
    if (game) {
      const names = new Map(players.map((p) => [p.id, p.name]));
      return {
        kind: "playing",
        gameId: game.id,
        courtLabel: game.courtLabel,
        format: game.format,
        // The others, in position order (D25: two teams, 1-2 vs 3-4).
        withNames: game.playerIds.filter((id) => id !== me.id).map((id) => names.get(id) ?? "?"),
        side: sideOf(game.playerIds.indexOf(me.id), game.format),
        partnerName: game.format === "singles" ? null : (names.get(game.playerIds[partnerIndex(game.playerIds.indexOf(me.id))]) ?? null),
        notReady: me.notReady,
      };
    }
    const stay = staying.find((s) => s.playerIds.includes(me.id));
    if (stay) {
      const partner = stay.playerIds.find((id) => id !== me.id);
      return { kind: "staying", courtLabel: stay.courtLabel, partnerName: partner ? (players.find((p) => p.id === partner)?.name ?? null) : null };
    }
  }

  const info = queueInfo(players, me.id, callSize, rules, predicted);
  if (me.status === "paused") return { kind: "paused", position: info?.position ?? 0 };
  return { kind: "queued", ...(info ?? { position: 0, nextUp: false, ahead: [], passedOver: false }) };
}
