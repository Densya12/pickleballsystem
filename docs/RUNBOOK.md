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
| `docs/ops/` | Operations notes (invite-only organizers). |

## j. Working without Claude

Any tool or person can continue the work:

1. Read [CLAUDE.md](../CLAUDE.md) (project rules), [AGENTS.md](../AGENTS.md) (Next.js 16 notes),
   [docs/SPEC.md](SPEC.md) (what to build) and this runbook.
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
