# OP1 organizer control

**Status:** OP1 approved for implementation. OP2 is out of scope and remains open. [Backlog](../qa/open-play-backlog.md) · [Source audit](../qa/2026-12-open-play-op1-audit.md)

**Approved principle. The organizer is the final authority.** Player self-service remains a shortcut. A player can say Not ready, Take a break or I'm back for their own entry. Those actions neither confirm physical presence nor change someone else's assignment. The organizer can record what actually happened and correct it under the same server rules on every device.

## Decisions

| ID | Status | Outcome |
|---|---|---|
| A1 | Decided (Kenji, Dec 20) | Swap places. The absent player is paused at the replacement’s former queue position. Without a replacement they keep their own former position. I’m back and staff Resume keep that saved position. |
| A2 | Decided (Kenji, Dec 20) | Only the organizer’s Not here tap. No automatic timeout. |
| A3 | Decided (Kenji, Dec 20) | With no eligible replacement, pause the absent player and cancel the call before the first rally. Return the rest to the front in call order. |
| A4 | Decided (Kenji, Dec 20) | In Wait for call, call the replacement immediately on the Not here tap. |
| B1 | Decided (Kenji, Dec 20) | Replace any court player. The outgoing player takes the replacement’s former position and retains a break if already paused. |
| B2 | Decided (Kenji, Dec 20) | Suggest using the existing eligible selector. Staff may choose any other eligible player. |
| B3 | Decided (Kenji, Dec 20) | Credit the final lineup if play already has a score. Require clear confirmation and log the replacement in events. |
| C1 | Decided (Kenji, Dec 20) | One-tap Pause and Remove on waiting rows. Remove uses the existing 30-second last-action Undo. Resume reverses Pause. |
| C2 | Decided (Kenji, Dec 20) | Not here, Replace and court changes require signal. Existing queue-only offline replay stays as is. |
| D1–D2 | Deferred | Court closure and resizing are outside OP1. The OP2 proposal remains open. |

The timer and venue tie rule are outside these phases. At a timed session the organizer remains responsible for the result. The future timer says “Time” and records the chosen outcome under Kenji's decision.

## Shared rules for OP1

- Use the current open-play session authorization at the action and database layers. A new staff RPC is `SECURITY DEFINER` with an empty search path and explicit grants. Check organizer account, session staff scope, live status, current court/game/slot and the latest eligible player rows while holding the existing session lock. Keep owner-only player RPCs. The UI shows a stale update as a prompt to refresh the lineup.
- Keep status and queue order separate. Queue front still means earliest eligible order. A paused player at the front remains skipped. Preserve payment rows, private references, member links and games already finished. B2's deliberate override must be logged and cannot make an ineligible player callable.
- Pass a client operation ID for network-ambiguous online changes. Reject stale expected state. The same operation ID can return the original outcome without calling a second player. Do not replay court changes automatically. For current offline queue actions, retain the existing refusal when the player was called before replay. Review stale intents when a row resumes, leaves or changes identity before replay.
- For inverse actions use the current last-event undo window and change counter. Record the exact game, court and player fields touched, including any queue positions, skip counts and streak or stayer changes. Require the exact event token before undoing a new operation so an old toast cannot reverse a different decision. After any conflicting edit, reject the inverse rather than restore an old roster. Do not reverse later results or payments.
- Existing Realtime subscriptions can refresh the clients after committed row changes. Every phone can recover the latest state on reload or reconnect. Preserve NF9 live updates and NF14 privacy. Publish no reason or financial details for other players. Keep caller speech based on committed calls and scoped to open play.
- Use existing word-labeled buttons, status text, dialogs and focus return. Minimum 44×44 px targets. Include the relevant name and court in accessible names, use a live region for saved/error and action reversal, and keep action-specific text readable at 360/390/430 px and 200% in both themes and languages. Every row action is available by touch and keyboard without a swipe.

## OP1-a · Presence at call

**Organizer phone.** On a court, open **Manage players** and tap **Not here** next to the missing player before the first rally. If an eligible substitute exists, keep the other players and fill just that slot in one transaction. Reuse the compatible-group selection with the longest-waiting eligible fallback, as the flagged-swap path does today. If there is nobody eligible, pause the absent player and cancel the unstarted call in that same transaction. Return the other players to the front in original call order. Show the new lineup or the next step and an Undo affordance. Use **Replace player** for changes to a game already under way.

