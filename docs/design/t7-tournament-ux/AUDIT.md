# T7 audit: tournament mode and app-wide polish

Dec 4, 2026 · branch `phase-t7-tournament-ux` (from `main` a1879e7) · Claude Code

Hands-on walk through the real app with dummy data, run locally (production build, local
Supabase, `example.com` accounts). It checks [REFERENCE-polish.md](REFERENCE-polish.md) against
what the screens actually do. The proposal that answers it is [PROPOSAL.md](PROPOSAL.md).

## How it was tested

- **Event:** "Kapatid Cup 2026 (T7 audit dummy)", 32 barangay teams of 2, 8 pools of 4, top 2 to a
  Round of 16. Event rules for the walk-through: 4 courts, best of 3 to 11, win by 2, side-out,
  10-minute rest during the pool-play snapshot.
- **Path:** create a draft → paste 32 teams → random draw → confirm → desk settings → arrivals →
  two signed-in scorers on courts 1–2 → 20 pool matches → live snapshot (2 playing, 1 called,
  1 free, 4 teams not here yet) → publish the board → finish pool play → confirm rules and bracket
  **through the UI** → Round of 16 → champion. Most points were sent through the same RPCs the
  screens use, to reach each stage quickly; every screen was then opened as a person would.
- **Viewports:** phone 390×844 first, then 320×568, landscape 844×390, tablet 768×1024,
  desktop 1440×900, TV 1920×1080. English, light theme. Codex's QA already swept
  Taglish/dark/7 viewports for overflow, so this audit focuses on navigation and flow.
- **Open play:** a dummy club for Home, Settings › Club details (save, errors, `+63` number) and
  member edit.
- **Measured:** page height in phone screens (scroll height ÷ 844), where each section starts, and
  whether feedback is in view after an action. The audit scripts live outside the repo; no app
  code, test or migration was changed.

Screenshots are in [img/](img/). Phone shots are 390 px wide.

## Severity and who it affects

| Rating | Meaning |
| --- | --- |
| **P0** | Blocks an event-day task, or can produce a wrong result |
| **P1** | Makes a frequent event-day task slow or error-prone; a teammate would likely need help |
| **P2** | Confusing or slow, but there is a way through |
| **P3** | Polish |

Roles: **Desk** (platform admin running the event), **Scorer** (signed-in court scorer),
**Spectator** (public phone and TV), **Open play** (club organizer).

No P0 found: every task can be finished, and no wrong result was seen. Codex's QA found the same.

## The numbers

| Screen (390×844) | Length | Notes |
| --- | ---: | --- |
| Tournament home, any stage | 3.2 screens | 4 buttons + full roster; identical from draw to champion |
| Draft with 32 teams | 6.3 screens | Add, Upload and Paste all open at once |
| Paste preview, 32 rows | 13.6 screens | Every row is two editable fields; Save is at the very bottom |
| Draw preview, 8 pools | 5.7 screens | |
| **Desk, before play** | **10.7 screens** | Opens on the settings form |
| **Desk, pool play** | **26.6 screens** | 43.7 at 320 px; 18.4 on tablet; 20.3 on desktop |
| **Desk, knockout** | **33.8 screens** | 55.4 at 320 px. Grows with every finished match and the audit log |
| Standings and knockout | 11.3 → 13.8 screens | 25–29 screens while an impact preview is open |
| Scorer screen | 2.3 screens | 4.6 screens in landscape |
| Public board, Standings view | 5.8 screens | |

Where things sit on the desk during pool play (from the top of the page):

| Section | Starts at |
| --- | ---: |
| Event settings | 0.9 screens |
| Arrival check-in | 1.5 screens |
| Court scorers | 4.1 screens |
| **Courts and calls** (the most-used part) | **4.8 screens** |
| Scheduled matches (where Call is) | 6.5 screens |
| Finished | 9.7 screens |
| Score audit | 16.1 screens |

Confirming the knockout through the UI took **5 taps for the rules and 5 for the bracket**, each
followed by a scroll of about 8,000 px to find the result.

## Findings

### Tournament: navigation and stage

