@AGENTS.md

# Pilaball: project rules

Pilaball (D21) is a mobile-first PWA for running pickleball open play (organizer queue + rotation,
payment tracking, guest check-in). UI copy is English by default with Taglish as the second language
(D20); code is English.

## Spec and phases

- Source of truth: **`docs/SPEC.md`** (exported from the Build Spec): decisions **D1–D39**, business
  rules **BR1–BR21**, non-functional rules **NF1–NF14**, and the phased build plan. Cite the IDs when
  a change implements or touches one.
- Build **one phase at a time**. Don't start the next phase's features, tables or screens early.
- Release, backup, rollback, env vars and common incidents: **`docs/RUNBOOK.md`**.

## Brand (D21)

- Name: **Pilaball**, from `APP_NAME` in `src/lib/brand.ts`. Never type the name in UI or metadata;
  page titles get " · Pilaball" from the layout's title template. The repo, the npm package and the
  database keep their old names.
- Mark: `src/components/brand/BrandMark.tsx` (option A, "the player": an ink #111412 rounded tile,
  a white stem, a lime #C9F26B ball for a head). The favicon is `src/app/icon.svg`; the PNG icons
  come from `node scripts/generate-icons.mjs`.
- Wordmark: `src/components/brand/Wordmark.tsx`, lowercase "pilaball" in Space Grotesk 600 with a
  dotless ı whose dot is the ball (outlined in ink on light backgrounds). Its accessible name is
  "Pilaball". Space Grotesk loads the latin-ext subset for the ı.
- Use ™, not ®, until the name is registered.

## Definition of done (every phase)

These must pass before saying a phase is done. Report the exact result of each:

```bash
npm run lint
npm run typecheck
npm run test
npm run build
npm run test:e2e   # default behaviour suite with zero retries
npm run test:fit -- e2e/<screen>.spec.ts   # fit matrix for the screens touched by the batch
npm run test:db    # also required whenever supabase/migrations changes (needs `npx supabase start`)
```

Schema changes: add a new migration (never edit one already pushed to the cloud project), add
pgTAP tests for its RLS in `supabase/tests/database/`, then `npm run db:types`. Show Kenji the SQL
before `npx supabase db push`.

Each batch runs the default e2e suite and the tagged fit cases for every screen it touches.
Use `npm run test:fit` to run all `@fit` cases. Behaviour tests in mixed files stay in
the default suite. Fix failures without weakening assertions.

## Learning notes (every phase)

Kenji wants to learn how each change works. End every phase report with a section
"Para kay Kenji" in simple Taglish:

- What we built, in 2–3 sentences, as if explaining to a classmate.
- The flow: what happens step by step when a user taps the feature
  (screen → server action/RPC → database → Realtime → screen), with file paths.
- The 2–3 most important files to read, and what to look for in each.
- One new concept used (e.g. RLS, SECURITY DEFINER, Suspense), explained simply.
- One small exercise Kenji can try himself (a safe change to read or tweak locally).

## UI rules (v22 "Apple feel", D48)

Source of truth for the look: **`docs/design/v22-apple/`** (README + img; PROPOSAL.md has the build
plan and an "As built" section with every deviation approved in review). Its rules win over older
design folders. The colours are still v5's (Ink & Lime, `docs/design/v5/`). v22 is built, in ten
batches: v22-1 (foundations), v22-2 (shared chrome), v22-3 (Home and Settings), v22-4 (Tournaments
list), v22-5 (Overview and event shell), v22-6 (Courts and Arrivals), v22-7 (Standings and Setup),
v22-8 (Scorer and Teams), v22-9 (Public board and TV) and v22-10 (clean-up). `/design-system`
(`src/app/design-system/`) shows every shared component as built; new screens reuse them.

- **Type:** one scale, as role tokens in `src/app/globals.css` (iOS Dynamic Type sizes, in rem):
  - `text-large-title` 34 for page titles (PageShell only; a few full-bleed screens are listed in
    `src/app/type-tokens.test.ts`);
  - `text-title1` 28 (stats, totals), `text-title2` 22 (hero and card titles), `text-title3` 20
    (content sections);
  - `text-headline` 17 semibold (emphasised rows, button labels), `text-body` 17 (rows, fields,
    main text);
  - `text-subhead` 15 (row subtitles, status words, segmented controls, dense tables),
    `text-footnote` 13 (meta lines, uppercase section headers, chips), `text-caption` 11 (tab bar
    labels only, capped at 15 px);
  - display sizes only for big tabular numbers: `text-display-score` 34, `text-display-scorer` 128,
    `text-display-court` 64, `text-display-number` 88.

  The font is the system stack (SF Pro on Apple, Inter elsewhere). Space Grotesk is for the
  wordmark only (`font-wordmark`). Changing numbers use `tabular-nums`. Tailwind's default sizes are
  switched off: no other size exists, no `text-[..px]`, no `font-display`; `type-tokens.test.ts`
  fails on any of them.
- **Buttons:** capsules (`rounded-button`). The main button is 50–54 px (`size="lg"`), lime or ink,
  and **one per screen**. Compact capsules are 36–44 px with a 44×44 touch area (`touch-target`).
  Icon-only buttons are round with an `aria-label` (44 px glass circles). Labels may wrap;
  nothing is cut or leaves the screen.
- **Lists:** inset grouped lists (`ListGroup`, radius 22), rows 52 px (60 with a subtitle),
  separators inset to the row's text, optional 30×30 icon squares (`ListRow icon`), trailing values
  (`ListRow value`). `RowText`: title Body 17, subtitle Subhead 15. Settings-style headers
  (`SectionLabel`, `section-label`) are 13 uppercase muted, with an optional footer (`Section
  footer`). Cards are radius 22 (hero 26). No borders and no boxes inside boxes.
- **Status:** one word per state, everywhere, never colour alone. Open play keeps its chips
  (`StatusChip`): **Unpaid, Resting, Not ready, To check, Paid, Received** (Taglish: Bayad muna,
  Pahinga, Hindi pa handa, I-check, Bayad na, Natanggap). Lists and court cards use a dot and a word
  (`StatusChip look="dot"`): **Live, Ready, Finished, Free, Playing, Called**. The desk and scorer
  say whether actions reached the server in words (`SyncChip`: Saved, Sending…, Offline · 2
  waiting, 1 not sent).
- **Switches** are 51×31 (`Toggle`), live colour when on. **Segmented controls** are capsules: a
  radio group for settings (`RadioGroup look="segmented"`); a `tablist` for views and filters
  (`SegmentedTabs`).
- **Navigation:** sub-pages use the `BackLink` naming the destination, e.g. **"‹ Home"**. Home
  has no tab bar on phones (UD-1): its tiles open New session, Members and (admins and scorers)
  Tournaments, and the avatar opens Settings. Members and Settings have a Back pill to Home.
  Live sessions keep their floating tab bar (`SessionTabBar`: **Courts · Queue · [+] · Payments ·
  More**, More is a sheet; the centre + is Add players, UD-15). Drawn tournaments use one floating
  event tab bar (`DeskTabBar`): **Overview · Courts · Arrivals · Standings · Setup**, each
  destination with one icon everywhere (`EventIcon`). The nav bar (`TopBar`, via `PageShell top`)
  is 52 px with a glass back pill and actions as glass circles in the top corners, never in the
  tab bar. The selected tab is ink on the `selected` fill with `aria-current="page"`.
- **Glass**: the `glass` utility (.78 opaque in light, .86 in dark) only on floating chrome (tab
  bars, back pill, toolbar circles, bottom toolbar), never on data, forms or cards. It falls back
  to opaque without `backdrop-filter` and with reduced transparency or more contrast. On glass,
  text is ink or secondary, never muted, and no `text-tint` links.
- **Sheets:** `BottomSheet` (native dialog, focus trap, Escape closes, the × is always there).
  Medium floats (radius 36); large is edge-to-edge on phones. Swipe down on the header is a
  shortcut for the visible ×. The body scrolls independently so × stays within reach.
- **Swipe** is only ever a shortcut (`SwipeRow`, UD-16): every action has a visible button or ⋯
  menu item. Tap only otherwise.
- **Forms:** a long form ends with `FormFooter` (the glass bottom toolbar; its error sits right
  above Save) holding `SaveButton`; `SavedToast` confirms. Phone numbers use `PhoneInput`, files
  `FileField`.
- Every icon is paired with words (icons are `aria-hidden`).
- **Contrast:** text ≥4.5:1; form-field borders and other UI boundaries ≥3:1 (`border-field`).
- **Fit:** every screen works at 360, 390 and 430 px, at 200 % text, in English and Taglish, light
  and dark (`e2e/v22-foundations.spec.ts`, `e2e/support/layout.ts › checkMatrix`). Tables may scroll
  sideways on purpose; nothing else does. Screenshots go to `test-results/`, never `docs/qa/img/`.
- First loads show a skeleton, never a spinner: the page's `<Suspense>` fallback is the real shell
  with `Skeleton*` blocks from `src/components/ui/Skeleton.tsx` (sizes named by role, e.g.
  `size="footnote"`) mirroring the screen's layout (see `src/components/skeletons/`). Refetches keep
  the current content.
- Use the tokens in `src/app/globals.css` and the components in `src/components/ui/` before adding
  new ones. No extra UI libraries.
- Dark theme (D34): every colour comes from a token, which `[data-theme="dark"]` re-lights; no
  hard-coded hex in components. Surfaces dark on purpose (Live card, You're up, sign-in) use
  `bg-hero border-hero text-on-hero`, not `bg-primary` (light in dark mode). QR codes sit on `bg-qr`.
  Also `text-tint` (links), `border-separator` (list separators), `bg-selected` (selected tab or
  sidebar item) and `bg-dot-quiet`.
- Responsive shell (**D39**): phones (< 640 px) never change. Organizer routes live in
  `src/app/(organizer)/`, whose layout renders the desktop sidebar (>= 1024 px; tab bars are
  `lg:hidden`). Pick a `PageShell` `width`: `readable` (forms, default), `wide` (lists), `narrow`
  (player, sign-in, guide, legal). Session pages register with the sidebar via `useSidebarSession` /
  `<SidebarSession>`. Inside an event the sidebar shows only the event.

## Language (D20)

- English is the default; Taglish is second. The choice is per device (cookie): Settings › Language
  for organizers, the EN | TL switch for players. `<html lang>` and Tagatawag follow it.
- Every user-facing string lives in the typed dictionaries in `src/lib/i18n/dict/` (`en` and `fil`
  with the same keys). Add each new string to **both**; a missing key fails typecheck and the
  parity test (`src/lib/i18n/dictionary.test.ts`).
- Server code uses `getT()` from `@/lib/i18n/server`; client code uses `useT()` from
  `@/lib/i18n/client`.

## Next.js 16 + Supabase

- Next.js 16 with `cacheComponents: true`. Read the bundled docs in `node_modules/next/dist/docs/`
  before using an API you're unsure about.
- Server code that reads Supabase cookies (`createClient` from `@/lib/supabase/server`) must render
  inside `<Suspense>`, or the route can't be prerendered.
- Browser code uses `@/lib/supabase/client`.
- Read the session through `@/lib/auth/dal` (`getClaims()`-based), never `getSession()` on the server.
- Every Server Action re-checks auth and role itself; RLS is the final guard.

## Git and secrets

- **Never commit or push unless Kenji asks for it in that prompt.** Asking in an earlier prompt
  doesn't carry over.
- Never commit `.env.local` or any secret (service-role keys, tokens). Only `.env.example` is
  tracked, with placeholder values.