**Player phone.** The outgoing player loses the court alert and sees On break with I'm back, including after a reload. The incoming player sees You're up and the correct court. When a call is cancelled, the other players see their restored waiting places. The returning player or staff can resume the entry at its saved position. A removed entry must check in again through the current flow.

**State and data.** With a substitute, outgoing `playing → paused` at the substitute’s former `queue_pos`; incoming `queued → playing`; clear stale Not ready flags as applicable. With none, outgoing pauses at their own former place and remaining players move `playing → queued`. Make the court call-ready without issuing a partial call. The `open_play_control` RPC in Not here mode verifies the current assignment and records the organizer's pre-rally confirmation through the one-tap command and audit event. There is no reliable stored physical start time today. Put the pre-first-rally condition next to the action and tell organizers to use replacement after play starts. For the cancellation path recommend a `voided_at` marker on the provisional game, an audited reason, and cleared current pointer/stayers. Set the game's ended timestamp without a winner, so the current partial unique index allows the next game on that court. Never count that game as played or use it for past-partner/rotation calculations. Cover the log, standings, summary and exports. The **OP1 migration is needed** for the RPC, void marker, historical filters and Undo. Reuse paused state and existing own/staff resume RPCs, with the absence reason restricted to the affected player and staff, never a public status.

**Realtime, speech and Undo.** Publish no new public absence detail. Accept the existing full updated roster as the substitute call and speak it once per committed call. Cancellation and pause alone stay silent. Prevent stale speech waiting in the browser queue from reading a cancelled assignment. Undo restores the affected lineup and queue/streak state only while safe. Suppress a passive re-announcement from Undo. An explicit Call again can notify the player anew, including when the restored game ID was already acknowledged. If the venue has acted on the newer call, use a fresh organizer decision rather than relying on automated speech to retract it.

**Copy.** EN / TL pairs

| Use | English | Taglish |
|---|---|---|
| Court action | Not here | Wala rito |
| Action context | Before the first rally | Bago ang unang rally |
| Staff feedback | {name} is on break. {replacement} is called to {court}. | Naka-break si {name}. Tinawag si {replacement} sa {court}. |
| No replacement | No one is available. {court} is free, and the other players are back in line. | Walang puwedeng pumalit. Bakante ang {court}, at nakabalik sa pila ang iba. |
| Player | On break · I'm back | Naka-break · Balik na ako |
| Tagatawag | {court}, {names}. | {court}, {names}. |

**Accessibility, tests and risk.** Keep one button per named roster row, with a focusable court heading if the roster disappears. Unit test eligibility, same-position resume, dedupe and alert cancellation. pgTAP covers authorized staff and rejected player/other-club roles, singles/doubles, no candidate, both call modes, repeats, Undo and simultaneous finish/resume. Browser coverage uses two player phones and a staff phone, including missed Realtime, Tagatawag enabled, and reconnection. Main risk is a physical game already being played when staff taps Not here. Use the court-side instruction, the distinct replacement action and a logged correction path. **Estimate:** 2.5–4 engineering days including tests.

## OP1-b · Organizer replacement and Undo

**Organizer phone.** Open **Manage players** on a court or the details for a queued/paused row, then tap **Replace player**. Show the outgoing name and suggested incoming eligible player. Search other eligible waiting players by name if needed. Confirm the two names and destination. On court the incoming player takes that same side and slot. A paused outgoing queue entry keeps its break. The reserved-winners row also supports replacing a stayer before the next call. Keep side swap for rearranging people already in the same doubles game.

**Player phone.** The replaced court player sees their queue place again. The newcomer is called when put in a current game. Replacing a reserved winner reserves the newcomer's slot and tells them to wait for Call. A queue-only replacement simply updates both places and their next-up cues. A queue-only replacement exchanges the two positions while preserving each player’s status. A court replacement after a rally carries score/result credit for the lineup at Finish. Before saving, state that choice plainly so a staff member can cancel if the court needs a different handling.