| ID | Sev | Who | Finding | Evidence |
| --- | --- | --- | --- | --- |
| T7-01 | **P1** | Desk | **The tournament home never says what stage the event is in or what to do next.** From the confirmed draw to a crowned champion it shows the same subtitle ("Draw confirmed"), the same four equal outline buttons (Pool draw, Public tournament board, Tournament desk, Standings and knockout) and the full roster (3 screens). The first button is a different size from the other three. | [10b](img/10b-home-drawn-full-390.png), [15](img/15-home-pool-play-390.png), [40](img/40-home-pool-complete-390.png), [53](img/53-home-champion-390.png) |
| T7-02 | **P1** | Desk | **The desk is one page of 27–55 phone screens.** It opens on the settings form; Courts starts 4.8 screens down. Finished matches and the audit log keep growing below. Frequent event-day work (calling, watching courts, check-in) is mixed with rarely used work (rules, scorer accounts, audit). | [11](img/11-desk-before-setup-390.png), [16](img/16-desk-pool-play-top-390.png), [23 · 768](img/23-desk-pool-play-768.png), [23 · 1440](img/23-desk-pool-play-1440.png) |
| T7-03 | **P1** | Desk | **Bug: the jump links do nothing.** "Courts and calls · Arrival check-in · Court scorers · Event operations" on the desk and the five links on Standings and knockout point to `#arrival`, `#rules`…, but `Section` puts the id on its heading as `arrival-label`. Tapping "Arrival check-in" leaves the page at the top (measured: scroll 0, no element with that id). | `src/components/ui/List.tsx:112`, [16](img/16-desk-pool-play-top-390.png) |
| T7-04 | **P1** | Desk | **Calling a match onto a chosen court is hidden.** All "Call match · Court N" buttons in Scheduled use the court picked in the **Court scorers** form, 2.4 screens above (the same `court` state). A free court's card just says "Available", with no Call button. To call onto Court 3: scroll to Court scorers, pick Court 3 in the scorer form, scroll to Scheduled, find an eligible row. It is easy to call onto the wrong court (the database still blocks a busy court). | [18](img/18-desk-scorers-uuid-390.png), [19](img/19-desk-courts-390.png), [20](img/20-desk-scheduled-390.png); `TournamentDesk.tsx` (`court` state) |
| T7-05 | P2 | Desk | **Why a match can't be called is vague.** "A team is still resting." and "Both teams must arrive." don't say which team or for how long. The suggested match is a text line ("Suggested next match (earliest eligible round)") inside a list of 40+ rows. | [20](img/20-desk-scheduled-390.png) |
| T7-06 | P2 | Desk | **Back links are wrong or missing.** Desk and Standings say "‹ Tournaments" but go to the tournament's home. The board page says "‹ Draft details" for a drawn event. Back scrolls away on every long page. On desktop the sidebar shows "Admin" three times and only Admin · Tournaments, with no way to move between one event's screens. | [16](img/16-desk-pool-play-top-390.png), [14](img/14-board-published-390.png), [23 · 1440](img/23-desk-pool-play-1440.png) |
| T7-07 | P2 | All | **Pools change names.** The draw says Pool A–H; the desk, standings and public board say Pool 1–8. A printed draw sheet saying "Pool C" won't match "Pool 3" on the TV. | [07](img/07-draw-preview-390.png) vs [19](img/19-desk-courts-390.png), [25d](img/25d-adv-standings-390.png), [30](img/30-public-courts-390.png) |
| T7-08 | P2 | Desk | **Court cards are noisy.** Status is a plain word, not a chip. Every card repeats "Saved scoring rules: Points to win a game 11 · Winning margin 2 · …". "Game 2" appears twice. Scorer name isn't shown. | [19](img/19-desk-courts-390.png) |
| T7-09 | P2 | Desk | **Standings and knockout is one 11–14 screen page.** The 5 tiebreaker selects and policies come before the standings. Each team row is 3 lines of numbers. The bracket is a vertical list of cards with "—" for no score. Exceptions and corrections are at the bottom. Desktop: 8.5 screens. | [25c](img/25c-adv-rules-390.png), [25d](img/25d-adv-standings-390.png), [48](img/48-bracket-confirmed-390.png), [51b](img/51b-advancement-1440.png) |
| T7-10 | P2 | Desk | **Preparation shows everything at once.** The draft page opens Add entry, Upload roster and Paste roster together (6.3 screens with 32 teams). Pasting 32 teams turns into 64 editable fields (13.6 screens) with Save import at the bottom, even when every row is fine. | [05](img/05-draft-32-teams-390.png), [04](img/04-paste-preview-bottom-390.png) |
| T7-11 | P3 | Desk | A draft saved without a court count opens the desk with "Court count 1". | [11](img/11-desk-before-setup-390.png) |
| T7-12 | P3 | Desk | The "No-show, withdrawal, retirement… need an organizer decision" banner sits at the top of the desk on every visit, and "Reload saved state" is a full-width button although the desk refreshes itself every 2 seconds. | [16](img/16-desk-pool-play-top-390.png) |

### Tournament: saved, pending, offline and conflict feedback

