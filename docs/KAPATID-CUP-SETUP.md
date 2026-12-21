# Kapatid Cup setup (Jan 17–19), screen by screen

Do these in order, in the **live** app, signed in as a platform admin, on a laptop. Every label below is
the English label on screen (Taglish screens show the Taglish word). Tick each box. Settings that the
organizers (Konsi) haven't decided yet are marked **PENDING Konsi**, with how to set it either way.

The event: 32 teams of 6 (3 Intermediate + 3 Beginner), 8 pools of 4 (48 pool matches), 8 courts, the top
2 of each pool go to the Round of 16, then quarterfinals, semifinals and the final. Each match is best of 5:
G1–G4 are doubles, G5 is the DreamBreaker with all 6 players in a fixed order.

## Still PENDING Konsi (ask before Jan 17)

| # | Question | Option A | Option B | Where it's set | Deadline |
|---|---|---|---|---|---|
| P1 | Game 5 points | Rally to **21**, win by 2 (the DreamBreaker preset) | Another target, e.g. 15 | Setup › Scoring › Game 5 | Before the first match |
| P2 | Round of 16 scoring | **Same as the pools** (side-out to 11, best of 5) | Rally to 11 like QF/SF/F | Confirm knockout › Change rules › Different scoring for knockout rounds | Before the Round of 16 starts |
| P3 | Third-place match | **No** (the rehearsals ran without) | Yes, the semifinal losers play | Confirm knockout › Change rules › Play a match for third place | Before **Confirm knockout** (it locks then) |
| P4 | Tiebreak order | The standard five | e.g. Winner between 2 tied teams → Games won minus lost → Point gap (the rehearsal set), or a quotient | Confirm knockout › Change rules › How ties are broken | Before the last pool match |
| P5 | A team withdraws or forfeits | Remove the team and all its pool results | Keep its results so far; its other matches count as wins for the other team | Confirm knockout › Change rules › If a team withdraws or forfeits | Before recording any outcome |
| P6 | Final game names (short is better on the TV) | "Intermediate Doubles", "Beginner Doubles", "Mixed Doubles", "Mixed Doubles 2", "DreamBreaker" | Shorter: "Int. Doubles", "Beg. Doubles", "Mixed 1", "Mixed 2", "DreamBreaker" | Setup › Scoring › each game › Name | Any time before the event |
| P7 | Rest between matches | No rest (the rehearsals) | A few minutes, e.g. 5 | Setup › Rest between matches | Before the first call |
| P8 | A team that goes through drops out before the knockout | The next team in the same pool takes its place | The director picks a team from the same pool | Confirm knockout › Change rules › If a team that goes through drops out | Before Confirm knockout |
| P9 | Seeding in the draw | No seeding (pure bowl draw) | Seeds in different pools (do it by hand in the draw review: tap two teams to swap) | Draw › review | The draw |

## 1. Event details

- [ ] Home › **Tournaments** › **New**: name "Kapatid Cup 2026" (or the official name), date **Jan 24**,
  courts **8**. Save.
- [ ] Later changes: the event's page › **Event details** (name and date; before the draw also the courts).

## 2. Player categories (before the teams)

- [ ] The event › **Teams** › **Player categories**: **Add category** "Intermediate", then "Beginner" (or tap
  the quick-add chips).
- [ ] Switch on **Each team has…**, then tap + until it says **3 Intermediate + 3 Beginner**.
- [ ] **Save categories**. Reload the page once before uploading the file.

Categories never show on the public board or the TV. They can't change after the draw.

## 3. Teams upload

- [ ] Prepare one sheet with three columns, one player per row (192 rows): **Team, Player, Category**.
  Team names exactly as the organizers want them shown. Category is "Intermediate" or "Beginner".
  Example row (dummy): `Barangay Bituin A, Ana Santos, Intermediate`.
- [ ] Teams › **Upload roster** › choose the file (`.csv` or `.xlsx`). In **Check the columns**, check that
  Team, Player and **Category column (optional)** point to the right columns. **Preview teams**.
