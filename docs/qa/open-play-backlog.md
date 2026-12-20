# Open play backlog (parked ideas)

Ideas for open play that are parked, not planned. Each entry says where it came from, what already
exists, and what has to be decided before it can be built. Moving one into a phase needs Kenji's
go-ahead and its own decision in `docs/SPEC.md`.

## Session win rate + Top 3

- **Source:** user suggestion, Dec 2026.
- **What exists:** Standings already has W/L, games and rank.
- **Open decisions:**
  - Ranking: by wins (win % as a column), or by win % with a minimum number of games.
  - Where to show it: the player's Standings, the organizer's Games & standings, the end-of-session
    Summary.
  - An organizer switch to hide it.
- **When:** after the Jan 24 event.

## Game timer and time-left calls

- **Source:** Tish, organizer of a club that runs its own open play in a rented venue, tested Pilaball Dec 14–16, 2026.
- **What exists:** Courts shows elapsed time. Tagatawag reads court calls. Phase 16 in [SPEC](../SPEC.md#phase-16--game-timer) sketches a countdown.
- **Open decisions:** Which durations to offer, when the clock starts, which time-left cues Tagatawag reads, and how to handle pauses and offline clocks.
- **When:** After the Jan 24 event, separately from OP1 and OP2.

## Result when time runs out with a tie

- **Source:** Tish, organizer of a club that runs its own open play in a rented venue, tested Pilaball Dec 14–16, 2026.
- **What exists:** The organizer records the result using the existing winner picker. There is no time-up result rule in the app.
- **Open decisions:** The venue may use serving team wins, next point wins, or another house rule. Kenji decided the app only says “Time” and records what the organizer chooses. No tie rule will be encoded.
- **When:** When the separate timer is designed.

## Organizer replacement on court or in the queue

- **Source:** Tish, organizer of a club that runs its own open play in a rented venue, tested Pilaball Dec 14–16, 2026.
- **What exists:** A player can flag Not ready and staff can replace that player. Staff can also rearrange the existing doubles sides.
- **Open decisions:** Replacement selection, the outgoing player's return position, and result credit when play has started. See the [OP1 spec](../specs/OP1-organizer-control.md).
- **When:** Proposed for OP1 after the Jan 24 event, pending Kenji's decisions.

## Absent players stay eligible when they forget to take a break

- **Source:** Tish, organizer of a club that runs its own open play in a rented venue, tested Pilaball Dec 14–16, 2026.
- **What exists:** Players and organizers can pause a waiting entry. A player who leaves the venue without tapping anything can still be called.
- **Open decisions:** How the organizer marks a no-show, where the player returns, what to do if nobody can replace them, and whether any timeout should act automatically.
- **When:** Proposed for OP1 after the Jan 24 event, pending Kenji's decisions.

## Change the number of courts during a live session

- **Source:** Tish, organizer of a club that runs its own open play in a rented venue, tested Pilaball Dec 14–16, 2026.
- **What exists:** New session sets the initial count. Live staff controls can change rotation, next-call mode, matchmaking, and the format of an empty court. Tish's example was going from two courts to one when it rains.
- **Open decisions:** Let the current game finish, close immediately and return the players to the front, or support both. Phase 15b covers the wider settings question. [SPEC](../SPEC.md#phase-15b--edit-session-details)
- **When:** Optional OP2 after OP1, pending its own approval.

## Find saved player names in the next session

- **Source:** Tish, organizer of a club that runs its own open play in a rented venue, tested Pilaball Dec 14–16, 2026.
- **What exists:** Home has Members. Queue can save an entry as a member. During a live session, Add players › Walk-in › From members finds saved names and levels. Tish did not find or use it.
- **Open decisions:** Watch an organizer start a second session to find where the path breaks down. Then decide whether the existing entry needs clearer wording or a shortcut.
- **When:** Discovery after the Jan 24 event. Separate from OP1 and OP2.