| ID | Sev | Who | Finding | Evidence |
| --- | --- | --- | --- | --- |
| T7-13 | **P1** | Desk | **Save feedback appears far from the button.** After "Save settings" the viewport shows nothing new; "Saved." is a notice at the top of the desk, about 6 screens up. The same notice slot is used for arrivals, calls and errors. | [12](img/12-desk-settings-saved-viewport-390.png), [12b](img/12b-desk-settings-saved-top-390.png) |
| T7-14 | **P1** | Desk | **Knockout confirmation: the result of each tap is off-screen.** One "Reason / director notes" field at the top serves every action on the page. Tapping "Preview rule confirmation" without a reason shows the error at the top while you're looking at the button. With a reason, the impact review is added at the bottom of the page, about 8,000 px below the button; the page grows to 25–29 screens. Bracket: same pattern. | [43](img/43-rules-preview-without-reason-390.png), [44](img/44-rules-impact-review-390.png), [46](img/46-bracket-slots-390.png) |
| T7-15 | P2 | Desk, scorer | **Sync status is a sentence that scrolls away.** "Online · Pending actions: 0" (and the offline variant) is plain text under the title, with no chip and no place in a top bar. | [27](img/27-scorer-top-390.png), [29b](img/29b-scorer-offline-top-390.png) |
| T7-16 | P2 | Scorer | **Offline taps don't move the score.** After two +1 taps offline the score still reads 4–3 and a line says "Pending actions: 2". A scorer will tap again. (By T3 design the screen shows only server-confirmed scores.) | [29](img/29-scorer-offline-pending-390.png) |
| T7-17 | P3 | Desk, scorer | Finalizing uses the browser's `window.confirm` dialog, which can't be styled or translated. Conflict and error messages use developer words ("This request ID was already used for another action."). | `TournamentDesk.tsx`, `tournament-desk.ts` |

### Tournament: scorer screen

| ID | Sev | Who | Finding | Evidence |
| --- | --- | --- | --- | --- |
| T7-18 | P2 | Scorer | **The scorer gets the desk layout.** Title, status line, "Reload saved state", then a card: team names, "Playing", the rules sentence, game lines, "Game 2", names again, then lime "+1" buttons that don't show the score. Also "Read call aloud" and a Finished list (desk features). The current score is a small line above the buttons. | [27](img/27-scorer-top-390.png), [27c](img/27c-scorer-court-390.png) |
| T7-19 | P2 | Scorer | **Landscape doesn't work.** At 844×390 the +1 buttons are below the fold (4.6 screens of scrolling for one court). | [28](img/28-scorer-landscape-844.png) |
| T7-20 | P3 | Scorer | "−1" (accessible name "Correct −1 point") sits under each +1, as big as a normal button; no "Undo last point". Moving to game 2 is an outline button among others. | [27](img/27-scorer-top-390.png) |

### Tournament: public board and TV

| ID | Sev | Who | Finding | Evidence |
| --- | --- | --- | --- | --- |
| T7-21 | P2 | Spectator | **The top of the public board is technical.** "Updates connected / Last successful update check: 7:43:01 PM / Checks for saved updates every 2 seconds", then Check now and Open TV display, then five view buttons in three rows. The first court starts halfway down the phone. | [30](img/30-public-courts-390.png) |
| T7-22 | P2 | Spectator | **Bracket and labels.** The bracket is a round picker ("Round 1") above cards titled "Round of 16 1"; the status reads "Qualification: Qualification ready"; a scheduled match shows "Actual played scores: –". | [52](img/52-public-bracket-knockout-390.png), [55](img/55-public-champion-390.png) |
| T7-23 | P2 | Spectator | **The TV uses half the screen.** At 1920×1080 it shows 2 courts per page with the lower half empty, auto-paging is off by default, the header shows HDMI instructions and buttons, and there is no QR for the audience. | [32](img/32-tv-courts-1920.png) |
| T7-24 | P3 | Desk | The admin board page is a checkbox, a save button, a raw URL, two buttons and the QR, with no preview of what spectators see. | [14](img/14-board-published-390.png) |

### Codex QA findings (2026-12-04), confirmed in this run

| ID | Sev | Who | Finding | Evidence | Where it lands |
| --- | --- | --- | --- | --- | --- |
| QA-01 | P2 | Desk | A long accepted team name makes the desk scroll sideways (924 px wide at 390). | Codex [08](../../qa/tournament/QA-EVIDENCE-2026-12-04/08-long-name-arrival-390.png) | Arrivals and court cards wrap names (step 9) |
| QA-02 | P2 | Desk | Scorer assignments show a UUID, not who it is. Reproduced. The desk state returns only `user_id` (`tournament_scorers`), so showing the email **needs a database change**. | [18](img/18-desk-scorers-uuid-390.png) | Product decision PD-9 |
| QA-03 | P3 | Desk | "Result correction and qualification impact" overflows its button at 320 px. Reproduced. | [50c](img/50c-desk-finished-correction-320.png) | Copy + `whitespace-normal` (step 5) |
| QA-04 | P3 | Desk | "Confirmed roster · 1 entries". | Codex [10](../../qa/tournament/QA-EVIDENCE-2026-12-04/10-singular-roster-copy.png) | Copy (step 5) |
| QA-05 (from your prompt) | P2 | Desk | The arrival hint hardcodes "Registration and ₱300 payment are handled outside the app." (EN and TL) but this event has no fee. | [12](img/12-desk-settings-saved-viewport-390.png) | Copy (step 5) |
| Q-01 | — | Docs | The repo's `docs/SPEC.md` stops at D44 and the Phase R heading still says "in progress". Kenji: D45 (tournament scorers per court) is in the Claude Docs spec and the repo file is a stale export he will re-export. T7 decisions become **D46**. | `docs/SPEC.md` | PD-19 |