**State and data.** The `open_play_control` RPC in Replace mode. Update `games.player_ids` in place during a live game and preserve slot count, format and side. Update `stayed_ids` and the court streak if replacement breaks the recorded incumbent winning side, so BR11 cannot count a new side as the same winners. If replacing a reserved stayer, update only the reserved court array and involved status/position; match history stays intact. In a queue move exchange the stored ranks, with no identity or payment changes. Validate the target and incoming eligibility again in the same transaction. If the next eligible candidate changes or disappears, show the refreshed picker. The migration supplies `undo_open_play_control`, which reuses the `undo_last` guards and also checks the exact operation ID. No new status or table planned for this part. Keep `swap_not_ready` compatible and use its flagged intent for existing callers.

**Realtime, speech and Undo.** Court roster changes refresh winner choices and invalidate a stale open winner picker on another device. Existing player alerts follow committed assignment changes. Tagatawag reads the changed active lineup once. Queue moves and reservation changes are silent until an actual Call. Undo returns both players to their exact prior places and restores the court snapshot under the shared guard.

| Use | English | Taglish |
|---|---|---|
| Staff action | Replace player | Palitan ang player |
| Picker | Choose a replacement for {name} | Pumili ng papalit kay {name} |
| Queue feedback | {name} takes the replacement’s old place. | Nasa dating puwesto ng kapalit si {name}. |
| Live result warning | The players on court when you finish get credit for this game. | Sa mga player na nasa court pag tinapos mo ang game mapupunta ang resulta. |
| Failure | The lineup changed. Check the court and try again. | Nagbago ang lineup. I-check ang court at subukan ulit. |
| Tagatawag | {court}, {names}. | {court}, {names}. |

**Accessibility, tests and risk.** Focus the picker title on open and the updated row or court heading on close. Show visible names for the slot and destination. Unit test queue ordering, absent candidate and winner-selection invalidation. pgTAP tests any active slot, stayer and queue swap, foreign/paused/unpaid candidate rejection, two simultaneous calls, no duplicated membership, recorded stats, stale revisions and Undo. Browser coverage includes both doubles sides, singles, cross-phone redraw, stale winner selection and Tagatawag dedupe. Main risk is wrong credit after a post-start replacement. Confirm the final-lineup rule and keep historical matches immutable. **Estimate:** 2–3 engineering days including tests.

## OP1-c · Fast queue actions

**Organizer phone.** Each waiting row exposes **Pause** or **Resume** and **Remove**, with the player name in accessible labels. For the proposed one-tap Remove, retain the current soft removal and show Undo immediately after the server accepts it. Keep deeper level/member actions in the sheet. Do not present queue-only actions for a current game. Offline taps that the outbox accepts say Pending until replay settles.

**Player phone.** Pause shows On break with I'm back. Resume returns to the saved place. Remove takes the player out of the live queue and shows the existing left/check-in flow on refresh. If a removed player checks back in before Undo, the intervening write invalidates the old undo.

**State, data and sync.** Use `pause_player`, `resume_player`, `remove_player` and existing `undo_last`. Queued ↔ paused preserves the position; queued/paused → left via Remove. Current replay and status guards stay active. Use Resume as the direct reversal for Pause. No extra migration for the shortcuts. Tagatawag stays silent for these queue-only changes. The next actual call uses the updated eligible order.

| Use | English | Taglish |
|---|---|---|
| Row actions | Pause {name} / Resume {name} / Remove {name} from queue | I-pause si {name} / Ibalik si {name} sa pila / Alisin si {name} sa pila |
| Feedback | {name} was removed from the queue. Undo | Inalis si {name} sa pila. I-undo |
| Refusal | {name} is already on court. Check Courts. | Nasa court na si {name}. I-check ang Courts. |

**Accessibility, tests and risk.** Separate Remove from Pause, reserve space for feedback above the tab bar, and move focus to the next visible row after removal. Test accidental removal/Undo, one-tap targets at 200%, action in both languages, offline pending and a competing call that refuses replay. Main risk is a wrong tap on a dense list. Keep named feedback, Undo, touch targets, and keyboard access visible. **Estimate:** 0.5–1 engineering day. **OP1 total:** 5–8 engineering days including combined regression and integration work, assuming the proposed decisions.