- [ ] **Check the teams** must say **32 of 32 look right**. Read every warning (e.g. "2 Intermediate, 4
  Beginner — rule says 3 + 3"): warnings never block Save, so a person must read them.
- [ ] **Save 32 teams**.
- [ ] Spot-check 3 teams against the organizers' list: names, players, the order of players.

The roster order matters: line-ups and attendance store a player's place in the roster. Fix teams before the
draw; after the draw, teams can't change.

## 4. The bowl draw

Only when the organizers confirm the final team list. **Test the projector the day before** (section 12).

- [ ] The event › **Draw**: **Number of pools** 8, **Teams advancing per pool** 2. The page shows the
  number of matches (48) and qualifiers (16).
- [ ] **Enter the bowl draw**. Choose the order the slips come out:
  - **Pool by pool**: A1, A2, A3, A4, then B1… (fill one pool before the next), or
  - **One per pool**: A1, B1, C1… H1, then A2, B2… (one team into each pool per round).
  Ask the organizers which one they use; both give the same result screen.
- [ ] **Open presentation view** on the projector window (the same browser and profile; drag it to the
  projector and make it fullscreen). It updates as you tap.
- [ ] Tap each team as its slip is read. The lime slot is the next place; tap any empty place to move there.
  A wrong tap: **Undo last**, or tap the team in its slot to send it back. A reload offers **Resume draw**.
- [ ] **Review the draw**: check every pool against the paper. To fix, tap two teams to swap them.
- [ ] **Lock the draw** › **Confirm and lock draw**. This creates the 48 pool matches and locks teams,
  categories and pools.

## 5. Knockout rules (right after the draw)

The rules can only be confirmed after the draw, and must be confirmed before a forfeit can be recorded.

- [ ] Setup › **Knockout rules** ("Not confirmed yet") opens Confirm knockout, step 1 (**Rules**).
- [ ] **Change rules**:
  - **How ties are broken**: Check 1…7. **PENDING Konsi (P4)**: keep the standard order, or set e.g.
    Check 1 "Winner between 2 tied teams", Check 2 "Games won minus lost", Check 3 "Point gap, all games",
    the rest "Do not use". The options also include **Point quotient, all games** and **Game quotient,
    all games**. A tie still left goes to the director (Exceptions › Tie order).
  - **First matches: never two teams from the same pool**: on.
  - **Pool winners play pool second places**: on (A1 v B2 style).
  - **Later rounds**: **Set from the start** (the bracket is fixed once the knockout is confirmed). Choose
    **Draw each round** only if Konsi wants a new bowl draw before each round.
  - **Play a match for third place**: **PENDING Konsi (P3)**; off = no third place.
  - **If a team withdraws or forfeits**: **PENDING Konsi (P5)**, both options in the table above.
  - **If a team that goes through drops out**: **PENDING Konsi (P8)**.
  - **Who plays whom**: **Keep teams from the same pool apart** (not "The desk sets the matches").
  - **Different scoring for knockout rounds**: section 7.
- [ ] **Done**, then **Preview rules**, read "What changes", tick the box, **Confirm rules**. The Reason is
  filled in for you; keep it or change it.
- [ ] The row now says "Confirmed". If Konsi answers later, open it again and **Change rules** (preview and
  confirm again). This works until **Confirm knockout** (after the pools); then who plays whom and the
  third-place match are locked.

## 6. Setup › Scoring rules

- [ ] Preset **Best of 5 to 11**. Under **More options**: Scoring type **Side-out**, win by 2.
- [ ] The **Games** list, one game at a time (tap the game, set, **Done**):

| Game | Name (P6) | Scoring | Line-up | Category rule |
|---|---|---|---|---|
| 1 | Intermediate Doubles | same as the others (side-out to 11, win by 2) | **A pair** | **Both from one category** · Intermediate |
| 2 | Beginner Doubles | same as the others | **A pair** | **Both from one category** · Beginner |
| 3 | Mixed Doubles | same as the others | **A pair** | **One from each of two categories** · First player Intermediate · Second player Beginner |
| 4 | Mixed Doubles 2 | same as the others | **A pair** | **One from each of two categories** · Intermediate · Beginner |
| 5 | DreamBreaker | **Use DreamBreaker preset**: rally to 21, win by 2, Game over? on (**P1** points) | **Whole team in order** (the preset sets it) | none |

- [ ] Tick **Organizers confirmed these rules** (matches can't start without it). **Save**.
- [ ] Check the summary row in Setup: "Best of 5 to 11 · … · Confirmed".

The category rule only warns ("Category rule not met"); it never blocks a line-up.

## 7. Knockout scoring (Different scoring for knockout rounds)

In Setup › Knockout rules › **Change rules** › **Different scoring for knockout rounds**:

- [ ] **Copy event scoring** (this keeps the game names, the line-ups and game 5's DreamBreaker rule).
- [ ] **Round** Quarterfinal: **Points to win** 11, **Win by** 2, **Scoring type** Rally. **Save for this round**.
- [ ] The same for **Semifinal** and **Final**.
- [ ] **PENDING Konsi (P2), Round of 16:**
  - same as the pools: add nothing for the Round of 16 (a round not listed plays like the pools);
  - rally to 11: also add **Round of 16** with 11 / 2 / Rally.
- [ ] **PENDING Konsi (P3), third place:** if it's played, add **Third place** too (e.g. like the final).
- [ ] **Done**, **Preview rules**, **Confirm rules**.

A change applies to matches that haven't started. Game 5 keeps its own rule in every round.

## 8. Rest between matches

- [ ] Setup › **Rest between matches**: **PENDING Konsi (P7)**: "No rest", or e.g. 5 minutes. A team that
  just played can't be called again before its rest ends.

## 9. Courts

- [ ] Setup › **Number of courts**: **8 courts**. (The courts are always
  called "Court 1" to "Court 8". Put a big number sign on each physical court that matches.)

## 10. Scorers (8)

- [ ] Each scorer (8, one per court) opens the live app on **their own phone** and signs in once with
  their email (Google or the email link). Do this at the **dry run** (Jan 20–21) at the latest.
- [ ] Setup › **Scorers** › Court N › **Assign**: search **Recently signed in** by name or email and choose
  the account, or type **Scorer's email**. **Save scorer**. Repeat for Courts 1–8.
- [ ] The Scorers row says "8 of 8 courts".
- [ ] Each scorer: Home › **Tournaments** opens their court. Hand them the scorer guide
  ([guides/scorer.md](guides/scorer.md)).

## 11. Line-ups (paste, fix, lock)

- [ ] Ask every team for its line-ups in one shared sheet: **Team, Game, Players** (names exactly as on
  the roster; pairs joined with `&`; G5 lists all 6 in playing order). Example (dummy):
  `Barangay Bituin A, G1, Ana Santos & Ben Reyes`.
- [ ] Setup › **Line-ups** › **Paste line-ups**: paste every row (160 for 32 teams × 5 games) › **Check
  rows**. Fix each row in the error list (wrong team, game or player, wrong number of players), check
  again, then **Save**.
- [ ] Read **To check**: a game with no line-up, a category rule not met, a player twice in one game, a G5
  order that leaves players out. Fix a team in Setup › Line-ups › the team (tap players into each game's
  places). A player in more than one game is allowed (only a note).
- [ ] **Lock line-ups** in the week before the event, after the draw and the knockout rules. The sheet lists
  what's still missing; confirm. If nobody locks them, they lock by themselves when the first match starts.
- [ ] After the lock, a change needs a **reason**; it goes to Setup › **Score log**, and the desk and scorer
  show "Changed after lock".
- [ ] Test **Print line-ups** on one match (the match's page): an A4 sheet for the referee.

## 12. Public board, QR and TV

- [ ] The event › **Public board**: **Published** on. Set **Language** and **Theme**. Both boards
  use this theme. A phone viewer can choose their language.
- [ ] **Player names**: switch on **only** after the organizers confirm the players agreed (Data Privacy Act).
  Tick "I confirm these player names may be displayed publicly", **Save player names**. Line-ups show on the
  board and TV only with this on **and** the line-ups locked.
- [ ] **QR posters**: open **Show QR code** and use a screenshot for the poster. The TV's header QR
  also opens **Follow on your phone** with the same QR and a **Copy link** action.
  Scan a printed poster with two different phones from where people will stand. Test the printer the day
  before.
- [ ] **TV**: **Open TV view** on the TV laptop. Set the laptop's display to **1920×1080** (720p works but is
  smaller). Select **Fullscreen** in the header or press **F**. It opens on Courts. Use **1** for
  Courts, **2** for Pools, and **← →** for pages and the Bracket. The nav hides when idle and
  returns on a key or pointer movement. **Space** pauses or resumes the Coming up ticker.
- [ ] Read the TV from the back row: team names, scores, every Pools page.
- [ ] **Projector for the draw** (the day before): Extended display; Draw › Enter the bowl draw › **Open
  presentation view** in a new window of the same browser and profile; move it to the projector,
  fullscreen. Place and undo one team in a dummy event, and read the names from where the captains sit.

## 13. Before Jan 22 (code freeze)

- [ ] Dry run (Jan 20–21) on a **separate test event** with the real phones: 2 courts, a few matches, one
  forfeit, one line-up change after the lock, the TV and a printed QR.
- [ ] Archive the test event (Setup › Archive tournament) so it isn't confused with the real one.
- [ ] Kenji backs up the database ([HANDOVER-JAN.md](HANDOVER-JAN.md), section 6).
- [ ] Code freeze: no merges, no `db push`.