### Copy that reads like developer language

| Now | Problem |
| --- | --- |
| fixtures, entries, Private draft, Event operations, Point awarding format | Not words a barangay desk uses; "entry", "team" and "barangay" are mixed |
| Minimum rest (seconds) | Nobody thinks of rest in seconds |
| Provisional sample: best of three to 11… | Four number fields where a preset would do |
| Correct −1 point · Finalize match and release court · Start next game | Long; "Undo", "Send final result", "Start game 2" are clearer |
| This request ID was already used for another action. · Reload saved state | Technical |
| Taglish: "Event operations", "Recent score audit", "Pending actions" | Left in English |

### Open play: patterns A–D

| ID | Sev | Who | Finding | Evidence |
| --- | --- | --- | --- | --- |
| A-1 | P2 | Open play | **Home's skeleton draws the dark live card when there is no live session.** With a slowed server the card appears, then the real Home has no card. Skeletons appear after 150 ms (`globals.css`), not 300 ms. The tournament screens share one generic skeleton of form fields for every page. (This is the proposed D40.) | [60](img/60-home-skeleton-no-session-390.png) → [61](img/61-home-loaded-no-session-390.png), [62](img/62-settings-skeleton-390.png) |
| B-1 | P2 | All | **Back scrolls away.** `PageShell` puts Back and top-right actions in a normal header. At the bottom of Club details (2 screens) Back is gone; on the desk it is 26+ screens away. | [64](img/64-club-details-bottom-no-back-390.png) |
| C-1 | P2 | Open play | **Club details: "Saved." appears at the top, out of view.** Measured: after Save the page is at 933 px and the notice is 933 px above the viewport. The button just returns to "Save". | [65](img/65-club-details-after-save-bottom-390.png), [65b](img/65b-club-details-after-save-top-390.png) |
| C-2 | P2 | Open play | **Club details doesn't take you to the error.** With "T" as the club name, Save leaves the page where it was and focuses nothing (`useFocusFirstError` is used on New session and Check-in but not here). | [67](img/67-name-error-after-save-390.png) |
| C-3 | P3 | Desk | Several tournament forms disable Save until the form is valid (Save entry, Save import, publication consent, draw preview buttons), so a person can't tap to find out what's missing. | `RosterEditor.tsx`, `PublicationForm.tsx`, `DrawEditor.tsx` |
| D-1 | P2 | Open play | **`+63 917 123 4567` and `9171234567` are rejected** with "Use 11 digits starting with 09". `0917 123 4567` is accepted. The field already opens the phone keypad (`inputmode="tel"`); it doesn't space as you type. The only phone number in the app is the GCash/Maya account number (members have none, D12/NF12). | [66](img/66-plus63-error-390.png) |
| E-1 | — | Open play | More sheet: D37 is approved and Phase 15 is ready; not audited further (proposal only). | — |

Member edit is short (1.2 screens) with Save at the bottom: fine today; it gets the shared
pattern C so it behaves like the other forms.

## What already works well (keep it)

- Calls, scoring, offline queue, conflicts, standings and bracket logic: correct in every stage of
  this run, as in Codex's QA. T7 changes only how they are presented.
- The draw editor's preview → confirm sheet is clear, and the confirm sheet explains the lock.
- Duplicate warnings and row-level errors in the roster preview.
- The public board's score layout (team names, big numbers) and its offline "delayed" state.
- The open-play patterns T7 can reuse: floating pill tab bars, `FloatingToast`, `useFocusFirstError`,
  `StatusChip`, `MiniCourt`, `BottomSheet`, the desktop sidebar's session block.

## Not covered

- Physical phones, printed QR, HDMI/TV, venue Wi-Fi, sound: still awaiting manual verification
  (T6 checklist).
- Taglish and dark theme were spot-checked through Codex's 196-sample sweep, not re-shot here.
- Real teammates were not observed; the task-based check happens after implementation.