## OP2 · Live court reduction and reopening

**Organizer phone.** In More › Session details, choose the existing numbered court to close. **Finish then close** changes an occupied court to Closing. Done records that result normally, then closes the court without generating another call or holding winners there. A free court closes immediately. If it has reserved winners and no current game, release those players to the front before closing. **Close now** asks for confirmation, voids any unfinished game without a result, and returns its players or reserve group to the front in order. Finished games remain readable. Staff can cancel a pending closure or reopen a closed court with its original number and format. Keep at least one court open. To stop play everywhere use the existing End session flow.

**Player phone and Tagatawag.** On an occupied Closing court, show “Finish this game” until the result. After immediate closure, those players see their waiting places. Closed courts are marked Closed or disappear from the active grid with a count update. Current history keeps the label. Tagatawag may say “{court} is closed” once after a committed closure if enabled. It does not read a queued call that was cancelled. An ordinary call on a reopened court speaks the lineup as usual.

**State, data and sync.** Proposed `courts.availability` with `open → closing → closed` and `closing/closed → open`. Preserve the row and `games.court_id`. Keep the original setup count and the existing format-persistence behavior as the repeatable plan and derive live open capacity from availability. Exclude closing and closed courts from new call selection/format choices. A closing court accepts its one final result under the same lock. At closure clear parked winners, streak, wait time and current pointer, and move the players atomically as appropriate. Reuse OP1's void semantics for Close now. If OP2 is approved separately, add a **new migration** and an organizer/staff-scoped `change_open_play_court_availability` RPC. Update current court projections and the latest call, finish, format, end and preview functions from their current bodies. Realtime sends availability through existing court notifications; RLS still controls the projection. A pending close can be cancelled, and reopening changes availability only. Undo of a game finish on a closing court must restore the matching closure snapshot or refuse as stale. Close now should require confirmation and log the void instead of offering a broad Undo that could resurrect a lineup after the next call.

| Use | English | Taglish |
|---|---|---|
| Staff choice | Finish then close / Close now | Tapusin muna bago isara / Isara ngayon |
| Status | Closing after this game / Closed | Isasara pagkatapos ng game / Sarado |
| Reversal | Cancel closing / Reopen {court} | Huwag munang isara / Buksan ulit ang {court} |
| Confirm | This game ends without a result. Its players go to the front of the line. | Matatapos ang game nang walang resulta. Mauuna sa pila ang mga player nito. |
| Tagatawag | {court} is closed. | Sarado na ang {court}. |

**Accessibility, tests and risk.** Keep the current state and court name in the confirmation title. Closing uses text as well as color. Return focus to the court or updated capacity notice. Test a 2 → 1 → 2 rain scenario, closing a free/playing/reserved court, exactly one closure under concurrent Finish/Close/Call, last open court guard, Undo/stale replay, singles/doubles and both rotations/call modes. Assert no cascades, no stranded playing entries, preserved finished counts/CSV, and correct player and speech recovery on reconnect. Main risk is finishing a court and immediately starting a game on it. Guard both selection and launch within the lock. **Estimate:** 3–5 engineering days after OP1, separate approval and PR.

## Shared code and acceptance

Use `CourtCard`, `CourtsView`, `QueueView`, `SessionFrame`, the open-play actions and read models, and the player pages as the implementation boundaries. `live.ts` and `player.ts` own the new open-play copy. Keep tournament-specific data, permissions, presentation and scoring unchanged. Shared UI primitives, i18n, the speech queue and outbox storage/replay are regression surfaces. Reuse them without changing their global behavior wherever feasible. See the [audit's implementation map](../qa/2026-12-open-play-op1-audit.md#implementation-impact-for-items-3-4-and-5).

Before accepting an implementation, demonstrate the organizer can pause an absent player and refill one slot in one tap even when nobody used self-service. Verify no double assignment, queue loss, or change to completed matches under two organizers and two player phones. Use dummy names and example.com accounts. Add the targeted unit, pgTAP, Playwright and layout coverage above and run the repository's implementation checks on isolated infrastructure. These are acceptance checks for a later implementation.
