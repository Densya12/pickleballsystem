# v22-2 Chrome verification · 2026-12-06

Branch: `phase-v22-2`, based on updated main `cff2d30` (v22-1 merged).
All changes are left uncommitted for Kenji's review.

## What changed

Shared chrome follows D48 / PROPOSAL §9: .78 light / .86 dark glass with opaque fallbacks;
52 px TopBar, named Back pill, 44 px action circles, SyncChip pill; selected ink/fill tabs
with the viewport − 32 px cap; floating medium and full-phone large sheets; glass bottom
toolbars; reusable SegmentedTabs, SearchField and ActionMenu.

Existing open-play and tournament consumers use these components. No screen layout or
navigation destination redesign is included. Home navigation and the fifth tournament tab
remain for their later batches. No new packages, SQL, migrations or database type changes.

The desktop Add players sheet now explicitly closes on accepted Walk-in/QR navigation.
Its sidebar persists across routes, so page cleanup alone was not reliable. Next Link's
`onNavigate` preserves blocked offline taps and modified/new-tab clicks.

## Environment and commands

- macOS local workspace; Node 22.23.2, Next 16.4.6, Playwright 1.65.1.
- Local Supabase API `http://127.0.0.1:54321`, database container
  `supabase_db_PickleBallSystem`. Reserved for this run; no database reset performed.
- Production browser-test app at `http://localhost:3114`; Chromium, repository default
  three workers, zero retries. Playwright builds and starts the app itself.
- Public Supabase environment values were explicitly overridden with local stack values;
  `.env.local` was not edited. Existing user dev server on port 3000 was left alone.
- Dummy test fixtures and `example.com` accounts only. No remote database commands.

With local-only environment values configured, repeat:

```sh
npm run lint
npm run typecheck
npm run test
npm run build
V22_SCREENSHOT_BATCH=v22-2 PORT=3114 npm run test:e2e
```

For focused iteration:

```sh
V22_SCREENSHOT_BATCH=v22-2 PORT=3114 npm run test:e2e -- e2e/v22-chrome.spec.ts
```

Playwright clears `test-results/` at the start of a run. Preserve any evidence you want to
keep before rerunning. Final screenshots and logs are collected under
`test-results/v22/v22-2/`; legacy regression screenshots are moved into its `regression/`
subfolder after the full run. No screenshots were written to `docs/qa/img/`.

## Lint

`npm run lint`: passed, no warnings/errors.

## Typecheck

`npm run typecheck`: passed, including Next route type generation.

## Unit tests

`npm run test`: 93 files passed, 984 tests passed. Includes glass-use guard, named sheet
dialog/scroll body/cleanup, segmented keyboard navigation and localized dictionary parity.

## Production build

`npm run build`: passed (standalone final build, exit 0; compiled, prerendered and generated
the route output). The full browser suite also built the production app before testing.

## Full browser suite

`V22_SCREENSHOT_BATCH=v22-2 PORT=3114 npm run test:e2e`: **139 passed, zero failed,
zero retries, 9.3 minutes**, three workers, fresh production build. Includes the desktop
Add players navigation regression, all four new chrome checks, the full foundations matrix,
open-play flows and tournament scorer/public-board regressions.

Final evidence contains **665 screenshots**: 408 foundation captures, 24 chrome-reference
captures, 48 sheet captures, four landscape/desktop/contrast captures, four admin-invite
captures, and 177 regression captures collected under `regression/`. No PNG remains outside
this batch folder. Logs include the earlier two runs as well as the final passing run.

Earlier runs are retained in the evidence logs: first 127 passed / 12 failed; second
138 passed / 1 failed. Updates kept existing business assertions: changed button selectors
to tab semantics, changed the circle/detent geometry expectations, waited for saved Game 2
before navigation, polled theme metadata after hydration, and bounded huge accumulated
admin-list screenshots using the existing capture helper. Initial 10-phone hydration setup
gets 15 seconds; its measured call-to-render limit stays five seconds. The remaining desktop
sheet failure led to the explicit accepted-navigation close described above.

## Fit and glass checks

- Foundation matrix: 17 screens × 360/390/430 px × EN/TL × light/dark × 100/200% text =
  408 captures. Existing open-play and tournament screens are covered.
- Chrome reference: 24 combinations. Medium/large sheets: 48 combinations, with the body
  scrolled to the end and the close action still visible.
- Keyboard wrapping/return, Escape, visible ×, swipe-down, short 844×390 landscape with
  a deliberately long subtitle, and centred 360 px desktop ActionMenu are checked.
- The fit checker still detects deliberate clipped text, offscreen controls and horizontal
  overflow. Reachable rows inside a vertical sheet scroller are not treated as hidden text.
- Alpha-composited text contrast over solid hero/lime backgrounds: minimum **4.8567:1**
  (light secondary over hero); dark minimum **4.9970:1** (secondary over lime). All eight
  ink/secondary combinations exceed 4.5:1. Measurements: `glass-results.json`.
- Chromium emulates reduced transparency and more contrast: both disable blur and use an
  opaque token. Unsupported enhancement is simulated by removing the positive feature-query
  rules, verifying the opaque base cascade; this is not a real legacy-browser certification.

## Review and limitations

No database test was needed under CLAUDE's conditional requirement: `supabase/migrations/`
is unchanged. No authorization, scoring, audit, roster or public-polling rule was changed.
Browser checks use Chromium emulation; physical iPhone/Android safe areas, real touch gestures
and Safari/Firefox remain useful manual checks. Existing unrelated `work/` and design/QA
folders were preserved; the unadopted tournament-polish direction was not used.

Important implementation files: `src/app/globals.css`, `src/components/ui/BottomSheet.tsx`,
`TopBar.tsx`, `BackLink.tsx`, `IconButton.tsx`, `FormFooter.tsx`, `PageShell.tsx`,
`src/components/nav/TabBar.tsx`, new `SegmentedTabs.tsx`, `SearchField.tsx`, `ActionMenu.tsx`,
and `src/components/session/AddPlayersSheet.tsx`. Coverage lives in `e2e/v22-chrome.spec.ts`,
`e2e/v22-foundations.spec.ts` and the adjacent unit tests.

## Para kay Kenji

Pareho pa rin ang mga pupuntahan at tournament rules; mas consistent na ang Back, tabs,
search at sheets sa open play at tournaments. Ang glass ay may opaque fallback: kapag
ayaw ng device ng transparency o hindi supported ang blur, malinaw pa rin ang text.

UI state lang ang bagong flow: tap → React component → open/close/filter → updated screen.
Walang bagong RPC o database write. Existing save/scoring actions use their existing paths.
Basahin muna `globals.css` (glass), `BottomSheet.tsx` (focus/scroll/close), at `TabBar.tsx`
(selected state at lapad). Sa local `/design-system`, buksan ang medium sheet, i-scroll
hanggang dulo, tapos isara gamit ang × o Escape. Ulitin sa Taglish at 200% text.
