# Pilaball runbook

How to run, release, back up and roll back Pilaball without help. Short sections, copy-paste
commands. No secrets live in this file or anywhere in the repo (it is public).

- What the app should do: [docs/SPEC.md](SPEC.md) (decisions D1–D39, business rules BR1–BR21,
  non-functional rules NF1–NF14).
- How to work on the code: [CLAUDE.md](../CLAUDE.md) and [AGENTS.md](../AGENTS.md).
- First-time setup (local, cloud auth, Google, Vercel): [README.md](../README.md).

## a. What runs where

| Service | What it does | If it is down |
| --- | --- | --- |
| **GitHub** | The code, pull requests and CI (`.github/workflows/ci.yml`: job `check` = lint, typecheck, unit, build; job `db` = pgTAP against a local database). | Nobody can merge or run CI. The live app keeps running. |
| **Vercel** (Hobby plan) | Builds and hosts the app (Next.js). Deploys `main` to production and branches as previews. | The site does not load. The data is safe in Supabase. |
| **Supabase cloud project** | Postgres (all data, row-level security, the queue and payment functions), Auth (Google, magic link, players' anonymous sign-in), Realtime (live updates on phones), pg_cron (the daily cleanup job `opq-daily-cleanup`, 03:00 Manila). | The site loads but nothing works: no sign-in, no check-in, no queue, no live updates. |
| **Google Cloud OAuth client** | "Continue with Google" on the sign-in page. | Google sign-in fails. Magic-link sign-in and people already signed in keep working. |

## b. Release checklist

Do these **in this order**. The database goes first because the new app code expects the new
database; never push the database after merging.

1. **Review** the pull request: the diff, and every new file in `supabase/migrations/` (read the SQL).
2. **CI is green**: both jobs, `check` and `db`.
3. **See what the cloud database is missing** (from the repo folder; once per computer, sign in with
   `npx supabase login` and link with `npx supabase link --project-ref <project-ref>`; the ref is in
   the Supabase dashboard URL):

   ```bash
   npx supabase migration list --remote
   ```

4. **Only if the PR adds migrations**: back up first (section d), then push them:

   ```bash
   npx supabase db push --remote --dry-run   # shows what would be applied
   npx supabase db push --remote
   ```

   Kenji types the database password himself when the CLI asks. Don't put it in the command.
   **Always write `--remote`**: without it, `db push` targets the local database.
5. **Merge** the pull request on GitHub. Vercel deploys `main`.
6. **Smoke test the live site** (a few minutes): sign in, Home shows the club, Settings opens,
   Members opens; if a session is live, open Courts and a player's link. Check Vercel ›
   Deployments › the new deployment › Logs for errors.

**db push before merge, never after.**

## c. Rollback

**App (Vercel)**

- Vercel dashboard › Deployments › pick the last good production deployment › **Instant Rollback**
  (or **Promote to Production**). On the Hobby plan you may only be able to roll back to the
  previous production deployment.
- Or revert the pull request on GitHub (the PR page has a **Revert** button) and merge the revert.
  Vercel deploys it like any other merge.

**Database (Supabase)**

- Migrations are **not** undone. Fix forward: write a **new** migration that changes things back,
  test it locally (`npm run test:db`), then release it with the checklist above.
- Never edit a migration that is already in the cloud.
- Restoring from a backup (section d) is the last resort: it also throws away everything that
  happened after the backup.

## d. Backups

When: **weekly**, and **before every `db push`**.

Dumps contain players' names and organizers' emails. Save them **outside the repo folder** and
never commit them (the repo is public). Run from the repo folder (the CLI needs `supabase/` to find
the linked project); `-f` writes the file elsewhere:

```bash
DIR=~/pilaball-backups/$(date +%F)
mkdir -p "$DIR"
npx supabase db dump --remote --role-only -f "$DIR/roles.sql"
npx supabase db dump --remote -f "$DIR/schema.sql"
npx supabase db dump --remote --data-only --use-copy -f "$DIR/data.sql"
```

- Each command asks for the database password (type it; don't use `--password` in the command).
- Add `--dry-run` to any of them to print the `pg_dump` script without running it (to see which
  schemas it covers).
- These flags are for Supabase CLI 3.3.0 (`npx supabase --version`). If the CLI was updated, check
  `npx supabase db dump --help` first.
- Restore (last resort): load `roles.sql`, then `schema.sql`, then `data.sql` into the database with
  `psql`, following Supabase's guide on restoring a CLI backup.

## e. Environment variables

Names only. Values live in `.env.local` (local, git-ignored) and in Vercel › Settings › Environment
Variables. `NEXT_PUBLIC_` values are built into the app: redeploy after changing them in Vercel.

| Name | Required? | Where | What it does |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Required | Both | The Supabase project URL (local: the URL `npx supabase start` prints). |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Required (or the next one) | Both | Supabase public (publishable) key. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Optional | Both | Older name for the public key; used only when the publishable key is empty. |
| `NEXT_PUBLIC_SITE_URL` | Recommended | Both | The app's main URL, no trailing slash (local: `http://localhost:3000`). Auth redirects, QR and invite links use it when a request's host isn't allowed. The tournament TV board's QR and short link always use it (then Vercel's production host), whatever address the TV was opened on: set it in Production. |
| `ALLOWED_HOSTS` | Optional | Vercel | Extra hosts (comma-separated, no scheme), e.g. a custom domain and its www. |
| `NEXT_PUBLIC_FEEDBACK_URL` | Optional | Both | The feedback link in Settings and on the summary; hidden when empty. |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Optional | Both | Contact line on /terms, /privacy and the invite-only screen; hidden when empty. |
| `VERCEL_URL`, `VERCEL_BRANCH_URL`, `VERCEL_PROJECT_PRODUCTION_URL` | Set by Vercel | Vercel | Read for allowed hosts and links. Don't set them yourself. |
| `E2E_ALLOW_DELAY` | Tests only | Local | Lets the skeleton e2e slow the server down. Playwright sets it. |

**Never set `E2E_ALLOW_DELAY` in Vercel.**

Test tooling also reads `PORT`, `CI`, `MAILPIT_URL` and `SUPABASE_DB_CONTAINER` (Playwright and
`e2e/support/`); the app doesn't.

## f. Common incidents

**Site down or 5xx errors**
1. Vercel › Deployments › the current production deployment › Logs: find the error.
2. If it started with the last release, roll back (section c).
3. If the logs show Supabase errors, check the next incident.
4. Check Vercel › Settings › Environment Variables (section e): the two Supabase variables must be set.

**Supabase project paused** (the free plan pauses a project after about a week without activity)
1. Supabase dashboard › the project: it says it is paused.
2. Click **Restore** and wait until it is running.
3. Open the live site and sign in to confirm.

**Google sign-in fails**
1. Google Cloud › Google Auth Platform › Audience: while the app is in **Testing**, only listed test
   users can sign in. Add the organizer, or publish the app.
2. Clients › the web client: the production domain must be in Authorized JavaScript origins, and the
   Supabase callback URL in Authorized redirect URIs (README, "Google sign-in").
3. Supabase › Authentication › URL Configuration: Site URL and Redirect URLs must include the
   production domain (README, "Cloud auth setup").

**Magic link not arriving**
1. Check the spam folder, and wait a minute (sending is rate-limited).
2. Supabase's built-in email only sends to the project's team members. Others: sign in with Google,
   or set up custom SMTP (Supabase › Authentication › Emails › SMTP Settings).
3. Supabase › Logs › Auth: look for the send error.
4. Check the magic-link template matches `supabase/templates/magic_link.html`.

**Vercel Hobby limits reached**
1. Vercel › Usage: see which limit (builds, function calls, bandwidth).
2. Wait for the limit to reset, or upgrade the plan.
3. Hobby is for personal, non-commercial use: check Vercel's terms before charging clubs.

## g. Admins and organizers

Who may create clubs, invite links and the `/admin` page: [docs/ops/invite-only.md](ops/invite-only.md).

## h. Never

- Never put the service role (secret) key in app code or in a `NEXT_PUBLIC_` variable.
- Never commit `.env.local`.
- No real email addresses anywhere in the repo: use `@example.com` only.
- Don't run `supabase config push`: it copies the settings in `supabase/config.toml` to the cloud
  project, and that file holds local-only values (localhost URLs, raised local rate limits).
- Don't edit a migration that is already in the cloud: write a new one.

## i. Where things live

| Path | What |
| --- | --- |
| `src/app/(organizer)/` | Organizer pages: Home, Members, Settings, Admin, new session, a session (`s/[id]`: Courts, Queue, Payments, Games, Walk-in, QR, summary). Its layout renders the desktop sidebar. |
| `src/app/j/`, `src/app/c/` | Player pages: check-in and My place (`j/[code]`), the club QR entry (`c/[code]`). |
| `src/app/login/`, `src/app/auth/`, `src/app/invite/`, `src/app/start/`, `src/app/club/new/` | Sign-in, auth callbacks, co-organizer and organizer invite links, creating a club. |
| `src/app/guide/`, `src/app/privacy/`, `src/app/terms/` | Organizer guide and legal pages. |
| `src/components/shell/` | Desktop sidebar and its session block. |
| `src/components/session/` | Session pieces: Add players sheet, toasts, offline guard, undo. |
| `src/components/ui/` | Base components (buttons, sheets, lists, page shell). |
| `src/lib/supabase/` | Supabase clients (browser, server, proxy), env, generated `database.types.ts`. |
| `src/lib/auth/dal.ts` | Who is signed in and their club (server). |
| `src/lib/http/origin.ts` | Which host links and redirects may use (allowed hosts). |
| `src/lib/i18n/dict/` | All UI text, English and Taglish. |
| `src/proxy.ts` | Runs on every request: refreshes the session, sends signed-out visitors to sign-in. |
| `supabase/migrations/` | Database changes, in order. Never edit one already in the cloud. |
| `supabase/tests/database/` | pgTAP tests (RLS and database functions): `npm run test:db`. |
| `supabase/config.toml` | Local Supabase settings only. |
| `e2e/` | Playwright tests; helpers in `e2e/support/`. |
| `docs/design/` | Design source of truth (`v5/`). |
| `docs/qa/` | QA notes and screenshots (`img/`). |
| `docs/ops/` | Operations notes (invite-only organizers) and one-off scripts (purge test tournaments, section l). |

## j. Working without Claude

Any tool or person can continue the work:

1. Read [docs/HANDOVER-JAN.md](HANDOVER-JAN.md) first (January: the hard rules, what's built, how to
   release), then [CLAUDE.md](../CLAUDE.md) (project rules), [AGENTS.md](../AGENTS.md) (Next.js 16
   notes), [docs/SPEC.md](SPEC.md) (what to build) and this runbook.
2. **One phase at a time**: a new branch from the latest `main`, one phase per pull request. Don't
   start the next phase's features early.
3. Schema changes: a new migration, pgTAP tests in `supabase/tests/database/`, then
   `npm run db:types`. Review the SQL before any `db push`.
4. **Definition of done**, every phase (needs Docker and `npx supabase start`; e2e also needs
   `.env.local` pointing at the local stack):

   ```bash
   npm run lint
   npm run typecheck
   npm run test
   npm run build
   npm run test:e2e   # builds and starts the app itself unless one is already running
   npm run test:db
   ```

5. Release with the checklist in section b.

## k. Event day checklist (tournaments)

For anyone helping run a tournament day. Tick each box in order. Keep phone numbers and emails on
the printed contact sheet, never in this file (the repo is public). How the settings work:
[docs/TOURNAMENT.md](TOURNAMENT.md), "T8 tournament rules". The Kapatid Cup's exact settings, screen by
screen: [docs/KAPATID-CUP-SETUP.md](KAPATID-CUP-SETUP.md). One-page printable guides for the scorers, the
desk and the director: [docs/guides/](guides/).

### A week before

- [ ] **Create the event in the live app**: Tournaments › New, then the name, date and number of
  courts.
- [ ] **Upload the teams**: the event's Teams › Upload roster (a `.csv` or `.xlsx` file), or Paste. If teams have
  player categories (e.g. Intermediate / Beginner), add them first under Teams › Player categories,
  with the "Each team has…" rule if there is one. Read the warnings in the preview: they never
  block Save, so a helper must look at them. A file may have up to 200 rows: with one player per
  row that's 32 teams of 6; for bigger lists put one team per row (players in one cell).
- [ ] **Check the categories before the draw.** After the draw, teams and categories can't change.
- [ ] **Scorer accounts**: each scorer opens the app on their own phone and signs in once. The desk
  can only assign an email that has signed in (otherwise: "No signed-in account found for that
  email").
- [ ] **Platform admins** (the people who run the desk) are added only by Kenji in Supabase
  dashboard › SQL Editor ([docs/ops/invite-only.md](ops/invite-only.md)), never through the app or
  the repo.

### The draw

- [ ] **Do the draw only when the organizers confirm the final team list** (this can be the day
  before). After the draw, teams and categories can't change.
- [ ] **Test the projector the day before the draw.** Connect the laptop and set the projector
  to **Extended display**. In Draw › Enter the bowl draw, open **Open presentation view** in
  a new window of the same browser and profile. If it opens as a tab, move the tab to a new
  window. Drag that window onto the projector and make it fullscreen. Keep the entry window
  on the laptop. Use a dummy draw to place and undo a team, and check the team names from
  where the barangay captains will sit.
- [ ] **Setup, right after the draw** (it only opens once the draw is done): Scoring rules (the Games
  list with each game's name, own scoring and Line-up, Game over?, and tick "Organizers confirmed these
  rules"), Rest between matches and Number of courts (the courts are always
  "Court 1", "Court 2"…).
- [ ] **Confirm the knockout rules right after the draw**: Setup › Knockout rules ("Not confirmed yet")
  › Change rules if needed › Preview rules › Confirm rules. A forfeit can't be recorded before this.
  The rules can still change until Confirm knockout (after the pools).
- [ ] **Lock line-ups** (only if games have line-ups, e.g. the Kapatid Cup), after the draw and the
  knockout rules (Setup › Knockout rules), in the week before the event:
  1. Setup › Scoring › each game › **Line-up**: a pair (with its category rule, if any), one player,
     or the whole team in order (the DreamBreaker preset does this for game 5).
  2. Collect every team's line-ups (Team, Game, Players: names as on the roster) in one sheet and
     paste them in Setup › Line-ups › **Paste line-ups** › Check rows. Fix every row the list shows,
     check again, then Save. Fix one team later in Setup › Line-ups › the team.
  3. Read Setup › Line-ups › **To check** (a game with no line-up, a category rule not met, a
     player twice in one game). These never block, so a helper must look at them.
  4. **Lock line-ups**: the sheet lists what is still missing and asks first. If nobody locks them,
     they lock by themselves when the first match starts. After the lock, a change needs a reason
     and goes in Setup › Score log; the desk and the scorer show "Changed after lock".
  5. On the day, Print line-ups on a match (the match's page) gives the referee an A4 sheet.
     The public board and TV show the players of the game on court only after the lock, and only
     with Player names on.
- [ ] **Assign the scorers**: Setup › Scorers › Court N › Assign: pick the account under **Recently
  signed in** (search by name or email) or type the email; Save scorer. One per court (each scorer must
  have signed in once, see "A week before").
- [ ] **Publish the board**: the event's Public board › Published (it only opens once the draw is
  done). Set its Language and Theme (the TV always uses these). Turn on Player names only if the
  players agreed.
- [ ] **Print the QR posters.** The QR sheet (Public board › Show QR code) has no Print button
  yet (audit TUX-10). Print the TV's **Follow on your phone** page instead: Public board › Open TV
  view › **Follow on your phone** at the bottom › the browser's Print (landscape). Or take a
  screenshot of Show QR code and print that. Scan a printed poster with two different phones, from
  where people will stand. **Test the printer the day before**: if the draw is the day before the
  event, the posters are printed that same day, so the printer must already work.

### The day before

- [ ] **Ask all scorers to sign in at the dry run.** Use Setup › Scorers › Recently signed in
  to assign the accounts to courts. Keep each scorer’s email handy for manual assignment.

- [ ] **Back up the database** to `~/pilaball-backups/<date>/` (section d). Kenji types the password.
- [ ] **Open the live app and sign in**, so the free Supabase project isn't paused (section f).
- [ ] **Code freeze**: no merges and no `db push` until the event is over.
- [ ] **Charge everything**: the TV laptop, the desk laptop or phone, every scorer phone, power banks.

### At the venue

- [ ] **TV laptop**: plugged into power, sleep and screen saver off, Chrome, display output set to
  **1920×1080** (720p works but everything is smaller). Open the TV view (Public board › Open TV
  view), then Enter fullscreen. It opens on Courts and never moves by
  itself: use the buttons at the bottom or the ← → keys (Home goes back to Courts).
- [ ] **Read the TV from the back row**: team names, scores, and every Pools page (‹ ›).
- [ ] **Desk**: a laptop or phone signed in as a platform admin. Mark arrivals first (Arrivals ›
  **All here**, or **Players** to check in one by one; a team with 5 of 6 can be called), then call
  matches from Courts (**Call to Court N**). A team holding matches shows under "Held: team not
  here"; tap it to check it in.
- [ ] **Scorers**: phones charged and set to lock late, the app open on their court (Home ›
  Tournaments opens it; with two courts, My tournaments › the event).
- [ ] **Internet**: test Wi-Fi or mobile data on the desk, one scorer phone and the TV.

**If a scorer's phone goes offline**

1. Keep scoring on that phone. The points wait on the phone, and the screen says how many ("1 point
   not sent yet"). Don't close the tab and don't sign out.
2. When the signal comes back they send by themselves and the words go away. Check that the score
   matches the court.
3. If the phone says a point "wasn't saved because the desk changed the score", tap **Show the
   saved score**, check it with the referee, and add any missing points again.
4. If the phone dies or can't reconnect, the desk opens Setup › Scorers › **Open scorer screen** on
   its own device and carries on, or assigns the court to another scorer who has signed in. A wrong
   saved result is fixed at the desk: open the match › **Fix result**, with a reason.

**Who to call** (numbers on the printed contact sheet): Kenji for the app; the tournament director
for rules, ties and the draw; the venue contact for power and Wi-Fi.

### After

- [ ] Check the champion and the final standings on the board.
- [ ] **Archive the event**: Setup › Archive tournament. The desk becomes read-only and the public
  board still opens.
- [ ] **Back up the database** again (section d).
- [ ] Unpublish the board (Public board › Published off) when the organizers no longer want it public.

## l. Removing test tournaments from production (one-off)

The app deletes only **drafts**. A drawn event can only be archived, which keeps it, its scores and its
public board. To remove **test** events for good (drawn and archived ones too), Kenji runs
[docs/ops/purge-test-tournaments.sql](ops/purge-test-tournaments.sql) by hand in the Supabase
dashboard › SQL Editor. It's never for a real event: archive those.

What it does, in order:
1. It reads the ids you list and nothing else: no names, no patterns, no "all".
2. It shows what it would remove, event by event.
3. It deletes everything in one transaction.
4. It checks that every listed event is gone and that nothing else changed.
5. Unless you switch one marked line to `commit`, it rolls back.

To run it:

1. **Back up first** (section d), into `~/pilaball-backups/<date>/`.
2. **Collect the ids.** Open each test event in the live app; the id is the long code in the address
   (`…/admin/tournaments/<id>/…`). Write them down with their names, on paper or in a note outside the
   repo.
3. **Make a copy** of the file outside the repo folder (e.g. `~/pilaball-backups/<date>/purge.sql`)
   and paste the ids into step ① of the copy, one per line, replacing the example line. Never commit
   a copy with ids in it.
4. **Dry run.** Paste the whole copy into a new SQL Editor tab and click Run. The editor asks you to
   confirm a destructive query: confirm, because this run ends in `rollback`. The result is one row
   per id, with "DRY RUN: checks passed, nothing deleted". **Read every name**: each one must be a
   test event. Also check the counts (teams, fixtures, score actions, publications).
5. **For real.** In ⑧ change the one line `rollback;` to `commit;` and run it again. Each row now
   says "DELETED: checks passed and committed".
6. **Check the app**: the events are gone from Tournaments, and their public board links say
   "This board is not available".

If it stops with an error, nothing was deleted. Run `rollback;` on its own in the editor, then read
the message:
- "replace the example id" or "no tournament has the id …": fix the list.
- "a listed event changed since the plan was read": someone used the event while the script ran.
  Run it again.
- "this script is out of date": a newer migration added a table that points at tournaments. Don't
  run it; ask for an update.
- "purge check failed …": don't commit. Keep the message and ask.

Archived events: the v22-4 archive guard refuses any change to an archived event, its delete included.
Inside the transaction the script first clears `archived_at` (the app's own Restore), then deletes.
Nobody else ever sees the event reopened, and a failure or a dry run rolls that back too. The guard
itself isn't switched off.
