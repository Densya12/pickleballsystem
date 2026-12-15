# January hand-over (Kapatid Cup, Jan 24)

What changed before the event, batch by batch, and what the director and the next developer need to know.
Findings (TUX-xx) and decisions (PD-x) are from `docs/qa/2026-12-tournament-ux-audit.md`.

## Batch T1: Director unblock (branch `t1-director`)

**Status:** built and checked locally; not committed or merged. No migration and no server change.

### Decisions

- **PD-A:** option 1 plus the link from option 3.
  - The knockout rules get their own row in Setup.
  - Exceptions links straight to them while they aren't confirmed.
  - The draw is not blocked.
- **PD-B:** a team is callable when marked here (with the "5/6" warning). This is recorded here for the
  Arrivals batch; T1 doesn't build it.

### What the director sees

**Setup › Knockout rules** (TUX-01)

- The row reads "Standard · Not confirmed yet" in amber, then "Standard · Confirmed". It says "Changed"
  when the rules differ from the standard ones.
- It opens Confirm knockout step 1. Back returns to Setup.
- Confirming during pool play stays on step 1. It says a withdrawal, retirement or forfeit can be recorded
  now, and offers "Back to Setup". The matchups open when pool play is done.
- **The rules can be confirmed only after the draw.** The server has no knockout model before then
  (`tournament_not_drawn`). Before the draw, the row says "You can confirm them after the draw".
- **Event-day checklist:** confirm "Standard rules" right after the draw, in the week before Jan 24.

**Draw page**

- Once the draw is saved, the page shows the same "Knockout rules" row, linking to step 1. Back returns to
  the draw.
- Before the draw it's a plain row with no link. The draw is never blocked.

**Exceptions › Record an outcome**

- While the rules aren't confirmed, the form is replaced by: "Confirm the knockout rules first. Then you
  can record a withdrawal, retirement or forfeit." It is followed by a "Knockout rules · Not confirmed yet"
  row that opens step 1. Back returns to Exceptions.
- The server rule is unchanged: every outcome needs the knockout rules (`advancement_rules_required`).

**Affected match** (TUX-06)

- The team's matches are listed in this order: playing, called, not played yet, then played ones (marked
  "played 2–0").
- The default is the next unplayed match, never a played one. If every match is played, "Choose a match"
  is shown.

**Standings › Needs a decision** (TUX-05). One list across all pools:

- "Knockout rules · Not confirmed yet", first;
- "Pool A · Tie to decide" with the tied teams, which opens that pool's tie order;
- "Pool B · 2 matches to review";
- "Pool C · Choose replacement qualifiers";
- near the end of pool play (3 or fewer matches left), "Pool B · 1 match left" with the teams, which opens
  Courts.

**Confirm knockout**

- It is offered only when nothing but the knockout rules needs a decision (its step 1 is the rules).
- Otherwise Standings says "Pool play is done. Decide these first."
- Step 2 lists the same pools when the server says it isn't ready.

**Error words**

- Server codes are now matched exactly (`src/lib/tournament/errors.ts`), never by a part of the code.
- The forfeit refusal used to say "Configure valid scoring settings…": the code
  `advancement_rules_required` contains `rules_required`. It now says "Confirm the knockout rules first:
  Setup › Knockout rules."
- Fixed in the same way: `useReview`, `KnockoutFlow`, `DeskContext`, `useSettingsSave`, `actions.ts`
  (roster and draw errors), `upload/access.ts` and `useTournamentDesk.ts`.

### Files

- New:
  - `src/lib/tournament/errors.ts` (with test);
  - `src/lib/tournament/advancement/decisions.ts` (with test): `needsDecision`, `knockoutClear`,
    `affectedMatches`, `defaultMatch`;
  - `_standings/DecisionList.tsx`, `_standings/knockoutBack.ts`;
  - `e2e/t1-director.spec.ts`.
- Changed:
  - the Setup page and `SetupLists.tsx`;
  - the Draw page;
  - `StandingsScreen.tsx`, `ExceptionsScreen.tsx`, `KnockoutFlow.tsx`, `StandingsSubPage.tsx`;
  - the knockout page;
  - the dictionaries (`tournament-standings`, `tournament-flow`, `advancement`), EN and Taglish.
- Two existing tests changed, both for intended behaviour changes:
  - `e2e/tournament-rules-rehearsal.spec.ts`: its pools end with a tie under the standard rules, so
    Confirm knockout now waits. The test opens the rules from "Needs a decision" instead, and also checks
    that Confirm knockout isn't offered and that Pool D's tie is listed.
  - `qa/tournament/scale.spec.ts`: the rules are confirmed before play, so step 1 now stays put and says
    outcomes can be recorded. The test used to expect a jump to step 2.

### Checks (local, Dec 14)

| Check | Result |
|---|---|
| `npm run lint` | 0 errors (2 warnings, in the untracked `work/` folder) |
| `npm run typecheck` | clean |
| `npm run test` | 101 files, 1085 tests passed |
| `npm run build` | passed |
| `npm run test:e2e` (default suite, no retries) | 149 passed |
| `npm run test:fit` (T1, v22-7 Standings/Setup, v22-4 Tournaments) | 5 passed |
| `npm run test:db` | 52 files, 2372 tests passed |
| `npm run test:tournament:rehearsal` | 5 passed |
| `npm run test:tournament:scale` | 1 passed, 24/24 checks |

### Not in T1 (later batches)

- "Record a forfeit…" from the court card's ⋯ menu and the match page (TUX-06, second half).
- A shorter team picker than the 32-team dropdown.
- PD-B on Arrivals.
